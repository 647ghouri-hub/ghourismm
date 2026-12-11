import type { OrderStatus, ProviderConfig, ServiceType, SmmOrder } from '../types/smm.ts';
import { calculateOrderCharge, resolveEffectiveRate, roundCurrency } from './smm.ts';

export type UpstreamErrorKind = 'permanent' | 'ambiguous_timeout' | 'retryable';

export interface ClassifiedUpstreamError {
  kind: UpstreamErrorKind;
  shouldRetry: boolean;
  shouldAutoRefund: boolean;
  needsReview: boolean;
  userMessage: string;
}

const PERMANENT_ERROR_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /invalid[\s_-]*link|bad[\s_-]*link|link.*(invalid|not valid|incorrect|private|unreachable)/i,
    message: 'Provider rejected target link (invalid or unreachable link). Order refunded automatically.',
  },
  {
    pattern: /\b(min|max)\b.*(error|limit|quantity|amount|exceed|below|above)|quantity.*(less|greater|min|max|invalid)/i,
    message: 'Provider rejected order quantity (outside upstream min/max bounds). Order refunded automatically.',
  },
  {
    pattern: /service.*(disabled|unavailable|inactive|not found|removed|closed)|incorrect service/i,
    message: 'Upstream provider service is disabled or unavailable. Order refunded automatically.',
  },
  {
    pattern: /duplicate order|active order already exists|already.*pending.*link/i,
    message: 'Provider reported a duplicate active order for this link. Order refunded automatically.',
  },
];

const TIMEOUT_PATTERNS = /timed?\s*out|timeout|aborted|abortError|etimedout|econnreset|socket hang up|esockettimedout|gateway time-?out|504/i;

export function classifyProviderError(rawError: string, isTimeoutHint = false): ClassifiedUpstreamError {
  const msg = String(rawError || 'Unknown provider error').trim();

  if (isTimeoutHint || TIMEOUT_PATTERNS.test(msg)) {
    return {
      kind: 'ambiguous_timeout',
      shouldRetry: false,
      shouldAutoRefund: false,
      needsReview: true,
      userMessage:
        'Upstream provider timed out before confirming order receipt. Marked Needs Review to prevent double spending.',
    };
  }

  for (const entry of PERMANENT_ERROR_PATTERNS) {
    if (entry.pattern.test(msg)) {
      return {
        kind: 'permanent',
        shouldRetry: false,
        shouldAutoRefund: true,
        needsReview: false,
        userMessage: entry.message,
      };
    }
  }

  return {
    kind: 'retryable',
    shouldRetry: true,
    shouldAutoRefund: false,
    needsReview: false,
    userMessage: msg,
  };
}

export function mapUpstreamOrderStatus(rawStatus: unknown): OrderStatus {
  const s = String(rawStatus ?? '').trim().toLowerCase();
  if (s === 'completed' || s === 'complete') return 'Completed';
  if (s === 'in progress' || s === 'inprogress' || s === 'in_progress') return 'In Progress';
  if (s === 'processing') return 'Processing';
  if (s === 'partial') return 'Partial';
  if (s === 'canceled' || s === 'cancelled' || s === 'refunded') return 'Canceled';
  if (s === 'fail' || s === 'failed' || s === 'error') return 'Failed';
  return 'Pending';
}

export function calculateOrderFinancials(params: {
  sellRatePer1000: number;
  providerRatePer1000: number;
  quantity: number;
  serviceType: ServiceType;
  runs?: number;
  serviceDisplayId: number | string;
  customRates?: Record<string, number>;
}): {
  sellPrice: number;
  providerCost: number;
  profit: number;
  lossRisk: boolean;
} {
  const effectiveSellRate = resolveEffectiveRate(
    params.sellRatePer1000,
    params.serviceDisplayId,
    params.customRates
  );
  const runs = params.serviceType === 'Drip-feed' ? Math.max(1, Math.floor(params.runs || 1)) : 1;
  const sellPrice = calculateOrderCharge(effectiveSellRate, params.quantity, params.serviceType, runs);
  const providerCost = calculateOrderCharge(params.providerRatePer1000, params.quantity, params.serviceType, runs);
  const profit = roundCurrency(sellPrice - providerCost, 4);
  const lossRisk = effectiveSellRate < params.providerRatePer1000;
  return { sellPrice, providerCost, profit, lossRisk };
}

export function isServiceLossRisk(sellRatePer1000: number, providerRatePer1000: number): boolean {
  if (!Number.isFinite(sellRatePer1000) || !Number.isFinite(providerRatePer1000)) return false;
  return sellRatePer1000 + 0.0001 < providerRatePer1000;
}

export function isBalanceCacheValid(
  cachedAtMs: number | undefined,
  ttlSeconds: number,
  nowMs = Date.now()
): boolean {
  if (!cachedAtMs || !Number.isFinite(cachedAtMs)) return false;
  const clampedTtl = Math.min(60, Math.max(30, Number(ttlSeconds) || 45));
  return nowMs - cachedAtMs < clampedTtl * 1000;
}

export function redactApiKeyFromText(text: string, secretKeys: string[] = []): string {
  let out = String(text || '');
  for (const secret of secretKeys) {
    if (secret && secret.trim().length >= 4) {
      out = out.split(secret.trim()).join('[REDACTED_KEY]');
    }
  }
  out = out.replace(/(key=)[^&\s]+/gi, '$1[REDACTED_KEY]');
  out = out.replace(/("key"\s*:\s*")[^"]+(")/gi, '$1[REDACTED_KEY]$2');
  return out.slice(0, 800);
}

export interface PeriodFinancials {
  ordersCount: number;
  revenue: number;
  cost: number;
  profit: number;
}

export interface ProviderProfitRow {
  providerId: string;
  providerName: string;
  ordersCount: number;
  revenue: number;
  cost: number;
  profit: number;
}

export interface TopServiceProfitRow {
  serviceId: number;
  serviceName: string;
  ordersCount: number;
  revenue: number;
  cost: number;
  profit: number;
}

export interface ProfitDashboardReport {
  today: PeriodFinancials;
  week: PeriodFinancials;
  month: PeriodFinancials;
  allTime: PeriodFinancials;
  byProvider: ProviderProfitRow[];
  topServices: TopServiceProfitRow[];
}

export interface DailyAnalyticsPoint {
  dateKey: string;
  label: string;
  ordersCount: number;
  revenue: number;
  cost: number;
  profit: number;
}

function emptyPeriod(): PeriodFinancials {
  return { ordersCount: 0, revenue: 0, cost: 0, profit: 0 };
}

function addOrderToPeriod(period: PeriodFinancials, rev: number, cost: number, profit: number) {
  period.ordersCount += 1;
  period.revenue = roundCurrency(period.revenue + rev, 4);
  period.cost = roundCurrency(period.cost + cost, 4);
  period.profit = roundCurrency(period.profit + profit, 4);
}

function extractOrderTimestampMs(o: SmmOrder): number {
  if (typeof o.createdAtMs === 'number' && Number.isFinite(o.createdAtMs)) {
    return o.createdAtMs;
  }
  const raw = String(o.createdAt || '').trim();
  if (!raw) return Number.NaN;
  return Date.parse(raw.replace(' ', 'T') + (raw.includes('T') ? '' : 'Z'));
}

function computeOrderFinancialSnapshot(o: SmmOrder): {
  netRevenue: number;
  effectiveCost: number;
  effectiveProfit: number;
} {
  const netRevenue = Math.max(0, roundCurrency((o.sellPrice ?? o.charge ?? 0) - (o.refundedAmount ?? 0), 4));
  const isCanceledOrFailed = o.status === 'Canceled' || o.status === 'Failed';
  let effectiveCost = isCanceledOrFailed ? 0 : Number(o.providerActualCharge ?? o.providerCost ?? 0);
  if (o.status === 'Partial' && o.quantity > 0 && o.providerActualCharge === undefined) {
    const deliveredRatio = Math.max(0, Math.min(1, (o.quantity - (o.remains || 0)) / o.quantity));
    effectiveCost = roundCurrency(effectiveCost * deliveredRatio, 4);
  }
  const effectiveProfit = roundCurrency(netRevenue - effectiveCost, 4);
  return { netRevenue, effectiveCost, effectiveProfit };
}

function formatUtcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatUtcShortLabel(ms: number): string {
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function computeDailyAnalyticsSeries(
  orders: SmmOrder[],
  days = 14,
  nowMs = Date.now()
): DailyAnalyticsPoint[] {
  const safeDays = Math.max(1, Math.min(90, Math.floor(Number(days) || 14)));
  const startOfToday = new Date(nowMs);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const todayUtcMs = startOfToday.getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  const buckets: DailyAnalyticsPoint[] = [];
  const bucketByKey = new Map<string, DailyAnalyticsPoint>();

  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const currentDayMs = todayUtcMs - i * dayMs;
    const dateKey = formatUtcDateKey(currentDayMs);
    const point: DailyAnalyticsPoint = {
      dateKey,
      label: formatUtcShortLabel(currentDayMs),
      ordersCount: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
    };
    buckets.push(point);
    bucketByKey.set(dateKey, point);
  }

  for (const o of orders) {
    const tsMs = extractOrderTimestampMs(o);
    if (!Number.isFinite(tsMs)) continue;
    const key = formatUtcDateKey(tsMs);
    const bucket = bucketByKey.get(key);
    if (!bucket) continue;
    const { netRevenue, effectiveCost, effectiveProfit } = computeOrderFinancialSnapshot(o);
    bucket.ordersCount += 1;
    bucket.revenue = roundCurrency(bucket.revenue + netRevenue, 4);
    bucket.cost = roundCurrency(bucket.cost + effectiveCost, 4);
    bucket.profit = roundCurrency(bucket.profit + effectiveProfit, 4);
  }

  return buckets;
}

export function computeProfitReport(
  orders: SmmOrder[],
  providers: ProviderConfig[],
  nowMs = Date.now()
): ProfitDashboardReport {
  const today = emptyPeriod();
  const week = emptyPeriod();
  const month = emptyPeriod();
  const allTime = emptyPeriod();

  const startOfToday = new Date(nowMs);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const todayStartMs = startOfToday.getTime();
  const weekStartMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const monthStartMs = nowMs - 30 * 24 * 60 * 60 * 1000;

  const provNameLookup = new Map(providers.map((p) => [p.id, p.name]));
  const providerMap = new Map<string, ProviderProfitRow>();
  const serviceMap = new Map<string, TopServiceProfitRow>();

  for (const o of orders) {
    const { netRevenue, effectiveCost, effectiveProfit } = computeOrderFinancialSnapshot(o);

    addOrderToPeriod(allTime, netRevenue, effectiveCost, effectiveProfit);

    const tsMs = extractOrderTimestampMs(o);

    if (Number.isFinite(tsMs)) {
      if (tsMs >= todayStartMs) addOrderToPeriod(today, netRevenue, effectiveCost, effectiveProfit);
      if (tsMs >= weekStartMs) addOrderToPeriod(week, netRevenue, effectiveCost, effectiveProfit);
      if (tsMs >= monthStartMs) addOrderToPeriod(month, netRevenue, effectiveCost, effectiveProfit);
    }

    const pId = o.activeProviderId || o.providerId || 'unassigned';
    const pName = o.activeProviderName || o.providerName || provNameLookup.get(pId) || (pId === 'unassigned' ? 'Unassigned' : pId);
    const pRow = providerMap.get(pId) || {
      providerId: pId,
      providerName: pName,
      ordersCount: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
    };
    pRow.ordersCount += 1;
    pRow.revenue = roundCurrency(pRow.revenue + netRevenue, 4);
    pRow.cost = roundCurrency(pRow.cost + effectiveCost, 4);
    pRow.profit = roundCurrency(pRow.profit + effectiveProfit, 4);
    providerMap.set(pId, pRow);

    const sKey = String(o.serviceId || o.serviceName);
    const sRow = serviceMap.get(sKey) || {
      serviceId: o.serviceId,
      serviceName: o.serviceName || `Service #${o.serviceId}`,
      ordersCount: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
    };
    sRow.ordersCount += 1;
    sRow.revenue = roundCurrency(sRow.revenue + netRevenue, 4);
    sRow.cost = roundCurrency(sRow.cost + effectiveCost, 4);
    sRow.profit = roundCurrency(sRow.profit + effectiveProfit, 4);
    serviceMap.set(sKey, sRow);
  }

  return {
    today,
    week,
    month,
    allTime,
    byProvider: Array.from(providerMap.values()).sort((a, b) => b.profit - a.profit),
    topServices: Array.from(serviceMap.values()).sort((a, b) => b.profit - a.profit).slice(0, 6),
  };
}
