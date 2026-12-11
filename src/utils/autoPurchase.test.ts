import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderFinancials,
  classifyProviderError,
  computeDailyAnalyticsSeries,
  computeProfitReport,
  isBalanceCacheValid,
  isServiceLossRisk,
  mapUpstreamOrderStatus,
  redactApiKeyFromText,
} from './autoPurchase';
import type { ProviderConfig, SmmOrder } from '../types/smm';

test('classifyProviderError distinguishes permanent, ambiguous timeout, and retryable errors', () => {
  const invalidLink = classifyProviderError('Error: Invalid link provided');
  assert.equal(invalidLink.kind, 'permanent');
  assert.equal(invalidLink.shouldRetry, false);
  assert.equal(invalidLink.shouldAutoRefund, true);

  const minMax = classifyProviderError('Quantity exceeds max limit');
  assert.equal(minMax.kind, 'permanent');
  assert.equal(minMax.shouldRetry, false);
  assert.equal(minMax.shouldAutoRefund, true);

  const disabledSvc = classifyProviderError('Service disabled on upstream panel');
  assert.equal(disabledSvc.kind, 'permanent');
  assert.equal(disabledSvc.shouldRetry, false);
  assert.equal(disabledSvc.shouldAutoRefund, true);

  const timeoutErr = classifyProviderError('Upstream provider API timed out after 15s.', true);
  assert.equal(timeoutErr.kind, 'ambiguous_timeout');
  assert.equal(timeoutErr.needsReview, true);
  assert.equal(timeoutErr.shouldRetry, false);
  assert.equal(timeoutErr.shouldAutoRefund, false);

  const transientErr = classifyProviderError('HTTP 503 Service Temporarily Busy');
  assert.equal(transientErr.kind, 'retryable');
  assert.equal(transientErr.shouldRetry, true);
  assert.equal(transientErr.needsReview, false);
});

test('calculateOrderFinancials computes sellPrice, providerCost, profit, and lossRisk', () => {
  const normal = calculateOrderFinancials({
    sellRatePer1000: 2.5,
    providerRatePer1000: 1.5,
    quantity: 2000,
    serviceType: 'Default',
    serviceDisplayId: 101,
  });
  assert.equal(normal.sellPrice, 5);
  assert.equal(normal.providerCost, 3);
  assert.equal(normal.profit, 2);
  assert.equal(normal.lossRisk, false);

  const drip = calculateOrderFinancials({
    sellRatePer1000: 2.0,
    providerRatePer1000: 1.0,
    quantity: 500,
    serviceType: 'Drip-feed',
    runs: 4,
    serviceDisplayId: 102,
  });
  assert.equal(drip.sellPrice, 4);
  assert.equal(drip.providerCost, 2);
  assert.equal(drip.profit, 2);

  const underwater = calculateOrderFinancials({
    sellRatePer1000: 1.2,
    providerRatePer1000: 1.8,
    quantity: 1000,
    serviceType: 'Default',
    serviceDisplayId: 103,
  });
  assert.equal(underwater.lossRisk, true);
  assert.equal(underwater.profit, -0.6);
  assert.equal(isServiceLossRisk(1.2, 1.8), true);
  assert.equal(isServiceLossRisk(2.0, 1.8), false);
});

test('isBalanceCacheValid enforces 30-60s TTL bounds and redactApiKeyFromText strips secrets', () => {
  const now = 1_700_000_000_000;
  assert.equal(isBalanceCacheValid(now - 20_000, 45, now), true);
  assert.equal(isBalanceCacheValid(now - 46_000, 45, now), false);
  // Clamps overly small TTL to 30s and overly large TTL to 60s
  assert.equal(isBalanceCacheValid(now - 25_000, 5, now), true);
  assert.equal(isBalanceCacheValid(now - 65_000, 300, now), false);

  const sanitized = redactApiKeyFromText(
    'POST key=supersecret12345 failed with token sk_live_abc',
    ['sk_live_abc']
  );
  assert.equal(sanitized.includes('supersecret12345'), false);
  assert.equal(sanitized.includes('sk_live_abc'), false);
  assert.equal(sanitized.includes('[REDACTED_KEY]'), true);
});

test('mapUpstreamOrderStatus normalizes provider statuses accurately', () => {
  assert.equal(mapUpstreamOrderStatus('Completed'), 'Completed');
  assert.equal(mapUpstreamOrderStatus('in progress'), 'In Progress');
  assert.equal(mapUpstreamOrderStatus('Processing'), 'Processing');
  assert.equal(mapUpstreamOrderStatus('Partial'), 'Partial');
  assert.equal(mapUpstreamOrderStatus('Cancelled'), 'Canceled');
  assert.equal(mapUpstreamOrderStatus('Pending'), 'Pending');
});

test('computeProfitReport aggregates today/week/month, per-provider, and top services', () => {
  const now = Date.UTC(2026, 10, 18, 12, 0, 0);
  const providers: ProviderConfig[] = [
    {
      id: 'p1',
      name: 'AlphaSMM',
      apiUrl: 'https://alpha.example/v2',
      apiKeyMasked: 'alph****1234',
      adapterType: 'smm_v2',
      enabled: true,
      balance: 100,
      currency: 'USD',
      lowBalanceThreshold: 10,
      lowBalanceAlert: false,
      servicesCount: 5,
      status: 'Connected',
      lastSynced: '2026-11-18',
      latencyMs: 120,
    },
  ];
  const orders: SmmOrder[] = [
    {
      id: 1,
      userId: 'u1',
      userEmail: 'a@test.com',
      serviceId: 101,
      serviceName: 'IG Followers',
      serviceType: 'Default',
      category: 'Instagram',
      activeProviderId: 'p1',
      activeProviderName: 'AlphaSMM',
      sellPrice: 10,
      providerCost: 6,
      profit: 4,
      link: 'https://instagram.com/a',
      quantity: 1000,
      charge: 10,
      refundedAmount: 0,
      startCount: 0,
      remains: 0,
      status: 'Completed',
      createdAt: '2026-11-18 10:00',
      createdAtMs: now - 2 * 3600 * 1000,
      providerOrderId: '9001',
    },
    {
      id: 2,
      userId: 'u1',
      userEmail: 'a@test.com',
      serviceId: 102,
      serviceName: 'TikTok Likes',
      serviceType: 'Default',
      category: 'TikTok',
      activeProviderId: 'p1',
      activeProviderName: 'AlphaSMM',
      sellPrice: 5,
      providerCost: 3,
      profit: 2,
      link: 'https://tiktok.com/@a',
      quantity: 1000,
      charge: 5,
      refundedAmount: 5,
      startCount: 0,
      remains: 1000,
      status: 'Canceled',
      createdAt: '2026-11-10 10:00',
      createdAtMs: now - 8 * 24 * 3600 * 1000,
      providerOrderId: '9002',
    },
  ];

  const report = computeProfitReport(orders, providers, now);
  assert.equal(report.today.revenue, 10);
  assert.equal(report.today.cost, 6);
  assert.equal(report.today.profit, 4);
  assert.equal(report.week.ordersCount, 1);
  assert.equal(report.month.ordersCount, 2);
  assert.equal(report.month.profit, 4);
  assert.equal(report.byProvider[0].providerName, 'AlphaSMM');
  assert.equal(report.byProvider[0].profit, 4);
  assert.equal(report.topServices[0].serviceName, 'IG Followers');
});

test('computeDailyAnalyticsSeries builds continuous UTC day buckets with accurate net revenue, profit, and order volume', () => {
  const now = Date.UTC(2026, 10, 18, 15, 30, 0);
  const empty7 = computeDailyAnalyticsSeries([], 7, now);
  assert.equal(empty7.length, 7);
  assert.equal(empty7[0].dateKey, '2026-11-12');
  assert.equal(empty7[6].dateKey, '2026-11-18');
  assert.equal(empty7.every((pt) => pt.ordersCount === 0 && pt.revenue === 0 && pt.profit === 0), true);

  const orders: SmmOrder[] = [
    {
      id: 10,
      userId: 'u1',
      userEmail: 'a@test.com',
      serviceId: 101,
      serviceName: 'IG Followers',
      serviceType: 'Default',
      category: 'Instagram',
      sellPrice: 12,
      providerCost: 7,
      profit: 5,
      link: 'https://instagram.com/a',
      quantity: 1000,
      charge: 12,
      refundedAmount: 0,
      startCount: 0,
      remains: 0,
      status: 'Completed',
      createdAt: '2026-11-18 09:00',
      createdAtMs: Date.UTC(2026, 10, 18, 9, 0, 0),
      providerOrderId: '1001',
    },
    {
      id: 11,
      userId: 'u2',
      userEmail: 'b@test.com',
      serviceId: 102,
      serviceName: 'TikTok Views',
      serviceType: 'Default',
      category: 'TikTok',
      sellPrice: 8,
      providerCost: 4,
      profit: 4,
      link: 'https://tiktok.com/@b',
      quantity: 1000,
      charge: 8,
      refundedAmount: 2,
      startCount: 0,
      remains: 250,
      status: 'Partial',
      createdAt: '2026-11-18 11:00',
      createdAtMs: Date.UTC(2026, 10, 18, 11, 0, 0),
      providerOrderId: '1002',
    },
    {
      id: 12,
      userId: 'u3',
      userEmail: 'c@test.com',
      serviceId: 103,
      serviceName: 'YT Likes',
      serviceType: 'Default',
      category: 'YouTube',
      sellPrice: 5,
      providerCost: 3,
      profit: 2,
      link: 'https://youtube.com/watch?v=1',
      quantity: 1000,
      charge: 5,
      refundedAmount: 5,
      startCount: 0,
      remains: 1000,
      status: 'Canceled',
      createdAt: '2026-11-16 14:00',
      providerOrderId: '1003',
    },
    {
      id: 13,
      userId: 'u4',
      userEmail: 'd@test.com',
      serviceId: 104,
      serviceName: 'Old Order',
      serviceType: 'Default',
      category: 'Instagram',
      sellPrice: 20,
      providerCost: 10,
      profit: 10,
      link: 'https://instagram.com/d',
      quantity: 1000,
      charge: 20,
      refundedAmount: 0,
      startCount: 0,
      remains: 0,
      status: 'Completed',
      createdAt: '2026-10-01 08:00',
      createdAtMs: Date.UTC(2026, 9, 1, 8, 0, 0),
      providerOrderId: '1004',
    },
  ];

  const series = computeDailyAnalyticsSeries(orders, 14, now);
  assert.equal(series.length, 14);
  const nov18 = series.find((p) => p.dateKey === '2026-11-18');
  assert.ok(nov18);
  assert.equal(nov18.ordersCount, 2);
  // 12 + (8 - 2) = 18 net revenue
  assert.equal(nov18.revenue, 18);
  // cost: 7 + (4 * 0.75 = 3) = 10; profit: 18 - 10 = 8
  assert.equal(nov18.cost, 10);
  assert.equal(nov18.profit, 8);

  const nov16 = series.find((p) => p.dateKey === '2026-11-16');
  assert.ok(nov16);
  assert.equal(nov16.ordersCount, 1);
  assert.equal(nov16.revenue, 0);
  assert.equal(nov16.profit, 0);
});
