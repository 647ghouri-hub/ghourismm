import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderCharge,
  computeRefundAmount,
  computeResellerPrice,
  detectPriceChange,
  filterServices,
  maskSecretKey,
  paginateItems,
  resolveEffectiveRate,
  validateOrderInput,
} from './smm';
import { resolveInitialTheme } from '../themes/themes';
import type { SmmService } from '../types/smm';

const sampleService: SmmService = {
  id: 101,
  category: 'Instagram',
  serviceType: 'Default',
  name: 'Instagram High-Retention Followers',
  description: 'Gradual delivery with 30-day refill protection.',
  ratePer1000: 2.4,
  providerRatePer1000: 1.5,
  marginPercent: 60,
  min: 100,
  max: 50000,
  avgTime: '18 mins',
  refill: true,
  dripFeed: true,
  cancel: true,
  enabled: true,
  providerName: 'PeakSMM API',
};

test('calculateOrderCharge handles Default, Package, and Drip-feed pricing', () => {
  assert.equal(calculateOrderCharge(2.4, 1000, 'Default'), 2.4);
  assert.equal(calculateOrderCharge(2.4, 2500, 'Default'), 6.0);
  assert.equal(calculateOrderCharge(4.5, 1, 'Package'), 4.5);
  assert.equal(calculateOrderCharge(1.5, 1000, 'Drip-feed', 4), 6.0);
  assert.equal(calculateOrderCharge(2.4, 0), 0);
});

test('validateOrderInput enforces link, min/max, custom rates, and balance constraints', () => {
  const invalidLink = validateOrderInput(sampleService, 'not-a-url', 500, 100);
  assert.equal(invalidLink.valid, false);

  const belowMin = validateOrderInput(sampleService, 'https://instagram.com/demo', 50, 100);
  assert.equal(belowMin.valid, false);

  const aboveMax = validateOrderInput(sampleService, 'https://instagram.com/demo', 60000, 1000);
  assert.equal(aboveMax.valid, false);

  const lowBalance = validateOrderInput(sampleService, 'https://instagram.com/demo', 10000, 5);
  assert.equal(lowBalance.valid, false);

  const ok = validateOrderInput(sampleService, 'https://instagram.com/demo', 2500, 20);
  assert.equal(ok.valid, true);
  assert.equal(ok.charge, 6);

  const customOk = validateOrderInput(sampleService, 'https://instagram.com/demo', 1000, 20, {
    customRates: { '101': 1.8 },
  });
  assert.equal(customOk.valid, true);
  assert.equal(customOk.charge, 1.8);
});

test('validateOrderInput handles Custom Comments and Drip-feed types', () => {
  const commentsSvc: SmmService = {
    ...sampleService,
    serviceType: 'Custom Comments',
    min: 2,
    max: 100,
    ratePer1000: 10.0,
  };
  const missingComments = validateOrderInput(commentsSvc, 'https://instagram.com/p/abc', 2, 50, {
    comments: '   \n  ',
  });
  assert.equal(missingComments.valid, false);

  const validComments = validateOrderInput(commentsSvc, 'https://instagram.com/p/abc', 1, 50, {
    comments: 'Great shot!\nLove the colors!\nAwesome post!',
  });
  assert.equal(validComments.valid, true);
  assert.equal(validComments.effectiveQuantity, 3);
  assert.equal(validComments.charge, 0.03);

  const dripSvc: SmmService = { ...sampleService, serviceType: 'Drip-feed' };
  const badRuns = validateOrderInput(dripSvc, 'https://instagram.com/demo', 500, 50, {
    runs: 1,
    interval: 30,
  });
  assert.equal(badRuns.valid, false);

  const goodDrip = validateOrderInput(dripSvc, 'https://instagram.com/demo', 500, 50, {
    runs: 4,
    interval: 30,
  });
  assert.equal(goodDrip.valid, true);
  assert.equal(goodDrip.effectiveQuantity, 2000);
  assert.equal(goodDrip.charge, 4.8);
});

test('computeRefundAmount calculates full and proportional refunds safely', () => {
  assert.equal(computeRefundAmount(12, 5000, 5000, 'Canceled'), 12);
  assert.equal(computeRefundAmount(12, 5000, 5000, 'Failed'), 12);
  assert.equal(computeRefundAmount(10, 1000, 250, 'Partial'), 2.5);
  assert.equal(computeRefundAmount(10, 1000, 250, 'Partial', 2.5), 0);
});

test('computeResellerPrice, resolveEffectiveRate, detectPriceChange, maskSecretKey', () => {
  assert.equal(computeResellerPrice(1.5, 60), 2.4);
  assert.equal(computeResellerPrice(2.0, 25), 2.5);
  assert.equal(resolveEffectiveRate(2.4, 101, { '101': 1.95 }), 1.95);
  assert.equal(resolveEffectiveRate(2.4, 101, {}), 2.4);
  assert.equal(detectPriceChange(1.5, 1.75), true);
  assert.equal(detectPriceChange(1.5, 1.5), false);
  assert.equal(maskSecretKey('abcd12345678wxyz'), 'abcd****wxyz');
});

test('filterServices filters by category and search query', () => {
  const list: SmmService[] = [
    sampleService,
    {
      ...sampleService,
      id: 202,
      category: 'TikTok',
      name: 'TikTok Viral Views',
      enabled: true,
    },
    {
      ...sampleService,
      id: 303,
      category: 'Instagram',
      name: 'Disabled Legacy Likes',
      enabled: false,
    },
  ];
  assert.equal(filterServices(list, '', 'All').length, 2);
  assert.equal(filterServices(list, 'viral', 'All').length, 1);
  assert.equal(filterServices(list, '', 'Instagram', false).length, 2);
});

test('paginateItems clamps bounds and slices correctly', () => {
  const items = [1, 2, 3, 4, 5, 6, 7];
  const p2 = paginateItems(items, 2, 3);
  assert.deepEqual(p2.items, [4, 5, 6]);
  assert.equal(p2.totalPages, 3);
  const clamped = paginateItems(items, 99, 3);
  assert.equal(clamped.currentPage, 3);
  assert.deepEqual(clamped.items, [7]);
});

test('resolveInitialTheme respects user choice, then admin default, then fallback', () => {
  assert.equal(resolveInitialTheme('midnight-neon', 'ocean'), 'midnight-neon');
  assert.equal(resolveInitialTheme(null, 'ocean'), 'ocean');
  assert.equal(resolveInitialTheme('unknown-id', 'emerald'), 'emerald');
  assert.equal(resolveInitialTheme(null, null), 'light-clean');
});
