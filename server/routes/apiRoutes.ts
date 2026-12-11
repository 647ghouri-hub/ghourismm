import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  adminAuth,
  adminDb,
  emailToInviteId,
  ensureUserAndAdminBootstrap,
  FieldValue,
  getConfiguredOwnerEmail,
  getSafeClientIp,
  isIamPermissionError,
} from '../firebaseAdmin.ts';
import {
  decryptSecret,
  encryptSecret,
  generateUserApiKey,
  maskSecretKey,
  sha256Hex,
} from '../crypto.ts';
import {
  fetchFirestoreDocViaCallerToken,
  requireActiveUser,
  requireAdmin,
  requireAuth,
  requireOwner,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  adjustUserBalanceInTx,
  adminSwitchProviderAndRetry,
  appendAuditLog,
  approveOrRejectPaymentProof,
  dispatchOrderWithEngine,
  ensureDefaultSettingsAndCatalog,
  placeOrderServer,
  processAwaitingStockOrders,
  refundOrderInTx,
  syncAllProviderCatalogsAndPrices,
  syncOrdersWithProviders,
} from '../logic/ordersAndLedger.ts';
import {
  executeProviderCall,
  getProviderBalanceCached,
  invalidateProviderBalanceCache,
  logProviderApiCall,
} from '../logic/providerGateway.ts';
import {
  SmmV2Adapter,
  testBalanceWithEndpointProbe,
} from '../adapters/providerAdapter.ts';
import {
  adminInviteCreateSchema,
  adminLoginAttemptSchema,
  adminOrderStatusSchema,
  adminSuspendSchema,
  adminSwitchProviderSchema,
  adminUpdatePermissionsSchema,
  bulkServicesSchema,
  categoryReorderSchema,
  categoryUpsertSchema,
  cmsUpdateSchema,
  emailTemplatesUpdateSchema,
  importServicesSchema,
  legalPagesUpdateSchema,
  manualServiceCreateSchema,
  orderCreateSchema,
  paymentProofCreateSchema,
  paymentReviewSchema,
  providerCreateSchema,
  providerUpdateSchema,
  serviceUpdateSchema,
  settingsUpdateSchema,
  userBalanceAdjustSchema,
  userCustomRatesSchema,
  userStandingSchema,
} from '../validation.ts';
import { computeResellerPrice, detectPriceChange, roundCurrency } from '../../src/utils/smm.ts';
import { isServiceLossRisk, redactApiKeyFromText } from '../../src/utils/autoPurchase.ts';
import { normalizeProviderUrl } from '../../src/utils/providerParser.ts';
import { INITIAL_SERVICES } from '../../src/data/mockData.ts';
import {
  canModifyAdminTarget,
  isOwnerEmail,
  normalizeEmail,
  resolveSessionMaxAgeSeconds,
  sanitizePermissionsForAdmin,
} from '../../src/utils/rbac.ts';

export const apiRouter = Router();

const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many API requests, please retry shortly.' },
});

apiRouter.use(generalApiLimiter);

// In-memory sliding window tracker for unknown /admin/login attempts (with 15m temporary lockout)
const adminLoginFailures = new Map<string, { count: number; windowStartMs: number; lockedUntilMs: number }>();
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_MAX_ATTEMPTS = 5;

function handleServerError(
  res: { status: (code: number) => { json: (body: unknown) => void } },
  err: unknown,
  fallback: string
) {
  if (isIamPermissionError(err)) {
    res.status(503).json({
      error: 'SERVER_IAM_REQUIRED',
      message:
        'Server-side Firebase Admin credentials are not configured on this host. Set FIREBASE_SERVICE_ACCOUNT_JSON (or grant roles/datastore.user & roles/firebaseauth.admin on Cloud Run) to enable automated ledger & API v2 endpoints.',
    });
    return;
  }
  const msg = err instanceof Error ? err.message : fallback;
  res.status(400).json({ error: msg });
}

// ---------------------------------------------------------------------------
// Auth Session, OWNER_EMAIL Bootstrap & Monitored /admin/login Attempts
// ---------------------------------------------------------------------------
apiRouter.post('/auth/session', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const decoded = req.authUser!;
    const fallbackName = typeof req.body?.name === 'string' ? req.body.name : undefined;
    const result = await ensureUserAndAdminBootstrap(decoded, fallbackName);
    let sessionDuration: '12h' | '7d' = '12h';
    if (result.iamAvailable) {
      await ensureDefaultSettingsAndCatalog().catch(() => {});
      const settingsSnap = await adminDb.collection('settings').doc('site').get().catch(() => null);
      if (settingsSnap?.exists && settingsSnap.data()?.adminSessionDuration === '7d') {
        sessionDuration = '7d';
      }
    }
    const authTime = decoded.auth_time || Math.floor(Date.now() / 1000);
    const maxAgeSec = resolveSessionMaxAgeSeconds(sessionDuration);
    res.json({
      ...result,
      sessionDuration,
      sessionExpiresAt: (authTime + maxAgeSec) * 1000,
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to establish session.');
  }
});

apiRouter.post('/auth/admin-login-attempt', async (req, res) => {
  const parsed = adminLoginAttemptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login attempt payload.' });
    return;
  }

  const ip = getSafeClientIp(req);
  const emailNorm = normalizeEmail(parsed.data.email);
  const now = Date.now();
  const key = `${ip}`;

  let tracker = adminLoginFailures.get(key);
  if (tracker && now - tracker.windowStartMs > ADMIN_LOGIN_WINDOW_MS && now > tracker.lockedUntilMs) {
    tracker = undefined;
    adminLoginFailures.delete(key);
  }

  if (tracker && now < tracker.lockedUntilMs) {
    const retryAfterSec = Math.max(1, Math.ceil((tracker.lockedUntilMs - now) / 1000));
    res.status(429).json({
      error: 'RATE_LIMITED',
      lockedUntilMs: tracker.lockedUntilMs,
      retryAfterSec,
      message: `Too many unauthorized admin login attempts. Temporarily locked for ${Math.ceil(retryAfterSec / 60)} minute(s).`,
    });
    return;
  }

  const nextCount = (tracker?.count || 0) + 1;
  const lockedUntilMs = nextCount >= ADMIN_LOGIN_MAX_ATTEMPTS ? now + ADMIN_LOGIN_WINDOW_MS : 0;
  adminLoginFailures.set(key, {
    count: nextCount,
    windowStartMs: tracker?.windowStartMs || now,
    lockedUntilMs,
  });

  try {
    const alertRef = adminDb.collection('securityAlerts').doc();
    await alertRef.set({
      id: alertRef.id,
      type: lockedUntilMs > 0 ? 'rate_limited_admin_login' : 'unknown_admin_login',
      emailAttempted: emailNorm || 'unknown',
      ip,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
      count: nextCount,
      lockedUntilMs,
      createdAt: FieldValue.serverTimestamp(),
    });
    await appendAuditLog({
      actorUid: 'anonymous',
      actorRole: 'system',
      actorEmail: emailNorm || 'unknown@anonymous',
      action: lockedUntilMs > 0 ? 'Admin Login Lockout Triggered' : 'Unauthorized Admin Login Attempt',
      target: '/admin/login',
      ip,
      detail: `Failed restricted /admin/login attempt #${nextCount} for "${emailNorm || 'unknown'}" (${parsed.data.reason}).`,
      severity: 'critical',
    });
  } catch {
    // Non-fatal logging fallback
  }

  if (lockedUntilMs > 0) {
    res.status(429).json({
      error: 'RATE_LIMITED',
      lockedUntilMs,
      retryAfterSec: Math.ceil(ADMIN_LOGIN_WINDOW_MS / 1000),
      message: 'Too many unauthorized admin login attempts. Temporary 15-minute lockout activated.',
    });
    return;
  }

  res.status(403).json({
    error: 'UNAUTHORIZED_ADMIN_LOGIN',
    remainingAttempts: Math.max(0, ADMIN_LOGIN_MAX_ATTEMPTS - nextCount),
    message: 'Credentials are not authorized for restricted console access.',
  });
});

// ---------------------------------------------------------------------------
// Authenticated User Endpoints (Orders, Refill, Cancel, Payment Proofs, API Key)
// ---------------------------------------------------------------------------
apiRouter.post('/orders', requireActiveUser, async (req: AuthenticatedRequest, res) => {
  const parsed = orderCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const result = await placeOrderServer({
      userId: req.authUser!.uid,
      serviceIdOrDisplayId: d.serviceId,
      link: d.link,
      quantity: d.quantity,
      comments: d.comments,
      runs: d.runs,
      interval: d.interval,
      idempotencyKey: d.idempotencyKey,
    });
    res.status(result.status === 'Failed' ? 502 : 201).json(result);
  } catch (err) {
    handleServerError(res, err, 'Unable to place order.');
  }
});

apiRouter.post('/orders/:orderDocId/refill', requireActiveUser, async (req: AuthenticatedRequest, res) => {
  try {
    const orderRef = adminDb.collection('orders').doc(req.params.orderDocId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const o = snap.data()!;
    if (o.userId !== req.authUser!.uid) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (!o.refillSupported || o.status !== 'Completed') {
      res.status(400).json({ error: 'Order is not eligible for refill.' });
      return;
    }
    const targetProvId = String(o.activeProviderId || o.providerId || '');
    if (targetProvId === 'manual') {
      await orderRef.update({
        status: 'Processing',
        refillStatus: 'Requested',
        updatedAt: FieldValue.serverTimestamp(),
      });
      res.json({ ok: true, refill: true, refillStatus: 'Requested' });
      return;
    }
    const provSnap = await adminDb.collection('providers').doc(targetProvId).get();
    if (!provSnap.exists || !provSnap.data()?.apiKeyEncrypted) {
      res.status(400).json({ error: 'Fulfillment node is currently unavailable.' });
      return;
    }
    const refillRes = await executeProviderCall({
      providerId: targetProvId,
      providerName: String(provSnap.data()!.name),
      apiUrl: String(provSnap.data()!.apiUrl),
      apiKeyEncrypted: String(provSnap.data()!.apiKeyEncrypted),
      action: 'refill',
      orderNumber: Number(o.orderNumber),
      run: (adapter) => adapter.refillOrder(String(o.providerOrderId)),
    });
    const nextRefillStatus = refillRes.refill === false ? 'Rejected' : 'Requested';
    await orderRef.update({
      status: nextRefillStatus === 'Rejected' ? o.status : 'Processing',
      refillStatus: nextRefillStatus,
      refillId: typeof refillRes.refill === 'string' ? refillRes.refill : '',
      updatedAt: FieldValue.serverTimestamp(),
    });
    res.json({ ok: true, refill: refillRes.refill, refillStatus: nextRefillStatus });
  } catch (err) {
    handleServerError(res, err, 'Refill request failed.');
  }
});

apiRouter.post('/orders/:orderDocId/cancel', requireActiveUser, async (req: AuthenticatedRequest, res) => {
  try {
    const orderRef = adminDb.collection('orders').doc(req.params.orderDocId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const o = snap.data()!;
    if (o.userId !== req.authUser!.uid) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (
      !o.cancelSupported ||
      !['Pending', 'Pending - Awaiting Stock', 'Processing', 'In Progress'].includes(String(o.status))
    ) {
      res.status(400).json({ error: 'This order cannot be canceled.' });
      return;
    }
    const targetProvId = String(o.activeProviderId || o.providerId || '');
    if (targetProvId && targetProvId !== 'manual' && o.providerDispatched) {
      const provSnap = await adminDb.collection('providers').doc(targetProvId).get();
      if (provSnap.exists && provSnap.data()?.apiKeyEncrypted) {
        await executeProviderCall({
          providerId: targetProvId,
          providerName: String(provSnap.data()!.name),
          apiUrl: String(provSnap.data()!.apiUrl),
          apiKeyEncrypted: String(provSnap.data()!.apiKeyEncrypted),
          action: 'cancel',
          orderNumber: Number(o.orderNumber),
          run: (adapter) => adapter.cancelOrder(String(o.providerOrderId)),
        }).catch(() => {});
      }
    }
    const refundRes = await refundOrderInTx({
      orderDocId: orderRef.id,
      targetStatus: 'Canceled',
      reason: 'Canceled by customer',
      actorEmail: String(req.authUser!.email || ''),
    });
    res.json({ ok: true, refunded: refundRes.refunded });
  } catch (err) {
    handleServerError(res, err, 'Order cancellation failed.');
  }
});

apiRouter.post('/payments/proof', requireActiveUser, async (req: AuthenticatedRequest, res) => {
  const parsed = paymentProofCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment proof.', details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const settingsSnap = await adminDb.collection('settings').doc('site').get();
    const minDep = Number(settingsSnap.data()?.minDeposit ?? 5);
    if (d.amount < minDep) {
      res.status(400).json({ error: `Minimum manual deposit is $${minDep.toFixed(2)}.` });
      return;
    }
    const proofRef = adminDb.collection('paymentProofs').doc();
    await proofRef.set({
      id: proofRef.id,
      userId: req.authUser!.uid,
      userEmail: String(req.authUser!.email || ''),
      method: d.method,
      amount: roundCurrency(d.amount, 2),
      referenceId: d.referenceId,
      note: d.note || 'Manual wallet top-up proof.',
      screenshotLabel: d.screenshotLabel,
      screenshotPreviewUrl: d.screenshotPreviewUrl || '',
      status: 'Pending',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    res.status(201).json({ ok: true, proofId: proofRef.id });
  } catch (err) {
    handleServerError(res, err, 'Failed to submit payment proof.');
  }
});

apiRouter.post('/user/api-key', requireActiveUser, async (req: AuthenticatedRequest, res) => {
  try {
    const uid = req.authUser!.uid;
    const rawKey = generateUserApiKey();
    const keyHash = sha256Hex(rawKey);
    const keyMasked = maskSecretKey(rawKey);

    const existingKeys = await adminDb.collection('apiKeys').where('uid', '==', uid).get();
    const batch = adminDb.batch();
    for (const docSnap of existingKeys.docs) {
      batch.delete(docSnap.ref);
    }
    batch.set(adminDb.collection('apiKeys').doc(keyHash), {
      hash: keyHash,
      uid,
      keyMasked,
      createdAt: FieldValue.serverTimestamp(),
    });
    batch.update(adminDb.collection('users').doc(uid), {
      apiKeyMasked: keyMasked,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    res.json({ apiKey: rawKey, apiKeyMasked: keyMasked });
  } catch (err) {
    handleServerError(res, err, 'Failed to generate API key.');
  }
});

// ---------------------------------------------------------------------------
// Owner-Only Team Management (Add Gmail Admin, Permissions, Suspend, Remove)
// ---------------------------------------------------------------------------
apiRouter.get('/admin/team', requireOwner, async (_req: AuthenticatedRequest, res) => {
  try {
    const [adminsSnap, invitesSnap] = await Promise.all([
      adminDb.collection('admins').get(),
      adminDb.collection('adminInvites').get(),
    ]);
    const members = adminsSnap.docs.map((d) => {
      const x = d.data();
      return {
        uid: d.id,
        email: String(x.email || ''),
        role: x.role === 'owner' ? 'owner' : 'admin',
        status: x.status === 'Suspended' ? 'Suspended' : 'Active',
        permissions:
          x.role === 'owner'
            ? sanitizePermissionsForAdmin(null) // ignored for owner in UI
            : sanitizePermissionsForAdmin(x.permissions),
        grantedBy: String(x.grantedBy || ''),
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : '',
        lastLoginAt: x.lastLoginAt?.toDate ? x.lastLoginAt.toDate().toISOString() : '',
      };
    });
    const invites = invitesSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        email: String(x.email || ''),
        permissions: sanitizePermissionsForAdmin(x.permissions),
        status: x.status || 'Pending',
        invitedBy: String(x.invitedBy || ''),
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : '',
        acceptedAt: x.acceptedAt?.toDate ? x.acceptedAt.toDate().toISOString() : '',
      };
    });
    res.json({ members, invites, ownerEmail: getConfiguredOwnerEmail() });
  } catch (err) {
    handleServerError(res, err, 'Failed to load team directory.');
  }
});

apiRouter.post('/admin/team/invite', requireOwner, async (req: AuthenticatedRequest, res) => {
  const parsed = adminInviteCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid admin email or permissions payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const targetEmail = normalizeEmail(parsed.data.email);
    const ownerEmail = getConfiguredOwnerEmail();
    if (isOwnerEmail(targetEmail, ownerEmail)) {
      res.status(400).json({ error: 'The Owner email is already permanent Super Admin.' });
      return;
    }

    const safePerms = sanitizePermissionsForAdmin(parsed.data.permissions);
    const inviteId = emailToInviteId(targetEmail);
    const inviteRef = adminDb.collection('adminInvites').doc(inviteId);
    const actorEmail = String(req.authUser!.email || ownerEmail);
    const ip = getSafeClientIp(req);

    // Check if an existing Auth user already matches this email for instant promotion
    let promotedUid: string | null = null;
    try {
      const existingAuthUser = await adminAuth.getUserByEmail(targetEmail);
      if (existingAuthUser) {
        promotedUid = existingAuthUser.uid;
        await Promise.all([
          adminAuth.setCustomUserClaims(promotedUid, { admin: true, role: 'admin' }),
          adminDb.collection('admins').doc(promotedUid).set({
            uid: promotedUid,
            email: targetEmail,
            role: 'admin',
            status: 'Active',
            permissions: safePerms,
            grantedBy: actorEmail,
            createdAt: FieldValue.serverTimestamp(),
            lastLoginAt: FieldValue.serverTimestamp(),
          }),
          adminDb.collection('users').doc(promotedUid).set(
            {
              uid: promotedUid,
              email: targetEmail,
              role: 'admin',
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          ),
          inviteRef.set({
            id: inviteId,
            email: targetEmail,
            permissions: safePerms,
            status: 'Accepted',
            invitedBy: actorEmail,
            acceptedUid: promotedUid,
            createdAt: FieldValue.serverTimestamp(),
            acceptedAt: FieldValue.serverTimestamp(),
          }),
        ]);
      }
    } catch {
      // User hasn't signed up yet -> store pending invite
    }

    if (!promotedUid) {
      await inviteRef.set({
        id: inviteId,
        email: targetEmail,
        permissions: safePerms,
        status: 'Pending',
        invitedBy: actorEmail,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: 'owner',
      actorEmail,
      action: promotedUid ? 'Promoted Existing User to Admin' : 'Invited New Admin',
      target: targetEmail,
      newValue: JSON.stringify(safePerms),
      ip,
      detail: promotedUid
        ? `Instantly promoted existing account ${targetEmail} (${promotedUid}) to Admin.`
        : `Saved pending Google Sign-In admin invite for ${targetEmail}.`,
      severity: 'warning',
    });

    res.status(201).json({
      ok: true,
      inviteId,
      promotedImmediately: Boolean(promotedUid),
      promotedUid,
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to invite administrator.');
  }
});

apiRouter.patch('/admin/team/:uid/permissions', requireOwner, async (req: AuthenticatedRequest, res) => {
  const parsed = adminUpdatePermissionsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid permissions payload.' });
    return;
  }
  try {
    const adminRef = adminDb.collection('admins').doc(req.params.uid);
    const snap = await adminRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Administrator not found.' });
      return;
    }
    const target = snap.data()!;
    const check = canModifyAdminTarget({
      actorRole: req.adminRole || 'user',
      actorUid: req.authUser!.uid,
      targetUid: req.params.uid,
      targetRole: target.role === 'owner' ? 'owner' : 'admin',
      targetEmail: String(target.email || ''),
      ownerEmail: getConfiguredOwnerEmail(),
    });
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }

    const oldPerms = sanitizePermissionsForAdmin(target.permissions);
    const newPerms = sanitizePermissionsForAdmin(parsed.data.permissions);
    await adminRef.update({
      permissions: newPerms,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: 'owner',
      actorEmail: String(req.authUser!.email || ''),
      action: 'Updated Admin Permissions',
      target: String(target.email || req.params.uid),
      oldValue: JSON.stringify(oldPerms),
      newValue: JSON.stringify(newPerms),
      ip: getSafeClientIp(req),
      detail: `Modified permission scope for ${target.email}.`,
      severity: 'warning',
    });
    res.json({ ok: true, permissions: newPerms });
  } catch (err) {
    handleServerError(res, err, 'Failed to update permissions.');
  }
});

apiRouter.patch('/admin/team/:uid/status', requireOwner, async (req: AuthenticatedRequest, res) => {
  const parsed = adminSuspendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status payload.' });
    return;
  }
  try {
    const adminRef = adminDb.collection('admins').doc(req.params.uid);
    const snap = await adminRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Administrator not found.' });
      return;
    }
    const target = snap.data()!;
    const check = canModifyAdminTarget({
      actorRole: req.adminRole || 'user',
      actorUid: req.authUser!.uid,
      targetUid: req.params.uid,
      targetRole: target.role === 'owner' ? 'owner' : 'admin',
      targetEmail: String(target.email || ''),
      ownerEmail: getConfiguredOwnerEmail(),
    });
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }

    const nextStatus = parsed.data.status;
    const prevStatus = String(target.status || 'Active');

    await adminRef.update({ status: nextStatus, updatedAt: FieldValue.serverTimestamp() });
    if (nextStatus === 'Suspended') {
      await Promise.all([
        adminAuth.setCustomUserClaims(req.params.uid, { admin: false, role: 'user' }).catch(() => {}),
        adminAuth.revokeRefreshTokens(req.params.uid).catch(() => {}),
        adminDb.collection('users').doc(req.params.uid).set(
          { role: 'user', updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        ),
      ]);
    } else {
      await Promise.all([
        adminAuth.setCustomUserClaims(req.params.uid, { admin: true, role: 'admin' }).catch(() => {}),
        adminDb.collection('users').doc(req.params.uid).set(
          { role: 'admin', updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        ),
      ]);
    }

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: 'owner',
      actorEmail: String(req.authUser!.email || ''),
      action: nextStatus === 'Suspended' ? 'Suspended Admin' : 'Reactivated Admin',
      target: String(target.email || req.params.uid),
      oldValue: prevStatus,
      newValue: nextStatus,
      ip: getSafeClientIp(req),
      detail:
        nextStatus === 'Suspended'
          ? `Suspended admin ${target.email} and revoked active refresh tokens.`
          : `Restored active admin standing for ${target.email}.`,
      severity: nextStatus === 'Suspended' ? 'critical' : 'warning',
    });
    res.json({ ok: true, status: nextStatus });
  } catch (err) {
    handleServerError(res, err, 'Failed to change admin status.');
  }
});

apiRouter.delete('/admin/team/:uid', requireOwner, async (req: AuthenticatedRequest, res) => {
  try {
    const adminRef = adminDb.collection('admins').doc(req.params.uid);
    const snap = await adminRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Administrator not found.' });
      return;
    }
    const target = snap.data()!;
    const check = canModifyAdminTarget({
      actorRole: req.adminRole || 'user',
      actorUid: req.authUser!.uid,
      targetUid: req.params.uid,
      targetRole: target.role === 'owner' ? 'owner' : 'admin',
      targetEmail: String(target.email || ''),
      ownerEmail: getConfiguredOwnerEmail(),
    });
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }

    const email = normalizeEmail(String(target.email || ''));
    await Promise.all([
      adminAuth.setCustomUserClaims(req.params.uid, { admin: false, role: 'user' }).catch(() => {}),
      adminAuth.revokeRefreshTokens(req.params.uid).catch(() => {}),
      adminRef.delete(),
      adminDb.collection('users').doc(req.params.uid).set(
        { role: 'user', updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      ),
      email
        ? adminDb.collection('adminInvites').doc(emailToInviteId(email)).delete().catch(() => {})
        : Promise.resolve(),
    ]);

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: 'owner',
      actorEmail: String(req.authUser!.email || ''),
      action: 'Removed Admin',
      target: email || req.params.uid,
      oldValue: 'admin',
      newValue: 'user',
      ip: getSafeClientIp(req),
      detail: `Removed administrator ${email || req.params.uid}, cleared claims, and revoked tokens.`,
      severity: 'critical',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to remove administrator.');
  }
});

apiRouter.delete('/admin/team/invites/:inviteId', requireOwner, async (req: AuthenticatedRequest, res) => {
  try {
    const ref = adminDb.collection('adminInvites').doc(req.params.inviteId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Invite not found.' });
      return;
    }
    const email = String(snap.data()!.email || req.params.inviteId);
    await ref.delete();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: 'owner',
      actorEmail: String(req.authUser!.email || ''),
      action: 'Revoked Admin Invite',
      target: email,
      oldValue: 'Pending',
      newValue: 'Revoked',
      ip: getSafeClientIp(req),
      detail: `Deleted pending admin invite for ${email}.`,
      severity: 'warning',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to revoke invite.');
  }
});

// ---------------------------------------------------------------------------
// Provider Management (manageProviders permission)
// ---------------------------------------------------------------------------
apiRouter.get('/admin/providers', requirePermission('manageProviders'), async (_req, res) => {
  try {
    const snap = await adminDb.collection('providers').orderBy('createdAt', 'desc').get();
    const providers = snap.docs.map((d) => {
      const data = d.data();
      const bal = Number(data.balance || 0);
      const threshold = Number(data.lowBalanceThreshold ?? 10);
      return {
        id: d.id,
        name: String(data.name),
        apiUrl: String(data.apiUrl),
        apiKeyMasked: String(data.apiKeyMasked || '****'),
        adapterType: 'smm_v2',
        note: String(data.note || ''),
        enabled: data.enabled !== false,
        balance: bal,
        currency: String(data.currency || 'USD'),
        lowBalanceThreshold: threshold,
        lowBalanceAlert: Boolean(data.lowBalanceAlert ?? bal < threshold),
        servicesCount: Number(data.servicesCount || 0),
        status: data.status || 'Disconnected',
        latencyMs: Number(data.latencyMs || 0),
        lastSynced: data.lastSyncedAt?.toDate ? data.lastSyncedAt.toDate().toISOString() : 'Never',
      };
    });
    res.json({ providers });
  } catch (err) {
    handleServerError(res, err, 'Failed to list providers.');
  }
});

apiRouter.post('/admin/providers', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  const parsed = providerCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid provider details.', details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const normUrl = normalizeProviderUrl(d.apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || 'Invalid provider API URL.' });
      return;
    }

    const ref = adminDb.collection('providers').doc();
    const apiKeyMasked = maskSecretKey(d.apiKey);
    const apiKeyEncrypted = encryptSecret(d.apiKey);

    await ref.set({
      id: ref.id,
      name: d.name,
      apiUrl: normUrl.url,
      apiKeyEncrypted,
      apiKeyMasked,
      adapterType: d.adapterType,
      note: d.note || '',
      enabled: d.enabled,
      balance: 0,
      currency: 'USD',
      lowBalanceThreshold: d.lowBalanceThreshold ?? 10,
      lowBalanceAlert: true,
      servicesCount: 0,
      status: 'Disconnected',
      latencyMs: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Added Provider',
      target: d.name,
      newValue: normUrl.url,
      ip: getSafeClientIp(req),
      detail: `Registered ${d.adapterType} endpoint ${normUrl.url} (low balance threshold $${d.lowBalanceThreshold ?? 10})`,
    });

    res.status(201).json({ id: ref.id, apiUrl: normUrl.url, apiKeyMasked });
  } catch (err) {
    handleServerError(res, err, 'Failed to create provider.');
  }
});

apiRouter.patch('/admin/providers/:id', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  const parsed = providerUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid provider update.', details: parsed.error.flatten() });
    return;
  }
  try {
    const ref = adminDb.collection('providers').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const current = snap.data()!;
    const d = parsed.data;
    const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    if (d.name !== undefined) updates.name = d.name;
    if (d.apiUrl !== undefined) {
      const normUrl = normalizeProviderUrl(d.apiUrl);
      if (!normUrl.ok || !normUrl.url) {
        res.status(400).json({ error: normUrl.error || 'Invalid provider API URL.' });
        return;
      }
      updates.apiUrl = normUrl.url;
    }
    if (d.note !== undefined) updates.note = d.note;
    if (d.enabled !== undefined) updates.enabled = d.enabled;
    if (d.lowBalanceThreshold !== undefined) {
      updates.lowBalanceThreshold = d.lowBalanceThreshold;
      updates.lowBalanceAlert = Number(current.balance || 0) < d.lowBalanceThreshold;
    }
    if (d.apiKey !== undefined) {
      updates.apiKeyEncrypted = encryptSecret(d.apiKey);
      updates.apiKeyMasked = maskSecretKey(d.apiKey);
    }

    await ref.update(updates);
    invalidateProviderBalanceCache(req.params.id);
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Updated Provider',
      target: d.name || String(current.name),
      oldValue: `enabled=${Boolean(current.enabled)}, threshold=${Number(current.lowBalanceThreshold ?? 10)}`,
      newValue: `enabled=${Boolean(d.enabled ?? current.enabled)}, threshold=${Number(d.lowBalanceThreshold ?? current.lowBalanceThreshold ?? 10)}`,
      ip: getSafeClientIp(req),
      detail: `Modified provider configuration (${Object.keys(d).join(', ')})`,
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to update provider.');
  }
});

apiRouter.delete('/admin/providers/:id', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  try {
    const ref = adminDb.collection('providers').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const name = String(snap.data()!.name);
    await ref.delete();
    invalidateProviderBalanceCache(req.params.id);
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Deleted Provider',
      target: name,
      oldValue: name,
      newValue: 'DELETED',
      ip: getSafeClientIp(req),
      detail: `Removed provider ${req.params.id}`,
      severity: 'warning',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to delete provider.');
  }
});

apiRouter.post('/admin/providers/:id/test', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  try {
    const ref = adminDb.collection('providers').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }

    try {
      const bal = await getProviderBalanceCached(req.params.id, { forceRefresh: true });
      let processedWaiting = 0;
      if (!bal.lowBalanceAlert && bal.balance > 0) {
        const procRes = await processAwaitingStockOrders(req.params.id).catch(() => null);
        processedWaiting = procRes?.dispatched || 0;
      }
      res.json({ ok: true, ...bal, processedWaiting });
    } catch (upstreamErr) {
      const msg = upstreamErr instanceof Error ? upstreamErr.message : 'Upstream connection failed.';
      await ref.update({
        status: 'Disconnected',
        lastError: msg.slice(0, 300),
        updatedAt: FieldValue.serverTimestamp(),
      });
      res.status(502).json({
        ok: false,
        error: msg,
      });
    }
  } catch (err) {
    handleServerError(res, err, 'Failed to test provider connection.');
  }
});

apiRouter.post('/admin/providers/process-pending', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  try {
    const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId : undefined;
    const summary = await processAwaitingStockOrders(providerId);
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Processed Awaiting Stock Orders',
      target: providerId || 'All Providers',
      ip: getSafeClientIp(req),
      detail: `Checked ${summary.checked} waiting orders · Dispatched ${summary.dispatched} · Re-enabled ${summary.reEnabledServices} services.`,
    });
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleServerError(res, err, 'Failed to process pending orders.');
  }
});

apiRouter.post('/admin/providers/:id/services/fetch', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  try {
    const ref = adminDb.collection('providers').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const prov = snap.data()!;
    const upstreamServices = await executeProviderCall({
      providerId: snap.id,
      providerName: String(prov.name),
      apiUrl: String(prov.apiUrl),
      apiKeyEncrypted: String(prov.apiKeyEncrypted || ''),
      action: 'services',
      run: (adapter) => adapter.getServices(),
    });

    const importedSnap = await adminDb
      .collection('services')
      .where('providerId', '==', snap.id)
      .get();
    const importedByProvSvcId = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
    for (const d of importedSnap.docs) {
      importedByProvSvcId.set(String(d.data().providerServiceId), d);
    }

    const resultList = [];
    let batch = adminDb.batch();
    let batchOps = 0;

    for (const svc of upstreamServices.slice(0, 10000)) {
      const docId = `${snap.id}_${svc.providerServiceId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      const existingImported = importedByProvSvcId.get(svc.providerServiceId);
      const prevRate = existingImported ? Number(existingImported.data().providerRatePer1000) : svc.providerRatePer1000;
      const changed = existingImported ? detectPriceChange(prevRate, svc.providerRatePer1000) : false;

      const rawItem = {
        id: docId,
        providerId: snap.id,
        providerName: String(prov.name),
        providerServiceId: svc.providerServiceId,
        name: svc.name,
        category: svc.category,
        serviceType: svc.serviceType,
        description: svc.description,
        providerRatePer1000: svc.providerRatePer1000,
        previousProviderRate: prevRate,
        priceChanged: changed,
        min: svc.min,
        max: svc.max,
        refill: svc.refill,
        dripFeed: svc.dripFeed,
        cancel: svc.cancel,
      };
      resultList.push(rawItem);

      if (resultList.length <= 1200) {
        batch.set(adminDb.collection('providerServices').doc(docId), {
          ...rawItem,
          fetchedAt: FieldValue.serverTimestamp(),
        });
        batchOps += 1;
        if (batchOps >= 400) {
          await batch.commit();
          batch = adminDb.batch();
          batchOps = 0;
        }
      }
    }

    if (batchOps > 0) {
      await batch.commit();
    }
    await ref.update({
      status: 'Connected',
      lastError: '',
      lastSyncedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    res.json({ services: resultList, total: upstreamServices.length });
  } catch (err) {
    handleServerError(res, err, 'Failed to fetch upstream service catalog.');
  }
});

// ---------------------------------------------------------------------------
// Authenticated Provider Gateway Proxy (Works on Both Full IAM & Starter Tier)
// Never returns decrypted API keys to browsers; validates admin permission + SSRF.
// ---------------------------------------------------------------------------
apiRouter.post('/provider-gateway/encrypt', requirePermission('manageProviders'), async (req, res) => {
  try {
    const rawUrl = typeof req.body?.apiUrl === 'string' ? req.body.apiUrl : '';
    const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';

    const normUrl = normalizeProviderUrl(rawUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || 'Invalid provider API URL.' });
      return;
    }

    if (rawKey) {
      if (rawKey.length < 4 || rawKey.length > 300) {
        res.status(400).json({ error: 'API secret key must be between 4 and 300 characters.' });
        return;
      }
      res.json({
        ok: true,
        apiUrl: normUrl.url,
        apiKeyEncrypted: encryptSecret(rawKey),
        apiKeyMasked: maskSecretKey(rawKey),
      });
      return;
    }

    res.json({ ok: true, apiUrl: normUrl.url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to validate provider endpoint.' });
  }
});

async function resolveStoredProviderCredentials(
  providerId: string,
  authToken?: string
): Promise<{ apiUrl: string; apiKeyEncrypted: string }> {
  if (!providerId) return { apiUrl: '', apiKeyEncrypted: '' };
  const snap = await adminDb.collection('providers').doc(providerId).get().catch(() => null);
  if (snap?.exists) {
    return {
      apiUrl: String(snap.data()?.apiUrl || ''),
      apiKeyEncrypted: String(snap.data()?.apiKeyEncrypted || ''),
    };
  }
  if (authToken) {
    const rest = await fetchFirestoreDocViaCallerToken('providers', providerId, authToken).catch(() => null);
    if (rest && rest.ok && rest.exists && rest.doc?.fields) {
      return {
        apiUrl: String(rest.doc.fields.apiUrl?.stringValue || ''),
        apiKeyEncrypted: String(rest.doc.fields.apiKeyEncrypted?.stringValue || ''),
      };
    }
  }
  return { apiUrl: '', apiKeyEncrypted: '' };
}

apiRouter.post('/provider-gateway/test', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId.trim() : '';
  const providerName = typeof req.body?.providerName === 'string' ? req.body.providerName.trim() : 'Provider';
  let apiUrl = typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : '';
  const rawKeyInput = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === 'string' ? req.body.apiKeyEncrypted.trim() : '';
  const threshold = Math.max(0, Number(req.body?.lowBalanceThreshold ?? 10) || 0);

  let rawKey = rawKeyInput;
  try {
    if (!rawKey) {
      if ((!apiKeyEncrypted || !apiUrl) && providerId) {
        const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
        if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
        if (!apiUrl) apiUrl = stored.apiUrl;
      }
      if (!apiKeyEncrypted) {
        res.status(400).json({ ok: false, error: 'Provider API key is required to test connection.' });
        return;
      }
      rawKey = decryptSecret(apiKeyEncrypted);
    }

    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ ok: false, error: normUrl.error || 'Invalid provider API URL.' });
      return;
    }

    const result = await testBalanceWithEndpointProbe(normUrl.url, rawKey);
    const lowBalanceAlert = result.balance < threshold;
    const status = result.latencyMs > 1500 ? 'Degraded' : 'Connected';

    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: 'balance',
        status: 'success',
        latencyMs: result.latencyMs,
        secretKeys: [rawKey],
      }).catch(() => {});
      await adminDb
        .collection('providers')
        .doc(providerId)
        .update({
          balance: result.balance,
          currency: result.currency,
          latencyMs: result.latencyMs,
          lowBalanceAlert,
          status,
          lastError: '',
          lastSyncedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    res.json({
      ok: true,
      balance: result.balance,
      currency: result.currency,
      latencyMs: result.latencyMs,
      lowBalanceAlert,
      status,
      resolvedApiUrl: result.resolvedApiUrl,
      suggestedApiUrl: result.suggestedApiUrl,
    });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : 'Upstream connection test failed.',
      rawKey ? [rawKey] : []
    );
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: 'balance',
        status: 'error',
        latencyMs: 0,
        error: safeMsg,
        secretKeys: rawKey ? [rawKey] : [],
      }).catch(() => {});
      await adminDb
        .collection('providers')
        .doc(providerId)
        .update({
          status: 'Disconnected',
          lastError: safeMsg.slice(0, 300),
          updatedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }
    res.status(502).json({ ok: false, error: safeMsg });
  }
});

apiRouter.post('/provider-gateway/services', requirePermission('manageProviders'), async (req: AuthenticatedRequest, res) => {
  const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId.trim() : '';
  const providerName = typeof req.body?.providerName === 'string' ? req.body.providerName.trim() : 'Provider';
  let apiUrl = typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : '';
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === 'string' ? req.body.apiKeyEncrypted.trim() : '';

  let rawKey = '';
  const started = Date.now();
  try {
    if ((!apiKeyEncrypted || !apiUrl) && providerId) {
      const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
      if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
      if (!apiUrl) apiUrl = stored.apiUrl;
    }
    if (!apiUrl || !apiKeyEncrypted) {
      res.status(400).json({ error: 'Provider URL and encrypted API key are required.' });
      return;
    }

    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || 'Invalid provider API URL.' });
      return;
    }

    rawKey = decryptSecret(apiKeyEncrypted);
    const adapter = new SmmV2Adapter(normUrl.url, rawKey);
    const upstreamServices = await adapter.getServices();

    const resultList = upstreamServices.slice(0, 10000).map((svc) => ({
      id: `${providerId || 'prov'}_${svc.providerServiceId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
      providerId,
      providerName,
      providerServiceId: svc.providerServiceId,
      name: svc.name,
      category: svc.category,
      serviceType: svc.serviceType,
      description: svc.description,
      providerRatePer1000: svc.providerRatePer1000,
      previousProviderRate: svc.providerRatePer1000,
      priceChanged: false,
      min: svc.min,
      max: svc.max,
      refill: svc.refill,
      dripFeed: svc.dripFeed,
      cancel: svc.cancel,
    }));

    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: 'services',
        status: 'success',
        latencyMs: Date.now() - started,
        secretKeys: [rawKey],
      }).catch(() => {});
    }

    res.json({ ok: true, services: resultList, total: upstreamServices.length });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : 'Failed to fetch upstream service catalog.',
      rawKey ? [rawKey] : []
    );
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: 'services',
        status: 'error',
        latencyMs: Date.now() - started,
        error: safeMsg,
        secretKeys: rawKey ? [rawKey] : [],
      }).catch(() => {});
    }
    res.status(502).json({ error: safeMsg });
  }
});

apiRouter.post('/provider-gateway/order', requirePermission('manageOrders'), async (req: AuthenticatedRequest, res) => {
  const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId.trim() : '';
  const providerName = typeof req.body?.providerName === 'string' ? req.body.providerName.trim() : 'Provider';
  let apiUrl = typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : '';
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === 'string' ? req.body.apiKeyEncrypted.trim() : '';
  const providerServiceId = typeof req.body?.providerServiceId === 'string' ? req.body.providerServiceId.trim() : '';
  const link = typeof req.body?.link === 'string' ? req.body.link.trim() : '';
  const quantity = Math.max(1, Math.floor(Number(req.body?.quantity) || 1));
  const serviceType = (req.body?.serviceType || 'Default') as 'Default' | 'Package' | 'Custom Comments' | 'Drip-feed';
  const comments = typeof req.body?.comments === 'string' ? req.body.comments : undefined;
  const runs = req.body?.runs !== undefined ? Number(req.body.runs) : undefined;
  const interval = req.body?.interval !== undefined ? Number(req.body.interval) : undefined;

  let rawKey = '';
  const started = Date.now();
  try {
    if ((!apiKeyEncrypted || !apiUrl) && providerId) {
      const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
      if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
      if (!apiUrl) apiUrl = stored.apiUrl;
    }
    if (!apiUrl || !apiKeyEncrypted || !providerServiceId || !link) {
      res.status(400).json({ error: 'Provider URL, encrypted key, service ID, and link are required.' });
      return;
    }
    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || 'Invalid provider API URL.' });
      return;
    }

    rawKey = decryptSecret(apiKeyEncrypted);
    const adapter = new SmmV2Adapter(normUrl.url, rawKey);
    const result = await adapter.createOrder({
      providerServiceId,
      link,
      quantity,
      serviceType,
      comments,
      runs,
      interval,
    });

    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: 'add',
        status: 'success',
        latencyMs: result.latencyMs,
        secretKeys: [rawKey],
      }).catch(() => {});
    }

    res.json({ ok: true, ...result });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : 'Failed to dispatch upstream order.',
      rawKey ? [rawKey] : []
    );
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: 'add',
        status: 'error',
        latencyMs: Date.now() - started,
        error: safeMsg,
        secretKeys: rawKey ? [rawKey] : [],
      }).catch(() => {});
    }
    res.status(502).json({ error: safeMsg });
  }
});

apiRouter.post('/provider-gateway/status', requirePermission('manageOrders'), async (req: AuthenticatedRequest, res) => {
  const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId.trim() : '';
  let apiUrl = typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : '';
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === 'string' ? req.body.apiKeyEncrypted.trim() : '';
  const providerOrderIds = Array.isArray(req.body?.providerOrderIds)
    ? req.body.providerOrderIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
    : [];

  let rawKey = '';
  try {
    if ((!apiKeyEncrypted || !apiUrl) && providerId) {
      const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
      if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
      if (!apiUrl) apiUrl = stored.apiUrl;
    }
    if (!apiUrl || !apiKeyEncrypted || providerOrderIds.length === 0) {
      res.status(400).json({ error: 'Provider URL, encrypted key, and order IDs are required.' });
      return;
    }
    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || 'Invalid provider API URL.' });
      return;
    }

    rawKey = decryptSecret(apiKeyEncrypted);
    const adapter = new SmmV2Adapter(normUrl.url, rawKey);
    const statuses: Record<string, unknown> = {};
    for (let i = 0; i < providerOrderIds.length; i += 100) {
      const chunk = providerOrderIds.slice(i, i + 100);
      const part = await adapter.getOrdersStatusBatch(chunk);
      Object.assign(statuses, part);
    }
    res.json({ ok: true, statuses });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : 'Failed to query order status.',
      rawKey ? [rawKey] : []
    );
    res.status(502).json({ error: safeMsg });
  }
});

// ---------------------------------------------------------------------------
// Categories & Services Catalog Management (manageServices permission)
// ---------------------------------------------------------------------------
apiRouter.post('/admin/categories', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  const parsed = categoryUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid category payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const slug = d.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'category';
    const docId = d.id || `cat_${slug}_${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const ref = adminDb.collection('categories').doc(docId);
    const prevSnap = await ref.get();

    let nextOrder = d.sortOrder;
    if (nextOrder === undefined) {
      if (prevSnap.exists) {
        nextOrder = Number(prevSnap.data()!.sortOrder || 1);
      } else {
        const allCats = await adminDb.collection('categories').get();
        nextOrder = allCats.size + 1;
      }
    }

    const oldName = prevSnap.exists ? String(prevSnap.data()!.name) : '';
    await ref.set(
      {
        id: docId,
        name: d.name,
        slug,
        icon: d.icon || 'Layers',
        sortOrder: nextOrder,
        defaultMarginPercent: d.defaultMarginPercent ?? 60,
        enabled: d.enabled !== false,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // If category was renamed, update matching services atomically
    if (oldName && oldName !== d.name) {
      const svcs = await adminDb.collection('services').where('category', '==', oldName).get();
      if (!svcs.empty) {
        const batch = adminDb.batch();
        for (const sDoc of svcs.docs) {
          batch.update(sDoc.ref, { category: d.name, updatedAt: FieldValue.serverTimestamp() });
        }
        await batch.commit();
      }
    }

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: prevSnap.exists ? 'Updated Category' : 'Created Category',
      target: d.name,
      oldValue: oldName || 'NEW',
      newValue: `${d.name} (margin ${d.defaultMarginPercent}%, enabled=${d.enabled})`,
      ip: getSafeClientIp(req),
      detail: prevSnap.exists ? `Updated category ${d.name}.` : `Created new category ${d.name}.`,
    });

    res.status(prevSnap.exists ? 200 : 201).json({ ok: true, id: docId });
  } catch (err) {
    handleServerError(res, err, 'Failed to save category.');
  }
});

apiRouter.post('/admin/categories/reorder', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  const parsed = categoryReorderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid category order payload.' });
    return;
  }
  try {
    const batch = adminDb.batch();
    parsed.data.orderedIds.forEach((id, idx) => {
      batch.update(adminDb.collection('categories').doc(id), {
        sortOrder: idx + 1,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Reordered Categories',
      target: `${parsed.data.orderedIds.length} categories`,
      ip: getSafeClientIp(req),
      detail: `Updated storefront display order for ${parsed.data.orderedIds.length} categories.`,
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to reorder categories.');
  }
});

apiRouter.delete('/admin/categories/:id', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  try {
    const ref = adminDb.collection('categories').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const name = String(snap.data()!.name);
    await ref.delete();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Deleted Category',
      target: name,
      oldValue: name,
      newValue: 'DELETED',
      ip: getSafeClientIp(req),
      detail: `Deleted category ${name}.`,
      severity: 'warning',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to delete category.');
  }
});

apiRouter.post('/admin/services/manual', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  const parsed = manualServiceCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid manual service details.', details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    if (d.max < d.min) {
      res.status(400).json({ error: 'Max quantity must be greater than or equal to Min quantity.' });
      return;
    }

    const existingSnap = await adminDb.collection('services').get();
    let maxDisplayId = 7000;
    let maxSortOrder = 0;
    for (const sDoc of existingSnap.docs) {
      maxDisplayId = Math.max(maxDisplayId, Number(sDoc.data().displayId) || 1000);
      maxSortOrder = Math.max(maxSortOrder, Number(sDoc.data().sortOrder) || 0);
    }

    const nextDisplayId = maxDisplayId + 1;
    const docId = `manual_${nextDisplayId}_${Date.now().toString(36)}`;

    await adminDb.collection('services').doc(docId).set({
      id: docId,
      displayId: nextDisplayId,
      providerId: 'manual',
      providerName: 'Manual Fulfillment',
      providerServiceId: 'MANUAL',
      isManual: true,
      category: d.category,
      serviceType: d.serviceType,
      name: d.name,
      description: d.description || 'Custom in-house fulfilled service.',
      providerRatePer1000: 0,
      previousProviderRate: 0,
      priceChanged: false,
      lossRisk: false,
      marginPercent: 100,
      ratePer1000: d.ratePer1000,
      min: d.min,
      max: d.max,
      avgTime: d.avgTime || '1–6 hours',
      refill: d.refill,
      dripFeed: d.dripFeed,
      cancel: d.cancel,
      enabled: d.enabled,
      sortOrder: maxSortOrder + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Created Custom Manual Service',
      target: `Service #${nextDisplayId}`,
      newValue: `${d.name} ($${d.ratePer1000}/1k)`,
      ip: getSafeClientIp(req),
      detail: `Created in-house manual service "${d.name}" under ${d.category}.`,
    });

    res.status(201).json({ ok: true, id: docId, displayId: nextDisplayId });
  } catch (err) {
    handleServerError(res, err, 'Failed to create manual service.');
  }
});

apiRouter.post('/admin/services/import', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  const parsed = importServicesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid service import payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const { providerId, items } = parsed.data;
    const provSnap = await adminDb.collection('providers').doc(providerId).get();
    if (!provSnap.exists) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const provName = String(provSnap.data()!.name);

    const existingServicesSnap = await adminDb.collection('services').get();
    let maxDisplayId = 1000;
    let maxSortOrder = 0;
    for (const d of existingServicesSnap.docs) {
      maxDisplayId = Math.max(maxDisplayId, Number(d.data().displayId) || 1000);
      maxSortOrder = Math.max(maxSortOrder, Number(d.data().sortOrder) || 0);
    }

    const batch = adminDb.batch();
    let importedCount = 0;

    for (const item of items) {
      const rawDocId = `${providerId}_${item.providerServiceId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      const rawSnap = await adminDb.collection('providerServices').doc(rawDocId).get().catch(() => null);
      const rawData = rawSnap?.exists ? rawSnap.data()! : null;

      const providerRate =
        item.providerRatePer1000 !== undefined
          ? Number(item.providerRatePer1000)
          : rawData
            ? Number(rawData.providerRatePer1000)
            : 0;
      const sellRate = computeResellerPrice(providerRate, item.marginPercent);
      const svcDocRef = adminDb.collection('services').doc(rawDocId);
      const alreadyExists = existingServicesSnap.docs.some((d) => d.id === rawDocId);

      if (!alreadyExists) {
        maxDisplayId += 1;
        maxSortOrder += 1;
      }

      const safeMin = Math.max(1, Math.floor(item.min ?? Number(rawData?.min || 1)));
      const safeMax = Math.max(safeMin, Math.floor(item.max ?? Number(rawData?.max || safeMin)));

      batch.set(
        svcDocRef,
        {
          id: rawDocId,
          displayId: alreadyExists
            ? Number(existingServicesSnap.docs.find((d) => d.id === rawDocId)!.data().displayId)
            : maxDisplayId,
          providerId,
          providerName: provName,
          providerServiceId: item.providerServiceId,
          isManual: false,
          category: item.category,
          serviceType: item.serviceType || rawData?.serviceType || 'Default',
          name: item.name,
          description: item.description || String(rawData?.description || ''),
          providerRatePer1000: providerRate,
          previousProviderRate: providerRate,
          priceChanged: false,
          marginPercent: item.marginPercent,
          ratePer1000: sellRate,
          min: safeMin,
          max: safeMax,
          avgTime: item.avgTime || '15 mins',
          refill: item.refill !== undefined ? Boolean(item.refill) : Boolean(rawData?.refill),
          dripFeed: item.dripFeed !== undefined ? Boolean(item.dripFeed) : Boolean(rawData?.dripFeed),
          cancel: item.cancel !== undefined ? Boolean(item.cancel) : Boolean(rawData?.cancel),
          enabled: item.enabled,
          sortOrder: alreadyExists
            ? Number(existingServicesSnap.docs.find((d) => d.id === rawDocId)!.data().sortOrder || maxSortOrder)
            : maxSortOrder,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      importedCount += 1;
    }

    await batch.commit();

    const updatedProvServices = await adminDb
      .collection('services')
      .where('providerId', '==', providerId)
      .get();
    await provSnap.ref.update({
      servicesCount: updatedProvServices.size,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Imported Provider Services',
      target: provName,
      ip: getSafeClientIp(req),
      detail: `Imported/updated ${importedCount} services into storefront catalog.`,
    });

    res.json({ ok: true, importedCount });
  } catch (err) {
    handleServerError(res, err, 'Failed to import services.');
  }
});

apiRouter.post('/admin/services/sync-prices', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  try {
    const summary = await syncAllProviderCatalogsAndPrices({
      actorUid: req.authUser!.uid,
      actorEmail: String(req.authUser!.email || ''),
    });
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleServerError(res, err, 'Failed to sync service prices.');
  }
});

apiRouter.patch('/admin/services/:docId', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  const parsed = serviceUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid service update.', details: parsed.error.flatten() });
    return;
  }
  try {
    const ref = adminDb.collection('services').doc(req.params.docId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Service not found.' });
      return;
    }
    const current = snap.data()!;
    const d = parsed.data;
    const updates: Record<string, unknown> = {
      ...d,
      updatedAt: FieldValue.serverTimestamp(),
    };

    const isManual = Boolean(current.isManual === true || current.providerId === 'manual');
    const provRate = Number(current.providerRatePer1000) || 0;
    let nextSellRate = Number(current.ratePer1000) || 0;

    if (!isManual && d.marginPercent !== undefined && d.ratePer1000 === undefined) {
      nextSellRate = computeResellerPrice(provRate, d.marginPercent);
      updates.ratePer1000 = nextSellRate;
      updates.priceChanged = false;
    } else if (d.ratePer1000 !== undefined) {
      nextSellRate = d.ratePer1000;
      updates.priceChanged = false;
    }

    updates.lossRisk = isManual ? false : isServiceLossRisk(nextSellRate, provRate);
    if (d.enabled === true) {
      updates.autoDisabledReason = '';
    }

    if (d.backupProviderId !== undefined) {
      if (!d.backupProviderId) {
        updates.backupProviderId = '';
        updates.backupProviderName = '';
        updates.backupProviderServiceId = '';
        updates.backupProviderRatePer1000 = 0;
      } else {
        const bpSnap = await adminDb.collection('providers').doc(d.backupProviderId).get();
        updates.backupProviderName = bpSnap.exists ? String(bpSnap.data()!.name) : '';
        if (d.backupProviderServiceId && d.backupProviderRatePer1000 === undefined) {
          const rawBackupId = `${d.backupProviderId}_${d.backupProviderServiceId}`
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 128);
          const rawBackupSnap = await adminDb.collection('providerServices').doc(rawBackupId).get();
          if (rawBackupSnap.exists) {
            updates.backupProviderRatePer1000 = Number(rawBackupSnap.data()!.providerRatePer1000 || 0);
          }
        }
      }
    }

    await ref.update(updates);
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Updated Service',
      target: `Service #${current.displayId}`,
      oldValue: `rate=$${Number(current.ratePer1000 || 0)}, enabled=${Boolean(current.enabled)}`,
      newValue: `rate=$${nextSellRate}, enabled=${Boolean(d.enabled ?? current.enabled)}`,
      ip: getSafeClientIp(req),
      detail: `Updated fields: ${Object.keys(d).join(', ')}`,
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to update service.');
  }
});

apiRouter.delete('/admin/services/:docId', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  try {
    const ref = adminDb.collection('services').doc(req.params.docId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Service not found.' });
      return;
    }
    const cur = snap.data()!;
    await ref.delete();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Deleted Service',
      target: `Service #${cur.displayId} (${cur.name})`,
      oldValue: String(cur.name),
      newValue: 'DELETED',
      ip: getSafeClientIp(req),
      detail: `Deleted service ${req.params.docId}.`,
      severity: 'warning',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to delete service.');
  }
});

apiRouter.post('/admin/services/bulk', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  const parsed = bulkServicesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk action payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const { serviceIds, action, category, marginPercent } = parsed.data;
    const batch = adminDb.batch();

    serviceIds.forEach((docId, idx) => {
      const ref = adminDb.collection('services').doc(docId);
      if (action === 'delete') {
        batch.delete(ref);
      } else if (action === 'enable') {
        batch.update(ref, { enabled: true, updatedAt: FieldValue.serverTimestamp() });
      } else if (action === 'disable') {
        batch.update(ref, { enabled: false, updatedAt: FieldValue.serverTimestamp() });
      } else if (action === 'category' && category) {
        batch.update(ref, { category, updatedAt: FieldValue.serverTimestamp() });
      } else if (action === 'reorder') {
        batch.update(ref, { sortOrder: idx + 1, updatedAt: FieldValue.serverTimestamp() });
      }
    });

    if (action === 'margin' && marginPercent !== undefined) {
      for (const docId of serviceIds) {
        const ref = adminDb.collection('services').doc(docId);
        const sSnap = await ref.get();
        if (sSnap.exists) {
          const provRate = Number(sSnap.data()!.providerRatePer1000) || 0;
          const isManual = Boolean(sSnap.data()!.isManual);
          batch.update(ref, {
            marginPercent,
            ...(isManual ? {} : { ratePer1000: computeResellerPrice(provRate, marginPercent) }),
            priceChanged: false,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    } else if (action === 'applySyncedPrices') {
      for (const docId of serviceIds) {
        const ref = adminDb.collection('services').doc(docId);
        const sSnap = await ref.get();
        if (sSnap.exists && !sSnap.data()!.isManual) {
          const provRate = Number(sSnap.data()!.providerRatePer1000) || 0;
          const m = Number(sSnap.data()!.marginPercent) || 0;
          batch.update(ref, {
            ratePer1000: computeResellerPrice(provRate, m),
            priceChanged: false,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }

    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: `Bulk Service Action (${action})`,
      target: `${serviceIds.length} services`,
      ip: getSafeClientIp(req),
      detail:
        action === 'margin'
          ? `Applied ${marginPercent}% margin to ${serviceIds.length} services.`
          : `Executed ${action} on ${serviceIds.length} services.`,
      severity: action === 'delete' ? 'warning' : 'info',
    });
    res.json({ ok: true, count: serviceIds.length });
  } catch (err) {
    handleServerError(res, err, 'Bulk service action failed.');
  }
});

apiRouter.post('/admin/services/seed', requirePermission('manageServices'), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await adminDb.collection('services').limit(1).get();
    if (!existing.empty) {
      res.json({ ok: true, seeded: 0, message: 'Catalog already populated.' });
      return;
    }
    const batch = adminDb.batch();
    INITIAL_SERVICES.forEach((s, idx) => {
      const id = `seed_${s.id}`;
      batch.set(adminDb.collection('services').doc(id), {
        id,
        displayId: s.id,
        providerId: 'seed_local',
        providerName: s.providerName,
        providerServiceId: String(s.id),
        isManual: false,
        category: s.category,
        serviceType: s.serviceType,
        name: s.name,
        description: s.description,
        providerRatePer1000: s.providerRatePer1000,
        previousProviderRate: s.providerRatePer1000,
        priceChanged: false,
        marginPercent: s.marginPercent,
        ratePer1000: s.ratePer1000,
        min: s.min,
        max: s.max,
        avgTime: s.avgTime,
        refill: s.refill,
        dripFeed: s.dripFeed,
        cancel: s.cancel,
        enabled: s.enabled,
        sortOrder: idx + 1,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Seeded Initial Services',
      target: 'Catalog',
      ip: getSafeClientIp(req),
      detail: `Populated ${INITIAL_SERVICES.length} starter services.`,
    });
    res.json({ ok: true, seeded: INITIAL_SERVICES.length });
  } catch (err) {
    handleServerError(res, err, 'Failed to seed services.');
  }
});

// ---------------------------------------------------------------------------
// Admin Order Controls (manageOrders permission)
// ---------------------------------------------------------------------------
apiRouter.post('/admin/orders/sync', requirePermission('manageOrders'), async (req: AuthenticatedRequest, res) => {
  try {
    const summary = await syncOrdersWithProviders();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Synced Orders',
      target: `${summary.checked} active orders`,
      ip: getSafeClientIp(req),
      detail: `Updated ${summary.updated} orders, processed ${summary.refunded} auto-refunds.`,
    });
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleServerError(res, err, 'Failed to sync orders.');
  }
});

apiRouter.patch('/admin/orders/:docId/status', requirePermission('manageOrders'), async (req: AuthenticatedRequest, res) => {
  const parsed = adminOrderStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order status payload.' });
    return;
  }
  try {
    const orderRef = adminDb.collection('orders').doc(req.params.docId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const o = snap.data()!;
    const oldStatus = String(o.status);
    const { status, remains } = parsed.data;

    if (status === 'Canceled' || status === 'Partial' || status === 'Failed') {
      await refundOrderInTx({
        orderDocId: orderRef.id,
        targetStatus: status,
        remains,
        reason: `Admin set status to ${status}`,
        actorEmail: String(req.authUser!.email || ''),
      });
    } else {
      await orderRef.update({
        status,
        remains: status === 'Completed' ? 0 : remains ?? o.remains,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Updated Order Status',
      target: `Order #${o.orderNumber}`,
      oldValue: oldStatus,
      newValue: status,
      ip: getSafeClientIp(req),
      detail: `Status changed from ${oldStatus} to ${status}.`,
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to update order status.');
  }
});

apiRouter.post('/admin/orders/:docId/resend', requirePermission('manageOrders'), async (req: AuthenticatedRequest, res) => {
  try {
    const orderRef = adminDb.collection('orders').doc(req.params.docId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const o = snap.data()!;

    if (Number(o.refundedAmount || 0) > 0) {
      await adjustUserBalanceInTx({
        userId: String(o.userId),
        delta: -Number(o.refundedAmount),
        type: 'Order',
        description: `Retry Order #${o.orderNumber}`,
        reason: 'Admin retried failed/queued order',
        actorEmail: String(req.authUser!.email || ''),
        method: 'Wallet',
        referenceId: String(o.orderNumber),
      });
    }

    await orderRef.update({
      status: 'Pending',
      providerDispatched: false,
      dispatchLock: false,
      refunded: false,
      refundedAmount: 0,
      errorMessage: '',
      needsReviewReason: '',
      updatedAt: FieldValue.serverTimestamp(),
    });

    const result = await dispatchOrderWithEngine(req.params.docId, {
      allowBackgroundRetries: false,
      maxAttempts: 2,
    });

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Retried Order Dispatch',
      target: `Order #${o.orderNumber}`,
      oldValue: String(o.status),
      newValue: result.status,
      ip: getSafeClientIp(req),
      detail: `Result status: ${result.status} (provider order: ${result.providerOrderId}).`,
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    handleServerError(res, err, 'Failed to retry order.');
  }
});

apiRouter.post('/admin/orders/:docId/switch-provider', requirePermission('manageOrders'), async (req: AuthenticatedRequest, res) => {
  const parsed = adminSwitchProviderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid provider switch payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = await adminSwitchProviderAndRetry({
      orderDocId: req.params.docId,
      targetProviderId: parsed.data.providerId,
      targetProviderServiceId: parsed.data.providerServiceId,
      adminEmail: String(req.authUser!.email || ''),
      adminUid: req.authUser!.uid,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServerError(res, err, 'Failed to switch provider.');
  }
});

apiRouter.get('/admin/provider-logs', requirePermission('manageProviders'), async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('providerApiLogs')
      .orderBy('createdAt', 'desc')
      .limit(150)
      .get();
    const logs = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        providerId: String(x.providerId || ''),
        providerName: String(x.providerName || ''),
        action: String(x.action || ''),
        status: x.status || 'success',
        latencyMs: Number(x.latencyMs || 0),
        orderNumber: x.orderNumber !== undefined ? Number(x.orderNumber) : undefined,
        error: x.error ? String(x.error) : '',
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : '',
      };
    });
    res.json({ logs });
  } catch (err) {
    handleServerError(res, err, 'Failed to load provider API logs.');
  }
});

apiRouter.post('/admin/orders/:docId/refund', requirePermission('manageOrders'), async (req: AuthenticatedRequest, res) => {
  try {
    const remains = typeof req.body?.remains === 'number' ? req.body.remains : undefined;
    const status = remains && remains > 0 ? 'Partial' : 'Canceled';
    const orderSnap = await adminDb.collection('orders').doc(req.params.docId).get();
    if (!orderSnap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const oldStatus = String(orderSnap.data()!.status);
    const resRefund = await refundOrderInTx({
      orderDocId: req.params.docId,
      targetStatus: status,
      remains,
      reason: String(req.body?.reason || 'Manual admin refund'),
      actorEmail: String(req.authUser!.email || ''),
    });
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Refunded Order',
      target: `Order #${orderSnap.data()!.orderNumber}`,
      oldValue: oldStatus,
      newValue: `${status} (refund $${resRefund.refunded.toFixed(2)})`,
      ip: getSafeClientIp(req),
      detail: `Refunded $${resRefund.refunded.toFixed(2)} (${status}).`,
      severity: 'warning',
    });
    res.json({ ok: true, ...resRefund });
  } catch (err) {
    handleServerError(res, err, 'Failed to refund order.');
  }
});

// ---------------------------------------------------------------------------
// Admin Users (manageUsers permission; Owner account permanently protected)
// ---------------------------------------------------------------------------
apiRouter.post('/admin/users/:uid/balance', requirePermission('manageUsers'), async (req: AuthenticatedRequest, res) => {
  const parsed = userBalanceAdjustSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid balance adjustment.', details: parsed.error.flatten() });
    return;
  }
  try {
    const { delta, reason } = parsed.data;
    const txRes = await adjustUserBalanceInTx({
      userId: req.params.uid,
      delta,
      type: 'Adjustment',
      description: `Admin wallet adjustment: ${reason}`,
      reason,
      actorEmail: String(req.authUser!.email || ''),
      method: 'Admin Adjustment',
    });
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Adjusted User Balance',
      target: req.params.uid,
      oldValue: `$${txRes.balanceBefore.toFixed(2)}`,
      newValue: `$${txRes.balanceAfter.toFixed(2)}`,
      ip: getSafeClientIp(req),
      detail: `${delta >= 0 ? '+' : ''}$${delta.toFixed(2)} (${reason})`,
      severity: delta < 0 ? 'warning' : 'info',
    });
    res.json({ ok: true, ...txRes });
  } catch (err) {
    handleServerError(res, err, 'Failed to adjust balance.');
  }
});

apiRouter.patch('/admin/users/:uid/standing', requirePermission('manageUsers'), async (req: AuthenticatedRequest, res) => {
  const parsed = userStandingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user status.' });
    return;
  }
  try {
    const ref = adminDb.collection('users').doc(req.params.uid);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = snap.data()!;
    if (target.role === 'owner' || isOwnerEmail(String(target.email || ''), getConfiguredOwnerEmail())) {
      res.status(403).json({ error: 'The Owner account is permanent and cannot be banned or suspended.' });
      return;
    }
    const oldStatus = String(target.status || 'Active');
    await ref.update({
      status: parsed.data.status,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: parsed.data.status === 'Suspended' ? 'Banned User' : 'Unbanned / Reset User Ban',
      target: String(target.email || req.params.uid),
      oldValue: oldStatus,
      newValue: parsed.data.status,
      ip: getSafeClientIp(req),
      detail: `Standing updated from ${oldStatus} to ${parsed.data.status}.`,
      severity: parsed.data.status === 'Suspended' ? 'critical' : 'info',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to update user standing.');
  }
});

apiRouter.patch('/admin/users/:uid/custom-rates', requirePermission('manageUsers'), async (req: AuthenticatedRequest, res) => {
  const parsed = userCustomRatesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid custom rates map.' });
    return;
  }
  try {
    const ref = adminDb.collection('users').doc(req.params.uid);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = snap.data()!;
    await ref.update({
      customRates: parsed.data.customRates,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Updated Custom User Rates',
      target: String(target.email || req.params.uid),
      oldValue: `${Object.keys((target.customRates as Record<string, number>) || {}).length} rates`,
      newValue: `${Object.keys(parsed.data.customRates).length} rates`,
      ip: getSafeClientIp(req),
      detail: `Configured ${Object.keys(parsed.data.customRates).length} custom service rates.`,
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to save custom rates.');
  }
});

// ---------------------------------------------------------------------------
// Admin Payments (managePayments permission)
// ---------------------------------------------------------------------------
apiRouter.post('/admin/payments/:proofId/review', requirePermission('managePayments'), async (req: AuthenticatedRequest, res) => {
  const parsed = paymentReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid review decision.' });
    return;
  }
  try {
    const result = await approveOrRejectPaymentProof({
      proofId: req.params.proofId,
      decision: parsed.data.decision,
      adminEmail: String(req.authUser!.email || ''),
      adminUid: req.authUser!.uid,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServerError(res, err, 'Failed to review payment proof.');
  }
});

// ---------------------------------------------------------------------------
// Settings, CMS & Undo Revisions, Legal Pages, Email Templates (manageSettings)
// ---------------------------------------------------------------------------
apiRouter.put('/admin/settings', requirePermission('manageSettings'), async (req: AuthenticatedRequest, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const data = parsed.data;
    // Only Owner can change adminSessionDuration
    if (data.adminSessionDuration !== undefined && req.adminRole !== 'owner') {
      res.status(403).json({ error: 'Only the Owner can change admin session expiry duration.' });
      return;
    }

    const ref = adminDb.collection('settings').doc('site');
    const prevSnap = await ref.get();
    const prev = prevSnap.data() || {};

    await ref.set(
      {
        ...data,
        updatedBy: String(req.authUser!.email || ''),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser!.email || ''),
      action: 'Updated Site Settings',
      target: 'settings/site',
      oldValue: `theme=${prev.defaultTheme || ''}, maintenance=${Boolean(prev.maintenanceMode)}`,
      newValue: `theme=${data.defaultTheme || prev.defaultTheme || ''}, maintenance=${Boolean(data.maintenanceMode ?? prev.maintenanceMode)}`,
      ip: getSafeClientIp(req),
      detail: `Updated ${Object.keys(data).join(', ')}.`,
      severity: data.maintenanceMode === true ? 'warning' : 'info',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to save settings.');
  }
});

apiRouter.put('/admin/cms', requirePermission('manageSettings'), async (req: AuthenticatedRequest, res) => {
  const parsed = cmsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid CMS payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const cmsRef = adminDb.collection('settings').doc('cms');
    const prevSnap = await cmsRef.get();
    const actorEmail = String(req.authUser!.email || '');

    // Save undo snapshot of the previous version before overwriting
    if (prevSnap.exists) {
      const revRef = adminDb.collection('cmsRevisions').doc();
      const prevData = prevSnap.data()!;
      await revRef.set({
        id: revRef.id,
        summary: parsed.data.summary || `Before update by ${actorEmail}`,
        actorEmail,
        snapshot: prevData,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    await cmsRef.set(
      {
        ...parsed.data.cms,
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // Keep site announcement synced cleanly
    await adminDb.collection('settings').doc('site').set(
      {
        announcement: parsed.data.cms.announcementEnabled ? parsed.data.cms.announcementText : '',
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: 'Updated Landing CMS',
      target: 'settings/cms',
      oldValue: String(prevSnap.data()?.heroHeadline || ''),
      newValue: parsed.data.cms.heroHeadline,
      ip: getSafeClientIp(req),
      detail: parsed.data.summary || 'Published landing page CMS changes (revision snapshot saved).',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to save landing CMS.');
  }
});

apiRouter.post('/admin/cms/revert/:revId', requirePermission('manageSettings'), async (req: AuthenticatedRequest, res) => {
  try {
    const revRef = adminDb.collection('cmsRevisions').doc(req.params.revId);
    const revSnap = await revRef.get();
    if (!revSnap.exists) {
      res.status(404).json({ error: 'Revision snapshot not found.' });
      return;
    }
    const revData = revSnap.data()!;
    const snapshot = revData.snapshot as Record<string, unknown>;
    const actorEmail = String(req.authUser!.email || '');
    const cmsRef = adminDb.collection('settings').doc('cms');
    const currentSnap = await cmsRef.get();

    // Save current state as a revision too so revert itself can be undone
    if (currentSnap.exists) {
      const undoRef = adminDb.collection('cmsRevisions').doc();
      await undoRef.set({
        id: undoRef.id,
        summary: `Auto-backup before reverting to "${revData.summary}"`,
        actorEmail,
        snapshot: currentSnap.data(),
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    await cmsRef.set({
      ...snapshot,
      updatedBy: actorEmail,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: 'Reverted Landing CMS',
      target: req.params.revId,
      ip: getSafeClientIp(req),
      detail: `Restored CMS snapshot: ${revData.summary || req.params.revId}`,
      severity: 'warning',
    });
    res.json({ ok: true, snapshot });
  } catch (err) {
    handleServerError(res, err, 'Failed to revert CMS version.');
  }
});

apiRouter.put('/admin/legal', requirePermission('manageSettings'), async (req: AuthenticatedRequest, res) => {
  const parsed = legalPagesUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid legal pages payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const actorEmail = String(req.authUser!.email || '');
    await adminDb.collection('settings').doc('legal').set(
      {
        ...parsed.data,
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: 'Updated Legal Pages',
      target: 'settings/legal',
      ip: getSafeClientIp(req),
      detail: 'Updated Terms of Service, Privacy Policy, and Refund Policy.',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to save legal pages.');
  }
});

apiRouter.put('/admin/emails', requirePermission('manageSettings'), async (req: AuthenticatedRequest, res) => {
  const parsed = emailTemplatesUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email templates payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const actorEmail = String(req.authUser!.email || '');
    await adminDb.collection('settings').doc('emails').set(
      {
        ...parsed.data,
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: 'Updated Email Templates',
      target: 'settings/emails',
      ip: getSafeClientIp(req),
      detail: 'Updated automated email templates.',
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to save email templates.');
  }
});

// ---------------------------------------------------------------------------
// Audit Logs (Owner: all logs; Admin: own logs) & Security Alerts (Owner only)
// ---------------------------------------------------------------------------
apiRouter.get('/admin/audit-logs', requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const q =
      req.adminRole === 'owner'
        ? adminDb.collection('auditLogs').orderBy('createdAt', 'desc').limit(150)
        : adminDb
            .collection('auditLogs')
            .where('actorUid', '==', req.authUser!.uid)
            .orderBy('createdAt', 'desc')
            .limit(100);
    const snap = await q.get();
    const logs = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        actorUid: String(x.actorUid || ''),
        actorRole: x.actorRole || 'admin',
        actor: String(x.actorEmail || 'system'),
        action: String(x.action || ''),
        target: String(x.target || ''),
        oldValue: String(x.oldValue || ''),
        newValue: String(x.newValue || ''),
        ip: String(x.ip || ''),
        detail: String(x.detail || ''),
        severity: x.severity || 'info',
        timestamp: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : '',
      };
    });
    res.json({ logs });
  } catch (err) {
    handleServerError(res, err, 'Failed to load audit logs.');
  }
});

apiRouter.get('/admin/security-alerts', requireOwner, async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('securityAlerts')
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    const alerts = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        type: x.type || 'unknown_admin_login',
        emailAttempted: String(x.emailAttempted || ''),
        ip: String(x.ip || ''),
        userAgent: String(x.userAgent || ''),
        count: Number(x.count || 1),
        lockedUntilMs: Number(x.lockedUntilMs || 0),
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : '',
      };
    });
    res.json({ alerts });
  } catch (err) {
    handleServerError(res, err, 'Failed to load security alerts.');
  }
});

apiRouter.post('/admin/security-alerts/clear', requireOwner, async (req: AuthenticatedRequest, res) => {
  try {
    const snap = await adminDb.collection('securityAlerts').limit(100).get();
    const batch = adminDb.batch();
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser!.uid,
      actorRole: 'owner',
      actorEmail: String(req.authUser!.email || ''),
      action: 'Cleared Security Alerts',
      target: 'securityAlerts',
      ip: getSafeClientIp(req),
      detail: `Dismissed ${snap.size} login security alert(s).`,
    });
    res.json({ ok: true, cleared: snap.size });
  } catch (err) {
    handleServerError(res, err, 'Failed to clear security alerts.');
  }
});

