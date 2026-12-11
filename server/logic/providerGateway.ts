import { FieldValue, adminDb } from '../firebaseAdmin.ts';
import { decryptSecret } from '../crypto.ts';
import {
  createProviderAdapter,
  UpstreamTimeoutError,
  type ProviderAdapter,
} from '../adapters/providerAdapter.ts';
import { isBalanceCacheValid, redactApiKeyFromText } from '../../src/utils/autoPurchase.ts';

interface CachedBalanceEntry {
  balance: number;
  currency: string;
  latencyMs: number;
  fetchedAtMs: number;
}

const balanceCache = new Map<string, CachedBalanceEntry>();
const providerRateChains = new Map<string, Promise<unknown>>();
const providerWindowTimestamps = new Map<string, number[]>();

const MAX_CALLS_PER_10S = 20;
const MIN_SPACING_MS = 200;

async function scheduleProviderSlot(providerId: string): Promise<void> {
  const prev = providerRateChains.get(providerId) || Promise.resolve();
  const next = prev.then(async () => {
    const now = Date.now();
    const recent = (providerWindowTimestamps.get(providerId) || []).filter((t) => now - t < 10_000);
    if (recent.length >= MAX_CALLS_PER_10S) {
      const waitMs = Math.max(200, 10_050 - (now - recent[0]));
      await new Promise((r) => setTimeout(r, waitMs));
    } else if (recent.length > 0) {
      const last = recent[recent.length - 1];
      const elapsed = now - last;
      if (elapsed < MIN_SPACING_MS) {
        await new Promise((r) => setTimeout(r, MIN_SPACING_MS - elapsed));
      }
    }
    const stamped = (providerWindowTimestamps.get(providerId) || []).filter((t) => Date.now() - t < 10_000);
    stamped.push(Date.now());
    providerWindowTimestamps.set(providerId, stamped);
  });
  providerRateChains.set(
    providerId,
    next.catch(() => {})
  );
  await next;
}

export async function logProviderApiCall(params: {
  providerId: string;
  providerName: string;
  action: string;
  status: 'success' | 'error' | 'timeout' | 'rate_limited';
  latencyMs: number;
  orderNumber?: number;
  error?: string;
  secretKeys?: string[];
}): Promise<void> {
  try {
    const docRef = adminDb.collection('providerApiLogs').doc();
    const payload: Record<string, unknown> = {
      id: docRef.id,
      providerId: params.providerId.slice(0, 128),
      providerName: params.providerName.slice(0, 120),
      action: params.action.slice(0, 64),
      status: params.status,
      latencyMs: Math.max(0, Math.round(params.latencyMs)),
      createdAt: FieldValue.serverTimestamp(),
    };
    if (params.orderNumber !== undefined) {
      payload.orderNumber = params.orderNumber;
    }
    if (params.error) {
      payload.error = redactApiKeyFromText(params.error, params.secretKeys);
    }
    await docRef.set(payload);
  } catch {
    // Logging must never crash primary order flow
  }
}

export async function executeProviderCall<T>(params: {
  providerId: string;
  providerName: string;
  apiUrl: string;
  apiKeyEncrypted: string;
  action: string;
  orderNumber?: number;
  run: (adapter: ProviderAdapter, rawKey: string) => Promise<T>;
}): Promise<T> {
  const rawKey = decryptSecret(params.apiKeyEncrypted);
  const adapter = createProviderAdapter('smm_v2', params.apiUrl, rawKey);

  await scheduleProviderSlot(params.providerId);
  const started = Date.now();
  try {
    const result = await params.run(adapter, rawKey);
    await logProviderApiCall({
      providerId: params.providerId,
      providerName: params.providerName,
      action: params.action,
      status: 'success',
      latencyMs: Date.now() - started,
      orderNumber: params.orderNumber,
      secretKeys: [rawKey],
    });
    return result;
  } catch (err) {
    const isTimeout = err instanceof UpstreamTimeoutError;
    const rawMsg = err instanceof Error ? err.message : 'Upstream provider call failed';
    await logProviderApiCall({
      providerId: params.providerId,
      providerName: params.providerName,
      action: params.action,
      status: isTimeout ? 'timeout' : 'error',
      latencyMs: Date.now() - started,
      orderNumber: params.orderNumber,
      error: rawMsg,
      secretKeys: [rawKey],
    });
    throw err;
  }
}

export async function getProviderBalanceCached(
  providerId: string,
  options?: { forceRefresh?: boolean; cacheSeconds?: number }
): Promise<{
  balance: number;
  currency: string;
  latencyMs: number;
  lowBalanceThreshold: number;
  lowBalanceAlert: boolean;
  fromCache: boolean;
}> {
  const provRef = adminDb.collection('providers').doc(providerId);
  const provSnap = await provRef.get();
  if (!provSnap.exists) {
    throw new Error('Upstream provider was not found.');
  }
  const prov = provSnap.data()!;
  if (prov.enabled === false) {
    throw new Error(`Provider "${prov.name}" is currently disabled.`);
  }
  if (!prov.apiKeyEncrypted) {
    throw new Error(`Provider "${prov.name}" has no encrypted API key configured.`);
  }

  const threshold = Number(prov.lowBalanceThreshold ?? 10);
  const ttlSeconds = options?.cacheSeconds ?? 45;
  const cached = balanceCache.get(providerId);

  if (!options?.forceRefresh && cached && isBalanceCacheValid(cached.fetchedAtMs, ttlSeconds)) {
    return {
      balance: cached.balance,
      currency: cached.currency,
      latencyMs: cached.latencyMs,
      lowBalanceThreshold: threshold,
      lowBalanceAlert: cached.balance < threshold,
      fromCache: true,
    };
  }

  const bal = await executeProviderCall({
    providerId,
    providerName: String(prov.name),
    apiUrl: String(prov.apiUrl),
    apiKeyEncrypted: String(prov.apiKeyEncrypted),
    action: 'balance',
    run: (adapter) => adapter.getBalance(),
  });

  const lowBalanceAlert = bal.balance < threshold;
  balanceCache.set(providerId, {
    balance: bal.balance,
    currency: bal.currency,
    latencyMs: bal.latencyMs,
    fetchedAtMs: Date.now(),
  });

  await provRef.update({
    balance: bal.balance,
    currency: bal.currency,
    latencyMs: bal.latencyMs,
    lowBalanceAlert,
    status: bal.latencyMs > 1500 ? 'Degraded' : 'Connected',
    lastSyncedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    balance: bal.balance,
    currency: bal.currency,
    latencyMs: bal.latencyMs,
    lowBalanceThreshold: threshold,
    lowBalanceAlert,
    fromCache: false,
  };
}

export function invalidateProviderBalanceCache(providerId?: string): void {
  if (providerId) {
    balanceCache.delete(providerId);
  } else {
    balanceCache.clear();
  }
}
