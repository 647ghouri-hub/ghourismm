import crypto from 'node:crypto';
import { FieldValue, adminDb } from '../firebaseAdmin.ts';
import { UpstreamTimeoutError } from '../adapters/providerAdapter.ts';
import {
  executeProviderCall,
  getProviderBalanceCached,
  invalidateProviderBalanceCache,
} from './providerGateway.ts';
import {
  computeRefundAmount,
  computeResellerPrice,
  detectPriceChange,
  resolveEffectiveRate,
  roundCurrency,
  validateOrderInput,
} from '../../src/utils/smm.ts';
import {
  calculateOrderFinancials,
  classifyProviderError,
  isServiceLossRisk,
  redactApiKeyFromText,
} from '../../src/utils/autoPurchase.ts';
import type { OrderStatus, ServiceType } from '../../src/types/smm.ts';

import {
  DEFAULT_CATEGORIES,
  DEFAULT_CMS_CONFIG,
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_LEGAL_PAGES,
  DEFAULT_SITE_SETTINGS,
} from '../../src/data/mockData.ts';

const retryTimers = new Set<ReturnType<typeof setTimeout>>();

export async function appendAuditLog(params: {
  actorUid?: string;
  actorRole?: 'owner' | 'admin' | 'user' | 'system';
  actorEmail: string;
  action: string;
  target: string;
  oldValue?: string;
  newValue?: string;
  ip?: string;
  detail: string;
  severity?: 'info' | 'warning' | 'critical';
}): Promise<void> {
  try {
    const docRef = adminDb.collection('auditLogs').doc();
    await docRef.set({
      id: docRef.id,
      actorUid: params.actorUid || 'system',
      actorRole: params.actorRole || 'system',
      actorEmail: params.actorEmail.slice(0, 200),
      action: params.action.slice(0, 160),
      target: params.target.slice(0, 200),
      oldValue: params.oldValue ? redactApiKeyFromText(params.oldValue, []).slice(0, 400) : '',
      newValue: params.newValue ? redactApiKeyFromText(params.newValue, []).slice(0, 400) : '',
      ip: params.ip ? params.ip.slice(0, 64) : '',
      detail: redactApiKeyFromText(params.detail, []),
      severity: params.severity || 'info',
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

export async function adjustUserBalanceInTx(params: {
  userId: string;
  delta: number;
  type: 'Deposit' | 'Order' | 'Refund' | 'Adjustment';
  description: string;
  reason: string;
  actorEmail: string;
  method: string;
  referenceId?: string;
}): Promise<{ balanceBefore: number; balanceAfter: number; transactionId: string }> {
  const userRef = adminDb.collection('users').doc(params.userId);
  const txnRef = adminDb.collection('transactions').doc();

  const result = await adminDb.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new Error('User account does not exist.');
    }
    const userData = userSnap.data()!;
    const balanceBefore = roundCurrency(Number(userData.balance) || 0, 4);
    const balanceAfter = roundCurrency(balanceBefore + params.delta, 4);

    if (balanceAfter < 0) {
      throw new Error(
        `Insufficient wallet balance ($${balanceBefore.toFixed(2)} available, cannot deduct $${Math.abs(params.delta).toFixed(2)}).`
      );
    }

    tx.update(userRef, {
      balance: balanceAfter,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(txnRef, {
      id: txnRef.id,
      userId: params.userId,
      userEmail: String(userData.email || ''),
      type: params.type,
      description: params.description.slice(0, 300),
      reason: params.reason.slice(0, 300),
      actorEmail: params.actorEmail.slice(0, 200),
      amount: roundCurrency(params.delta, 4),
      balanceBefore,
      balanceAfter,
      method: params.method.slice(0, 80),
      referenceId: (params.referenceId || '').slice(0, 128),
      createdAt: FieldValue.serverTimestamp(),
    });

    return { balanceBefore, balanceAfter, transactionId: txnRef.id };
  });

  return result;
}

async function maybeAutoDisableProviderServices(providerId: string, providerName: string): Promise<void> {
  try {
    const snap = await adminDb
      .collection('services')
      .where('providerId', '==', providerId)
      .where('enabled', '==', true)
      .get();
    if (snap.empty) return;
    const batch = adminDb.batch();
    for (const d of snap.docs) {
      batch.update(d.ref, {
        enabled: false,
        autoDisabledReason: 'low_balance',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    await appendAuditLog({
      actorEmail: 'system@ghourismm.com',
      action: 'Auto-Disabled Provider Services',
      target: providerName,
      detail: `Temporarily paused ${snap.size} service(s) due to insufficient provider balance.`,
      severity: 'warning',
    });
  } catch {
    // Non-fatal
  }
}

async function tryAcquireDispatchLock(orderDocId: string): Promise<Record<string, unknown> | null> {
  const orderRef = adminDb.collection('orders').doc(orderDocId);
  return await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) return null;
    const o = snap.data()!;
    if (
      o.providerDispatched === true ||
      o.dispatchLock === true ||
      ['Processing', 'In Progress', 'Completed', 'Canceled', 'Needs Review'].includes(String(o.status))
    ) {
      return null;
    }
    const nextAttempts = (Number(o.dispatchAttempts) || 0) + 1;
    tx.update(orderRef, {
      dispatchLock: true,
      dispatchAttempts: nextAttempts,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ...o, dispatchAttempts: nextAttempts };
  });
}

async function sendToProviderTarget(params: {
  orderDocId: string;
  orderNumber: number;
  providerId: string;
  providerServiceId: string;
  providerCost: number;
  sellPrice: number;
  link: string;
  quantity: number;
  serviceType: ServiceType;
  comments?: string;
  runs?: number;
  interval?: number;
  usedBackup: boolean;
  cacheSeconds: number;
  autoDisableOnLowBalance: boolean;
}): Promise<
  | { outcome: 'dispatched'; providerOrderId: string; providerName: string }
  | { outcome: 'awaiting_stock'; reason: string }
  | { outcome: 'needs_review'; reason: string }
  | { outcome: 'permanent_fail'; reason: string }
  | { outcome: 'retryable_fail'; reason: string }
> {
  const orderRef = adminDb.collection('orders').doc(params.orderDocId);
  const provSnap = await adminDb.collection('providers').doc(params.providerId).get();
  if (!provSnap.exists || provSnap.data()?.enabled === false || !provSnap.data()?.apiKeyEncrypted) {
    return { outcome: 'retryable_fail', reason: 'Mapped provider is disabled or unavailable.' };
  }
  const provData = provSnap.data()!;
  const provName = String(provData.name || 'Provider');

  // Check cached provider balance (30-60s TTL)
  try {
    const bal = await getProviderBalanceCached(params.providerId, {
      cacheSeconds: params.cacheSeconds,
    });
    if (bal.lowBalanceAlert) {
      await appendAuditLog({
        actorEmail: 'system@ghourismm.com',
        action: 'Low Provider Balance Alert',
        target: provName,
        detail: `Live balance ($${bal.balance.toFixed(2)}) is below threshold ($${bal.lowBalanceThreshold.toFixed(2)}).`,
        severity: 'warning',
      });
    }
    if (bal.balance < params.providerCost) {
      const reason = `Provider "${provName}" balance ($${bal.balance.toFixed(2)}) is below order cost ($${params.providerCost.toFixed(4)}). Queued awaiting stock.`;
      await orderRef.update({
        status: 'Pending - Awaiting Stock',
        dispatchLock: false,
        errorMessage: reason.slice(0, 500),
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (params.autoDisableOnLowBalance) {
        await maybeAutoDisableProviderServices(params.providerId, provName);
      }
      return { outcome: 'awaiting_stock', reason };
    }
  } catch (balErr) {
    const rawMsg = balErr instanceof Error ? balErr.message : 'Balance check failed';
    const classified = classifyProviderError(rawMsg, balErr instanceof UpstreamTimeoutError);
    if (classified.kind === 'ambiguous_timeout') {
      // Balance check timed out -> treat as retryable since no add call was sent!
      return { outcome: 'retryable_fail', reason: `Balance check timed out: ${rawMsg}` };
    }
    return { outcome: 'retryable_fail', reason: `Balance check failed: ${rawMsg}` };
  }

  // Send action=add through rate-limited logged gateway
  try {
    const upstream = await executeProviderCall({
      providerId: params.providerId,
      providerName: provName,
      apiUrl: String(provData.apiUrl),
      apiKeyEncrypted: String(provData.apiKeyEncrypted),
      action: 'add',
      orderNumber: params.orderNumber,
      run: (adapter) =>
        adapter.createOrder({
          providerServiceId: params.providerServiceId,
          link: params.link,
          quantity: params.quantity,
          serviceType: params.serviceType,
          comments: params.comments,
          runs: params.runs,
          interval: params.interval,
        }),
    });

    const profit = roundCurrency(params.sellPrice - params.providerCost, 4);
    await orderRef.update({
      activeProviderId: params.providerId,
      activeProviderName: provName,
      activeProviderServiceId: params.providerServiceId,
      providerName: provName,
      providerCost: params.providerCost,
      profit,
      usedBackupProvider: params.usedBackup,
      providerOrderId: upstream.order,
      providerResponseRaw: upstream.rawResponse.slice(0, 800),
      providerDispatched: true,
      dispatchLock: false,
      errorMessage: '',
      needsReviewReason: '',
      status: 'Processing',
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { outcome: 'dispatched', providerOrderId: upstream.order, providerName: provName };
  } catch (err) {
    const isTimeout = err instanceof UpstreamTimeoutError;
    const rawMsg = err instanceof Error ? err.message : 'Upstream dispatch error';
    const classified = classifyProviderError(rawMsg, isTimeout);

    if (classified.needsReview) {
      await orderRef.update({
        status: 'Needs Review',
        dispatchLock: false,
        needsReviewReason: classified.userMessage.slice(0, 500),
        errorMessage: rawMsg.slice(0, 500),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await appendAuditLog({
        actorEmail: 'system@ghourismm.com',
        action: 'Order Flagged Needs Review',
        target: `Order #${params.orderNumber}`,
        detail: `${provName} timed out on action=add. Placed in Needs Review queue to avoid double spend.`,
        severity: 'critical',
      });
      return { outcome: 'needs_review', reason: classified.userMessage };
    }

    if (classified.kind === 'permanent') {
      return { outcome: 'permanent_fail', reason: classified.userMessage };
    }

    return { outcome: 'retryable_fail', reason: rawMsg };
  }
}

export async function dispatchOrderWithEngine(
  orderDocId: string,
  options?: { allowBackgroundRetries?: boolean; maxAttempts?: number }
): Promise<{
  status: OrderStatus;
  providerOrderId: string;
  errorMessage?: string;
}> {
  const allowBg = options?.allowBackgroundRetries !== false;
  const maxAttempts = options?.maxAttempts ?? 3;
  const orderRef = adminDb.collection('orders').doc(orderDocId);

  const lockedOrder = await tryAcquireDispatchLock(orderDocId);
  if (!lockedOrder) {
    const currentSnap = await orderRef.get();
    const cur = currentSnap.data();
    return {
      status: (cur?.status as OrderStatus) || 'Pending',
      providerOrderId: String(cur?.providerOrderId || ''),
      errorMessage: cur?.errorMessage ? String(cur.errorMessage) : undefined,
    };
  }

  const orderNumber = Number(lockedOrder.orderNumber);
  const serviceType = (lockedOrder.serviceType as ServiceType) || 'Default';
  const dispatchQty =
    serviceType === 'Drip-feed' && Number(lockedOrder.runs) > 0
      ? Math.max(1, Math.floor(Number(lockedOrder.quantity) / Number(lockedOrder.runs)))
      : Number(lockedOrder.quantity);

  const settingsSnap = await adminDb.collection('settings').doc('site').get();
  const sData = settingsSnap.data() || {};
  const cacheSeconds = Number(sData.providerBalanceCacheSeconds ?? 45);
  const autoDisableOnLowBalance = Boolean(sData.autoDisableOnLowBalance);

  const activeProviderId = String(lockedOrder.activeProviderId || lockedOrder.providerId || '');
  const activeProviderServiceId = String(
    lockedOrder.activeProviderServiceId || lockedOrder.providerServiceId || ''
  );
  const sellPrice = Number(lockedOrder.sellPrice ?? lockedOrder.charge ?? 0);
  const providerCost = Number(lockedOrder.providerCost ?? 0);
  const attempt = Number(lockedOrder.dispatchAttempts || 1);

  if (!activeProviderId || !activeProviderServiceId) {
    await refundOrderInTx({
      orderDocId,
      targetStatus: 'Failed',
      reason: 'Auto-refund: service is not mapped to an upstream provider.',
      actorEmail: 'system@ghourismm.com',
      errorMessage: 'Service has no upstream provider mapping.',
    });
    return { status: 'Failed', providerOrderId: 'FAILED', errorMessage: 'Missing provider mapping.' };
  }

  const primaryRes = await sendToProviderTarget({
    orderDocId,
    orderNumber,
    providerId: activeProviderId,
    providerServiceId: activeProviderServiceId,
    providerCost,
    sellPrice,
    link: String(lockedOrder.link),
    quantity: dispatchQty,
    serviceType,
    comments: lockedOrder.comments ? String(lockedOrder.comments) : undefined,
    runs: lockedOrder.runs ? Number(lockedOrder.runs) : undefined,
    interval: lockedOrder.interval ? Number(lockedOrder.interval) : undefined,
    usedBackup: Boolean(lockedOrder.usedBackupProvider),
    cacheSeconds,
    autoDisableOnLowBalance,
  });

  if (primaryRes.outcome === 'dispatched') {
    return { status: 'Processing', providerOrderId: primaryRes.providerOrderId };
  }
  if (primaryRes.outcome === 'awaiting_stock') {
    return { status: 'Pending - Awaiting Stock', providerOrderId: 'AWAITING_STOCK', errorMessage: primaryRes.reason };
  }
  if (primaryRes.outcome === 'needs_review') {
    return { status: 'Needs Review', providerOrderId: 'NEEDS_REVIEW', errorMessage: primaryRes.reason };
  }
  if (primaryRes.outcome === 'permanent_fail') {
    await refundOrderInTx({
      orderDocId,
      targetStatus: 'Failed',
      reason: `Auto-refund: ${primaryRes.reason}`,
      actorEmail: 'system@ghourismm.com',
      errorMessage: primaryRes.reason,
    });
    await appendAuditLog({
      actorEmail: 'system@ghourismm.com',
      action: 'Order Permanently Failed & Refunded',
      target: `Order #${orderNumber}`,
      detail: primaryRes.reason,
      severity: 'warning',
    });
    return { status: 'Failed', providerOrderId: 'FAILED', errorMessage: primaryRes.reason };
  }

  // Retryable failure -> release lock & either schedule background retry or failover/refund
  await orderRef.update({
    dispatchLock: false,
    errorMessage: `Attempt ${attempt}/${maxAttempts} failed: ${primaryRes.reason}`.slice(0, 500),
    updatedAt: FieldValue.serverTimestamp(),
  });

  if (attempt < maxAttempts) {
    if (allowBg) {
      const delayMs = attempt === 1 ? 2500 : 6000;
      const t = setTimeout(() => {
        retryTimers.delete(t);
        dispatchOrderWithEngine(orderDocId, { allowBackgroundRetries: true, maxAttempts }).catch(() => {});
      }, delayMs);
      retryTimers.add(t);
      return {
        status: 'Pending',
        providerOrderId: 'RETRY_QUEUED',
        errorMessage: `Temporary upstream issue; queued for automatic retry (${attempt}/${maxAttempts}).`,
      };
    } else {
      await new Promise((r) => setTimeout(r, 1500));
      return await dispatchOrderWithEngine(orderDocId, { allowBackgroundRetries: false, maxAttempts });
    }
  }

  // Retries exhausted on primary -> attempt Backup Provider Failover if configured & not already used
  const backupProvId = String(lockedOrder.backupProviderId || '');
  const backupSvcId = String(lockedOrder.backupProviderServiceId || '');
  if (backupProvId && backupSvcId && !lockedOrder.usedBackupProvider) {
    const backupRate = Number(lockedOrder.backupProviderRatePer1000 ?? lockedOrder.providerRatePer1000 ?? 0);
    const totalQty = Number(lockedOrder.quantity) || 1;
    const backupCost =
      serviceType === 'Package'
        ? roundCurrency(backupRate, 4)
        : roundCurrency((backupRate * totalQty) / 1000, 4);

    await orderRef.update({ dispatchLock: true, updatedAt: FieldValue.serverTimestamp() });
    const backupRes = await sendToProviderTarget({
      orderDocId,
      orderNumber,
      providerId: backupProvId,
      providerServiceId: backupSvcId,
      providerCost: backupCost,
      sellPrice,
      link: String(lockedOrder.link),
      quantity: dispatchQty,
      serviceType,
      comments: lockedOrder.comments ? String(lockedOrder.comments) : undefined,
      runs: lockedOrder.runs ? Number(lockedOrder.runs) : undefined,
      interval: lockedOrder.interval ? Number(lockedOrder.interval) : undefined,
      usedBackup: true,
      cacheSeconds,
      autoDisableOnLowBalance,
    });

    if (backupRes.outcome === 'dispatched') {
      await appendAuditLog({
        actorEmail: 'system@ghourismm.com',
        action: 'Order Failover Succeeded',
        target: `Order #${orderNumber}`,
        detail: `Primary provider failed after ${attempt} attempts; automatically fulfilled via backup provider "${backupRes.providerName}".`,
        severity: 'warning',
      });
      return { status: 'Processing', providerOrderId: backupRes.providerOrderId };
    }
    if (backupRes.outcome === 'awaiting_stock') {
      return { status: 'Pending - Awaiting Stock', providerOrderId: 'AWAITING_STOCK', errorMessage: backupRes.reason };
    }
    if (backupRes.outcome === 'needs_review') {
      return { status: 'Needs Review', providerOrderId: 'NEEDS_REVIEW', errorMessage: backupRes.reason };
    }
  }

  // Everything failed -> Fail & Auto-Refund + notify Admin
  const finalError = `All provider dispatch attempts failed: ${primaryRes.reason}`;
  await refundOrderInTx({
    orderDocId,
    targetStatus: 'Failed',
    reason: `Auto-refund: ${finalError}`,
    actorEmail: 'system@ghourismm.com',
    errorMessage: finalError,
  });
  await appendAuditLog({
    actorEmail: 'system@ghourismm.com',
    action: 'Order Failed & Auto-Refunded',
    target: `Order #${orderNumber}`,
    detail: finalError,
    severity: 'critical',
  });
  return { status: 'Failed', providerOrderId: 'FAILED', errorMessage: finalError };
}

export async function placeOrderServer(params: {
  userId: string;
  serviceIdOrDisplayId: string | number;
  link: string;
  quantity: number;
  comments?: string;
  runs?: number;
  interval?: number;
  idempotencyKey?: string;
}): Promise<{
  orderNumber: number;
  orderDocId: string;
  status: OrderStatus;
  charge: number;
  providerOrderId: string;
  errorMessage?: string;
}> {
  const idemKey = params.idempotencyKey?.trim() || crypto.randomUUID();

  // Idempotency guard: return existing order if same user + idempotencyKey already submitted
  if (params.idempotencyKey?.trim()) {
    const existingSnap = await adminDb
      .collection('orders')
      .where('userId', '==', params.userId)
      .where('idempotencyKey', '==', idemKey)
      .limit(1)
      .get();
    if (!existingSnap.empty) {
      const existing = existingSnap.docs[0].data();
      return {
        orderNumber: Number(existing.orderNumber),
        orderDocId: existingSnap.docs[0].id,
        status: existing.status as OrderStatus,
        charge: Number(existing.sellPrice ?? existing.charge ?? 0),
        providerOrderId: String(existing.providerOrderId || ''),
        errorMessage: existing.errorMessage ? String(existing.errorMessage) : undefined,
      };
    }
  }

  // Resolve service document by docId or numeric displayId
  let serviceSnap =
    typeof params.serviceIdOrDisplayId === 'string' &&
    !/^\d+$/.test(params.serviceIdOrDisplayId)
      ? await adminDb.collection('services').doc(params.serviceIdOrDisplayId).get()
      : null;

  if (!serviceSnap || !serviceSnap.exists) {
    const displayIdNum = Number(params.serviceIdOrDisplayId);
    if (!Number.isFinite(displayIdNum)) {
      throw new Error('Selected service was not found.');
    }
    const q = await adminDb
      .collection('services')
      .where('displayId', '==', displayIdNum)
      .limit(1)
      .get();
    if (q.empty) {
      throw new Error(`Service #${displayIdNum} was not found.`);
    }
    serviceSnap = q.docs[0];
  }

  const svcData = serviceSnap.data()!;
  const settingsSnap = await adminDb.collection('settings').doc('site').get();
  if (settingsSnap.exists && settingsSnap.data()?.maintenanceMode === true) {
    throw new Error('Orders are paused while the panel is in maintenance mode.');
  }

  const serviceType: ServiceType = (svcData.serviceType as ServiceType) || 'Default';
  const serviceInput = {
    id: Number(svcData.displayId),
    min: Number(svcData.min),
    max: Number(svcData.max),
    ratePer1000: Number(svcData.ratePer1000),
    enabled: Boolean(svcData.enabled),
    serviceType,
    dripFeed: Boolean(svcData.dripFeed),
  };

  const userRef = adminDb.collection('users').doc(params.userId);
  const orderRef = adminDb.collection('orders').doc();
  const txnRef = adminDb.collection('transactions').doc();
  const counterRef = adminDb.collection('settings').doc('orderCounter');

  const txResult = await adminDb.runTransaction(async (tx) => {
    const [userSnap, counterSnap] = await Promise.all([tx.get(userRef), tx.get(counterRef)]);
    if (!userSnap.exists) {
      throw new Error('User account profile not found.');
    }
    const userData = userSnap.data()!;
    if (userData.status === 'Suspended') {
      throw new Error('Your account is suspended and cannot place orders.');
    }

    const userBalance = roundCurrency(Number(userData.balance) || 0, 4);
    const customRates = (userData.customRates as Record<string, number> | undefined) || {};

    const check = validateOrderInput(serviceInput, params.link, params.quantity, userBalance, {
      comments: params.comments,
      runs: params.runs,
      interval: params.interval,
      customRates,
    });
    if (!check.valid) {
      throw new Error(check.error || 'Order validation failed.');
    }

    const nextNumber = (Number(counterSnap.data()?.lastOrderNumber) || 49000) + 1;
    const balanceBefore = userBalance;
    const balanceAfter = roundCurrency(balanceBefore - check.charge, 4);
    const providerRate = Number(svcData.providerRatePer1000) || 0;
    const financials = calculateOrderFinancials({
      sellRatePer1000: serviceInput.ratePer1000,
      providerRatePer1000: providerRate,
      quantity:
        serviceType === 'Drip-feed' && params.runs
          ? Math.max(1, Math.floor(check.effectiveQuantity / params.runs))
          : check.effectiveQuantity,
      serviceType,
      runs: params.runs,
      serviceDisplayId: serviceInput.id,
      customRates,
    });

    tx.set(counterRef, { lastOrderNumber: nextNumber, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

    tx.update(userRef, {
      balance: balanceAfter,
      totalSpent: roundCurrency((Number(userData.totalSpent) || 0) + check.charge, 4),
      ordersCount: (Number(userData.ordersCount) || 0) + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const isManualService = Boolean(svcData.isManual === true || svcData.providerId === 'manual');
    const provId = isManualService ? 'manual' : String(svcData.providerId || '');
    const provName = isManualService ? 'Manual Fulfillment' : String(svcData.providerName || '');
    const provSvcId = isManualService ? 'MANUAL' : String(svcData.providerServiceId || '');

    tx.set(orderRef, {
      id: orderRef.id,
      orderNumber: nextNumber,
      userId: params.userId,
      userEmail: String(userData.email || ''),
      serviceId: serviceSnap!.id,
      serviceDisplayId: Number(svcData.displayId),
      serviceName: String(svcData.name),
      serviceType,
      category: String(svcData.category),
      providerId: provId,
      providerName: provName,
      providerServiceId: provSvcId,
      activeProviderId: provId,
      activeProviderName: provName,
      activeProviderServiceId: provSvcId,
      backupProviderId: isManualService ? '' : String(svcData.backupProviderId || ''),
      backupProviderName: isManualService ? '' : String(svcData.backupProviderName || ''),
      backupProviderServiceId: isManualService ? '' : String(svcData.backupProviderServiceId || ''),
      backupProviderRatePer1000: isManualService ? 0 : Number(svcData.backupProviderRatePer1000 || 0),
      providerOrderId: isManualService ? 'MANUAL' : 'DISPATCHING',
      sellPrice: financials.sellPrice,
      providerCost: isManualService ? 0 : financials.providerCost,
      profit: isManualService ? financials.sellPrice : financials.profit,
      link: params.link.trim(),
      quantity: check.effectiveQuantity,
      comments: params.comments || '',
      runs: params.runs || 0,
      interval: params.interval || 0,
      charge: check.charge,
      refunded: false,
      refundedAmount: 0,
      startCount: 0,
      remains: check.effectiveQuantity,
      refillSupported: Boolean(svcData.refill),
      cancelSupported: Boolean(svcData.cancel),
      refillStatus: 'None',
      idempotencyKey: idemKey,
      providerDispatched: false,
      dispatchLock: false,
      dispatchAttempts: 0,
      usedBackupProvider: false,
      errorMessage: '',
      needsReviewReason: '',
      status: 'Pending' as OrderStatus,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(txnRef, {
      id: txnRef.id,
      userId: params.userId,
      userEmail: String(userData.email || ''),
      type: 'Order',
      description: `Order #${nextNumber} · ${svcData.name} (${check.effectiveQuantity.toLocaleString()})`,
      reason: 'Order placement charge',
      actorEmail: String(userData.email || ''),
      amount: -check.charge,
      balanceBefore,
      balanceAfter,
      method: 'Wallet',
      referenceId: String(nextNumber),
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      orderNumber: nextNumber,
      charge: check.charge,
      isManualService,
      effectiveRate: resolveEffectiveRate(serviceInput.ratePer1000, serviceInput.id, customRates),
    };
  });

  if (txResult.isManualService) {
    return {
      orderNumber: txResult.orderNumber,
      orderDocId: orderRef.id,
      status: 'Pending',
      charge: txResult.charge,
      providerOrderId: 'MANUAL',
    };
  }

  const dispatchRes = await dispatchOrderWithEngine(orderRef.id, {
    allowBackgroundRetries: true,
    maxAttempts: 3,
  });

  return {
    orderNumber: txResult.orderNumber,
    orderDocId: orderRef.id,
    status: dispatchRes.status,
    charge: txResult.charge,
    providerOrderId: dispatchRes.providerOrderId,
    errorMessage: dispatchRes.errorMessage,
  };
}

export async function refundOrderInTx(params: {
  orderDocId: string;
  targetStatus: 'Partial' | 'Canceled' | 'Failed';
  remains?: number;
  startCount?: number;
  providerActualCharge?: number;
  reason: string;
  actorEmail: string;
  errorMessage?: string;
}): Promise<{ refunded: number; newBalanceAfter?: number }> {
  const orderRef = adminDb.collection('orders').doc(params.orderDocId);
  const refundTxnRef = adminDb.collection('transactions').doc();

  return await adminDb.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new Error('Order not found.');
    }
    const o = orderSnap.data()!;
    if (o.refunded === true && params.targetStatus !== 'Partial') {
      return { refunded: 0 };
    }

    const userRef = adminDb.collection('users').doc(String(o.userId));
    const userSnap = await tx.get(userRef);

    const charge = Number(o.sellPrice ?? o.charge ?? 0);
    const quantity = Number(o.quantity) || 0;
    const alreadyRefunded = Number(o.refundedAmount) || 0;
    const finalRemains =
      params.remains !== undefined
        ? params.remains
        : params.targetStatus === 'Canceled' || params.targetStatus === 'Failed'
          ? quantity
          : Number(o.remains) || 0;

    const refundDelta = computeRefundAmount(
      charge,
      quantity,
      finalRemains,
      params.targetStatus,
      alreadyRefunded
    );

    const netRevenue = Math.max(0, roundCurrency(charge - (alreadyRefunded + refundDelta), 4));
    const actualCost =
      params.targetStatus === 'Canceled' || params.targetStatus === 'Failed'
        ? 0
        : params.providerActualCharge !== undefined
          ? roundCurrency(params.providerActualCharge, 4)
          : quantity > 0 && params.targetStatus === 'Partial'
            ? roundCurrency((Number(o.providerCost) || 0) * Math.max(0, (quantity - finalRemains) / quantity), 4)
            : Number(o.providerCost) || 0;

    const orderUpdates: Record<string, unknown> = {
      status: params.targetStatus,
      remains: finalRemains,
      dispatchLock: false,
      profit: roundCurrency(netRevenue - actualCost, 4),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (params.providerActualCharge !== undefined) {
      orderUpdates.providerActualCharge = roundCurrency(params.providerActualCharge, 4);
    }
    if (params.startCount !== undefined) {
      orderUpdates.startCount = params.startCount;
    }
    if (params.errorMessage !== undefined) {
      orderUpdates.errorMessage = params.errorMessage.slice(0, 500);
    }

    let newBalanceAfter: number | undefined;

    if (refundDelta > 0 && userSnap.exists) {
      const userData = userSnap.data()!;
      const balanceBefore = roundCurrency(Number(userData.balance) || 0, 4);
      const balanceAfter = roundCurrency(balanceBefore + refundDelta, 4);
      newBalanceAfter = balanceAfter;

      orderUpdates.refundedAmount = roundCurrency(alreadyRefunded + refundDelta, 4);
      if (params.targetStatus === 'Canceled' || params.targetStatus === 'Failed' || finalRemains >= quantity) {
        orderUpdates.refunded = true;
      }

      tx.update(userRef, {
        balance: balanceAfter,
        totalSpent: Math.max(0, roundCurrency((Number(userData.totalSpent) || 0) - refundDelta, 4)),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(refundTxnRef, {
        id: refundTxnRef.id,
        userId: String(o.userId),
        userEmail: String(o.userEmail || userData.email || ''),
        type: 'Refund',
        description: `Refund for Order #${o.orderNumber} (${params.targetStatus})`,
        reason: params.reason.slice(0, 300),
        actorEmail: params.actorEmail.slice(0, 200),
        amount: refundDelta,
        balanceBefore,
        balanceAfter,
        method: 'System Refund',
        referenceId: String(o.orderNumber),
        createdAt: FieldValue.serverTimestamp(),
      });
    } else if (params.targetStatus === 'Canceled' || params.targetStatus === 'Failed') {
      orderUpdates.refunded = true;
    }

    tx.update(orderRef, orderUpdates);
    return { refunded: refundDelta, newBalanceAfter };
  });
}

export async function processAwaitingStockOrders(providerId?: string): Promise<{
  checked: number;
  dispatched: number;
  stillWaiting: number;
  reEnabledServices: number;
}> {
  let reEnabledServices = 0;

  // Refresh balances for target providers
  const provSnap = providerId
    ? await adminDb.collection('providers').where('id', '==', providerId).get()
    : await adminDb.collection('providers').where('enabled', '==', true).get();

  for (const pDoc of provSnap.docs) {
    try {
      const bal = await getProviderBalanceCached(pDoc.id, { forceRefresh: true });
      if (!bal.lowBalanceAlert && bal.balance > 0) {
        const disabledSvcs = await adminDb
          .collection('services')
          .where('providerId', '==', pDoc.id)
          .where('autoDisabledReason', '==', 'low_balance')
          .get();
        if (!disabledSvcs.empty) {
          const batch = adminDb.batch();
          for (const s of disabledSvcs.docs) {
            batch.update(s.ref, {
              enabled: true,
              autoDisabledReason: '',
              updatedAt: FieldValue.serverTimestamp(),
            });
            reEnabledServices += 1;
          }
          await batch.commit();
        }
      }
    } catch {
      // Skip unreachable provider
    }
  }

  let q = adminDb
    .collection('orders')
    .where('status', '==', 'Pending - Awaiting Stock')
    .limit(50);
  if (providerId) {
    q = adminDb
      .collection('orders')
      .where('status', '==', 'Pending - Awaiting Stock')
      .where('activeProviderId', '==', providerId)
      .limit(50);
  }

  const waitingSnap = await q.get();
  let dispatched = 0;
  let stillWaiting = 0;

  for (const docSnap of waitingSnap.docs) {
    const res = await dispatchOrderWithEngine(docSnap.id, {
      allowBackgroundRetries: false,
      maxAttempts: 2,
    });
    if (res.status === 'Processing') {
      dispatched += 1;
    } else if (res.status === 'Pending - Awaiting Stock') {
      stillWaiting += 1;
    }
  }

  return {
    checked: waitingSnap.size,
    dispatched,
    stillWaiting,
    reEnabledServices,
  };
}

export async function adminSwitchProviderAndRetry(params: {
  orderDocId: string;
  targetProviderId: string;
  targetProviderServiceId: string;
  adminEmail: string;
  adminUid: string;
}): Promise<{ status: OrderStatus; providerOrderId: string; errorMessage?: string }> {
  const orderRef = adminDb.collection('orders').doc(params.orderDocId);
  const [orderSnap, provSnap] = await Promise.all([
    orderRef.get(),
    adminDb.collection('providers').doc(params.targetProviderId).get(),
  ]);
  if (!orderSnap.exists) throw new Error('Order not found.');
  if (!provSnap.exists || provSnap.data()?.enabled === false) {
    throw new Error('Target provider does not exist or is disabled.');
  }
  const o = orderSnap.data()!;
  const p = provSnap.data()!;

  // Look up target rate if cached in providerServices
  const rawDocId = `${params.targetProviderId}_${params.targetProviderServiceId}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  const rawSvcSnap = await adminDb.collection('providerServices').doc(rawDocId).get();
  const newRate = rawSvcSnap.exists
    ? Number(rawSvcSnap.data()!.providerRatePer1000)
    : Number(o.providerRatePer1000 || 0);
  const serviceType = (o.serviceType as ServiceType) || 'Default';
  const totalQty = Number(o.quantity) || 1;
  const newCost =
    serviceType === 'Package' ? roundCurrency(newRate, 4) : roundCurrency((newRate * totalQty) / 1000, 4);
  const sellPrice = Number(o.sellPrice ?? o.charge ?? 0);

  // If previously refunded, re-charge wallet atomically before dispatching
  if (Number(o.refundedAmount || 0) > 0) {
    await adjustUserBalanceInTx({
      userId: String(o.userId),
      delta: -Number(o.refundedAmount),
      type: 'Order',
      description: `Re-dispatch Order #${o.orderNumber} via ${p.name}`,
      reason: 'Admin switched provider and re-dispatched',
      actorEmail: params.adminEmail,
      method: 'Wallet',
      referenceId: String(o.orderNumber),
    });
  }

  await orderRef.update({
    activeProviderId: params.targetProviderId,
    activeProviderName: String(p.name),
    activeProviderServiceId: params.targetProviderServiceId,
    providerCost: newCost,
    profit: roundCurrency(sellPrice - newCost, 4),
    usedBackupProvider: true,
    providerDispatched: false,
    dispatchLock: false,
    refunded: false,
    refundedAmount: 0,
    errorMessage: '',
    needsReviewReason: '',
    status: 'Pending',
    updatedAt: FieldValue.serverTimestamp(),
  });

  invalidateProviderBalanceCache(params.targetProviderId);
  const res = await dispatchOrderWithEngine(params.orderDocId, {
    allowBackgroundRetries: false,
    maxAttempts: 2,
  });

  await appendAuditLog({
    actorUid: params.adminUid,
    actorEmail: params.adminEmail,
    action: 'Switched Provider & Dispatched Order',
    target: `Order #${o.orderNumber}`,
    detail: `Routed to ${p.name} (service #${params.targetProviderServiceId}) -> status: ${res.status}`,
  });

  return res;
}

export async function syncOrdersWithProviders(): Promise<{
  checked: number;
  updated: number;
  refunded: number;
}> {
  const activeSnap = await adminDb
    .collection('orders')
    .where('status', 'in', ['Pending', 'Processing', 'In Progress'])
    .limit(120)
    .get();

  if (activeSnap.empty) {
    return { checked: 0, updated: 0, refunded: 0 };
  }

  // Group active orders by active provider
  const grouped = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
  for (const docSnap of activeSnap.docs) {
    const o = docSnap.data();
    const provId = String(o.activeProviderId || o.providerId || '');
    const provOrderId = String(o.providerOrderId || '');
    if (
      !provId ||
      !provOrderId ||
      ['DISPATCHING', 'FAILED', 'AWAITING_STOCK', 'NEEDS_REVIEW', 'RETRY_QUEUED'].includes(provOrderId)
    ) {
      continue;
    }
    const list = grouped.get(provId) || [];
    list.push(docSnap);
    grouped.set(provId, list);
  }

  let updated = 0;
  let refunded = 0;

  for (const [provId, docs] of grouped.entries()) {
    const provDoc = await adminDb.collection('providers').doc(provId).get();
    if (!provDoc.exists) continue;
    const pData = provDoc.data()!;
    if (!pData.apiKeyEncrypted) continue;
    const provName = String(pData.name || 'Provider');

    const provOrderIds = docs.map((d) => String(d.data().providerOrderId));
    let statusMap: Record<string, { status: OrderStatus; startCount: number; remains: number; charge?: number }> = {};

    try {
      statusMap = await executeProviderCall({
        providerId: provId,
        providerName: provName,
        apiUrl: String(pData.apiUrl),
        apiKeyEncrypted: String(pData.apiKeyEncrypted),
        action: provOrderIds.length > 1 ? 'status_batch' : 'status',
        run: (adapter) => adapter.getOrdersStatusBatch(provOrderIds),
      });
    } catch {
      // Fallback to individual status calls if provider does not support batch `orders` param
      for (const docSnap of docs) {
        const oid = String(docSnap.data().providerOrderId);
        try {
          statusMap[oid] = await executeProviderCall({
            providerId: provId,
            providerName: provName,
            apiUrl: String(pData.apiUrl),
            apiKeyEncrypted: String(pData.apiKeyEncrypted),
            action: 'status',
            orderNumber: Number(docSnap.data().orderNumber),
            run: (adapter) => adapter.getOrderStatus(oid),
          });
        } catch {
          // Skip individual error
        }
      }
    }

    for (const docSnap of docs) {
      const o = docSnap.data();
      const oid = String(o.providerOrderId);
      const statusRes = statusMap[oid];
      if (!statusRes) continue;

      try {
        if (
          statusRes.status === 'Canceled' ||
          statusRes.status === 'Partial' ||
          statusRes.status === 'Failed'
        ) {
          const res = await refundOrderInTx({
            orderDocId: docSnap.id,
            targetStatus: statusRes.status,
            remains: statusRes.remains,
            startCount: statusRes.startCount,
            providerActualCharge: statusRes.charge,
            reason: `Auto-sync ${statusRes.status} refund`,
            actorEmail: 'system@ghourismm.com',
          });
          if (res.refunded > 0) refunded += 1;
          updated += 1;
        } else if (
          statusRes.status !== o.status ||
          statusRes.startCount !== o.startCount ||
          statusRes.remains !== o.remains ||
          statusRes.charge !== undefined
        ) {
          const sellPrice = Number(o.sellPrice ?? o.charge ?? 0);
          const actualCost =
            statusRes.charge !== undefined ? roundCurrency(statusRes.charge, 4) : Number(o.providerCost ?? 0);
          const updateFields: Record<string, unknown> = {
            status: statusRes.status,
            startCount: statusRes.startCount,
            remains: statusRes.status === 'Completed' ? 0 : statusRes.remains,
            profit: roundCurrency(sellPrice - Number(o.refundedAmount || 0) - actualCost, 4),
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (statusRes.charge !== undefined) {
            updateFields.providerActualCharge = actualCost;
          }
          await docSnap.ref.update(updateFields);
          updated += 1;
        }
      } catch {
        // Non-fatal
      }
    }
  }

  return { checked: activeSnap.size, updated, refunded };
}

export async function syncAllProviderCatalogsAndPrices(params?: {
  actorUid?: string;
  actorEmail?: string;
}): Promise<{
  checkedProviders: number;
  changedCount: number;
  lossRiskCount: number;
  autoAdjustedCount: number;
  unavailableCount: number;
}> {
  const settingsSnap = await adminDb.collection('settings').doc('site').get();
  const sData = settingsSnap.data() || {};
  const autoDisableLossRisk = Boolean(sData.autoDisableLossRisk);
  const autoAdjustPrice = Boolean(sData.autoAdjustPriceOnRateIncrease);

  const provSnap = await adminDb.collection('providers').where('enabled', '==', true).get();
  let checkedProviders = 0;
  let changedCount = 0;
  let lossRiskCount = 0;
  let autoAdjustedCount = 0;
  let unavailableCount = 0;

  for (const pDoc of provSnap.docs) {
    const pData = pDoc.data();
    if (!pData.apiKeyEncrypted) continue;
    const provName = String(pData.name || 'Provider');

    try {
      const upstream = await executeProviderCall({
        providerId: pDoc.id,
        providerName: provName,
        apiUrl: String(pData.apiUrl),
        apiKeyEncrypted: String(pData.apiKeyEncrypted),
        action: 'services',
        run: (adapter) => adapter.getServices(),
      });
      checkedProviders += 1;

      if (upstream.length === 0) continue;
      const upstreamMap = new Map(upstream.map((u) => [u.providerServiceId, u]));
      const svcSnap = await adminDb.collection('services').where('providerId', '==', pDoc.id).get();
      const batch = adminDb.batch();

      for (const sDoc of svcSnap.docs) {
        const s = sDoc.data();
        const up = upstreamMap.get(String(s.providerServiceId));

        if (!up) {
          unavailableCount += 1;
          batch.update(sDoc.ref, {
            providerUnavailable: true,
            enabled: false,
            autoDisabledReason: 'provider_removed',
            updatedAt: FieldValue.serverTimestamp(),
          });
          continue;
        }

        const oldRate = Number(s.providerRatePer1000);
        const newRate = up.providerRatePer1000;
        const margin = Number(s.marginPercent) || 0;
        let sellRate = Number(s.ratePer1000) || 0;
        const rateChanged = detectPriceChange(oldRate, newRate);

        const updates: Record<string, unknown> = {
          providerUnavailable: false,
        };

        if (rateChanged) {
          changedCount += 1;
          updates.previousProviderRate = oldRate;
          updates.providerRatePer1000 = newRate;
          updates.priceChanged = true;

          if (autoAdjustPrice) {
            sellRate = computeResellerPrice(newRate, margin);
            updates.ratePer1000 = sellRate;
            updates.priceChanged = false;
            autoAdjustedCount += 1;
          }
        }

        const lossRisk = isServiceLossRisk(sellRate, newRate);
        updates.lossRisk = lossRisk;
        if (lossRisk) {
          lossRiskCount += 1;
          if (autoDisableLossRisk && s.enabled !== false) {
            updates.enabled = false;
            updates.autoDisabledReason = 'loss_risk';
          }
        }

        if (Object.keys(updates).length > 1 || rateChanged || lossRisk !== Boolean(s.lossRisk)) {
          updates.updatedAt = FieldValue.serverTimestamp();
          batch.update(sDoc.ref, updates);
        }
      }

      await batch.commit();
    } catch {
      // Continue syncing remaining providers
    }
  }

  await appendAuditLog({
    actorUid: params?.actorUid || 'system',
    actorEmail: params?.actorEmail || 'system@ghourismm.com',
    action: 'Synced Catalog Prices & Safety',
    target: `${checkedProviders} providers`,
    detail: `Price changes: ${changedCount}, Loss risk: ${lossRiskCount}, Auto-adjusted: ${autoAdjustedCount}, Unavailable hidden: ${unavailableCount}.`,
    severity: lossRiskCount > 0 || unavailableCount > 0 ? 'warning' : 'info',
  });

  return {
    checkedProviders,
    changedCount,
    lossRiskCount,
    autoAdjustedCount,
    unavailableCount,
  };
}

export async function approveOrRejectPaymentProof(params: {
  proofId: string;
  decision: 'Approved' | 'Rejected';
  adminEmail: string;
  adminUid: string;
}): Promise<{ amountCredited: number }> {
  const proofRef = adminDb.collection('paymentProofs').doc(params.proofId);
  const txnRef = adminDb.collection('transactions').doc();

  const res = await adminDb.runTransaction(async (tx) => {
    const proofSnap = await tx.get(proofRef);
    if (!proofSnap.exists) {
      throw new Error('Payment proof not found.');
    }
    const proof = proofSnap.data()!;
    if (proof.status !== 'Pending') {
      throw new Error(`Payment proof ${params.proofId} has already been ${proof.status}.`);
    }

    let amountCredited = 0;
    if (params.decision === 'Approved') {
      const userRef = adminDb.collection('users').doc(String(proof.userId));
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        throw new Error('Target user account does not exist.');
      }
      const userData = userSnap.data()!;
      const amount = roundCurrency(Number(proof.amount) || 0, 4);
      const balanceBefore = roundCurrency(Number(userData.balance) || 0, 4);
      const balanceAfter = roundCurrency(balanceBefore + amount, 4);
      amountCredited = amount;

      tx.update(userRef, {
        balance: balanceAfter,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(txnRef, {
        id: txnRef.id,
        userId: String(proof.userId),
        userEmail: String(proof.userEmail || userData.email || ''),
        type: 'Deposit',
        description: `${proof.method} Approved (${proof.referenceId})`,
        reason: `Manual deposit proof ${params.proofId} approved`,
        actorEmail: params.adminEmail,
        amount,
        balanceBefore,
        balanceAfter,
        method: String(proof.method),
        referenceId: String(proof.referenceId),
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(proofRef, {
      status: params.decision,
      reviewedBy: params.adminEmail,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { amountCredited };
  });

  await appendAuditLog({
    actorUid: params.adminUid,
    actorEmail: params.adminEmail,
    action: `${params.decision} Payment Proof`,
    target: params.proofId,
    detail:
      params.decision === 'Approved'
        ? `Credited $${res.amountCredited.toFixed(2)} via ledger transaction.`
        : 'Rejected manual deposit proof.',
    severity: params.decision === 'Rejected' ? 'warning' : 'info',
  });

  return res;
}

export async function ensureDefaultSettingsAndCatalog(): Promise<void> {
  const settingsRef = adminDb.collection('settings').doc('site');
  const cmsRef = adminDb.collection('settings').doc('cms');
  const legalRef = adminDb.collection('settings').doc('legal');
  const emailsRef = adminDb.collection('settings').doc('emails');

  const [settingsSnap, cmsSnap, legalSnap, emailsSnap, catsSnap] = await Promise.all([
    settingsRef.get(),
    cmsRef.get(),
    legalRef.get(),
    emailsRef.get(),
    adminDb.collection('categories').limit(1).get(),
  ]);

  if (!settingsSnap.exists) {
    await settingsRef.set({
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: 'system',
    });
  } else {
    const existing = settingsSnap.data();
    const patch: Record<string, unknown> = {};
    if (existing?.siteName === 'SocialPulse') patch.siteName = 'GhouriSmm';
    if (existing?.supportEmail === 'desk@socialpulse.io') patch.supportEmail = 'desk@ghourismm.com';
    if (!existing?.currencySymbol) patch.currencySymbol = '$';
    if (!existing?.currencyRates) patch.currencyRates = DEFAULT_SITE_SETTINGS.currencyRates;
    if (!existing?.whatsappNumber) patch.whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber;
    if (!existing?.adminSessionDuration) patch.adminSessionDuration = '12h';
    if (!existing?.paymentMethods || existing?.paymentMethods?.manualBinance === undefined) {
      patch.paymentMethods = {
        manualJazzCash: existing?.paymentMethods?.manualJazzCash ?? true,
        manualEasyPaisa: existing?.paymentMethods?.manualEasyPaisa ?? true,
        manualBinance: existing?.paymentMethods?.manualBinance ?? existing?.paymentMethods?.manualUsdt ?? true,
      };
    }
    if (!existing?.manualPaymentInstructions) {
      patch.manualPaymentInstructions = DEFAULT_SITE_SETTINGS.manualPaymentInstructions;
    } else {
      const m = existing.manualPaymentInstructions as Record<string, unknown>;
      const needsUpgrade =
        m.easyPaisaAccountNumber === '03450000000' ||
        m.easyPaisaAccountTitle === 'GhouriSmm Merchant' ||
        !m.binanceLabel;
      if (needsUpgrade) {
        patch.manualPaymentInstructions = {
          ...DEFAULT_SITE_SETTINGS.manualPaymentInstructions,
          ...m,
          easyPaisaLabel:
            !m.easyPaisaLabel || m.easyPaisaLabel === 'EasyPaisa / Raast'
              ? 'EasyPaisa / SadaPay'
              : m.easyPaisaLabel,
          easyPaisaAccountTitle:
            !m.easyPaisaAccountTitle || m.easyPaisaAccountTitle === 'GhouriSmm Merchant'
              ? 'Muhammad Iqrash'
              : m.easyPaisaAccountTitle,
          easyPaisaAccountNumber:
            !m.easyPaisaAccountNumber || m.easyPaisaAccountNumber === '03450000000'
              ? '03002023214'
              : m.easyPaisaAccountNumber,
          easyPaisaDetails:
            !m.easyPaisaAccountNumber || m.easyPaisaAccountNumber === '03450000000'
              ? DEFAULT_SITE_SETTINGS.manualPaymentInstructions.easyPaisaDetails
              : m.easyPaisaDetails,
          binanceLabel: m.binanceLabel || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceLabel,
          binancePayId: m.binancePayId || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binancePayId,
          binanceWalletAddress:
            m.binanceWalletAddress || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceWalletAddress,
          binanceQrUrl: m.binanceQrUrl ?? '',
          binanceDetails: m.binanceDetails || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceDetails,
        };
      }
    }
    if (Object.keys(patch).length > 0) {
      patch.updatedAt = FieldValue.serverTimestamp();
      await settingsRef.update(patch);
    }
  }

  if (!cmsSnap.exists) {
    await cmsRef.set({
      ...DEFAULT_CMS_CONFIG,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: 'system',
    });
  }

  if (!legalSnap.exists) {
    await legalRef.set({
      ...DEFAULT_LEGAL_PAGES,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: 'system',
    });
  }

  if (!emailsSnap.exists) {
    await emailsRef.set({
      ...DEFAULT_EMAIL_TEMPLATES,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: 'system',
    });
  }

  if (catsSnap.empty) {
    const batch = adminDb.batch();
    for (const c of DEFAULT_CATEGORIES) {
      batch.set(adminDb.collection('categories').doc(c.id), {
        ...c,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

export { computeResellerPrice };
