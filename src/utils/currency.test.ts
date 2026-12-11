import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppHref,
  convertBetweenCurrencies,
  DEFAULT_CURRENCY_RATES,
  formatConvertedPrice,
} from './currency';

test('convertBetweenCurrencies converts USD to PKR and back accurately', () => {
  const pkr = convertBetweenCurrencies(10, 'USD', 'PKR', DEFAULT_CURRENCY_RATES);
  assert.equal(pkr, 2785);
  const backToUsd = convertBetweenCurrencies(2785, 'PKR', 'USD', DEFAULT_CURRENCY_RATES);
  assert.equal(Math.round(backToUsd * 100) / 100, 10);
});

test('convertBetweenCurrencies supports custom admin exchange rates and cross-currency math', () => {
  const rates = { ...DEFAULT_CURRENCY_RATES, PKR: 280, EUR: 0.9 };
  const pkr = convertBetweenCurrencies(10, 'USD', 'PKR', rates);
  assert.equal(pkr, 2800);
  const eurToPkr = convertBetweenCurrencies(9, 'EUR', 'PKR', rates);
  assert.equal(Math.round(eurToPkr), 2800);
});

test('formatConvertedPrice displays localized currency symbols and thousands separators', () => {
  assert.equal(
    formatConvertedPrice(12.5, { displayCurrency: 'USD', baseCurrency: 'USD' }),
    '$12.50'
  );
  assert.equal(
    formatConvertedPrice(10, {
      displayCurrency: 'PKR',
      baseCurrency: 'USD',
      rates: { PKR: 278.5 },
    }),
    'Rs 2,785.00'
  );
  assert.equal(
    formatConvertedPrice(100, {
      displayCurrency: 'EUR',
      baseCurrency: 'USD',
      rates: { EUR: 0.92 },
    }),
    '€92.00'
  );
});

test('buildWhatsAppHref strips non-digits and optionally appends prefilled text', () => {
  assert.equal(buildWhatsAppHref('+92 341 7444212'), 'https://wa.me/923417444212');
  assert.equal(
    buildWhatsAppHref('+92 341 7444212', 'Hello GhouriSmm'),
    'https://wa.me/923417444212?text=Hello%20GhouriSmm'
  );
});
