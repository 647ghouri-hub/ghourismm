export type SupportedCurrencyCode = 'USD' | 'PKR' | 'EUR' | 'GBP' | 'AED' | 'INR' | 'SAR';

export interface CurrencyDefinition {
  code: SupportedCurrencyCode;
  name: string;
  symbol: string;
  defaultRateFromUsd: number;
}

export const SUPPORTED_CURRENCIES: CurrencyDefinition[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$', defaultRateFromUsd: 1 },
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs ', defaultRateFromUsd: 278.5 },
  { code: 'EUR', name: 'Euro', symbol: '€', defaultRateFromUsd: 0.92 },
  { code: 'GBP', name: 'British Pound', symbol: '£', defaultRateFromUsd: 0.79 },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED ', defaultRateFromUsd: 3.67 },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', defaultRateFromUsd: 84.2 },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR ', defaultRateFromUsd: 3.75 },
];

export const DEFAULT_CURRENCY_RATES: Record<string, number> = SUPPORTED_CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item.defaultRateFromUsd;
    return acc;
  },
  {} as Record<string, number>
);

export function getCurrencyDefinition(code?: string): CurrencyDefinition {
  const upper = String(code || 'USD').trim().toUpperCase();
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === upper) ?? SUPPORTED_CURRENCIES[0]
  );
}

export function getCurrencyRateFromUsd(
  code?: string,
  rates?: Record<string, number>
): number {
  const def = getCurrencyDefinition(code);
  const custom = rates?.[def.code];
  if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) {
    return custom;
  }
  return def.defaultRateFromUsd;
}

export function convertBetweenCurrencies(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rates?: Record<string, number>
): number {
  if (!Number.isFinite(amount)) return 0;
  const fromCode = getCurrencyDefinition(fromCurrency).code;
  const toCode = getCurrencyDefinition(toCurrency).code;
  if (fromCode === toCode) return amount;

  const fromRate = getCurrencyRateFromUsd(fromCode, rates);
  const toRate = getCurrencyRateFromUsd(toCode, rates);
  const inUsd = amount / fromRate;
  return inUsd * toRate;
}

export function formatConvertedPrice(
  amountInBaseCurrency: number,
  options?: {
    displayCurrency?: string;
    baseCurrency?: string;
    rates?: Record<string, number>;
    customBaseSymbol?: string;
    decimals?: number;
  }
): string {
  const baseCode = getCurrencyDefinition(options?.baseCurrency || 'USD').code;
  const displayCode = getCurrencyDefinition(options?.displayCurrency || baseCode).code;
  const decimals = options?.decimals ?? 2;

  const converted = convertBetweenCurrencies(
    Number.isFinite(amountInBaseCurrency) ? amountInBaseCurrency : 0,
    baseCode,
    displayCode,
    options?.rates
  );

  const def = getCurrencyDefinition(displayCode);
  const symbol =
    displayCode === baseCode && options?.customBaseSymbol?.trim()
      ? options.customBaseSymbol.trim()
      : def.symbol;

  const formattedNum = converted.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return `${symbol}${formattedNum}`;
}

export function buildWhatsAppHref(phone: string, prefillText?: string): string {
  const digits = String(phone || '+92 341 7444212').replace(/[^0-9]/g, '');
  const base = `https://wa.me/${digits || '923417444212'}`;
  if (!prefillText?.trim()) return base;
  return `${base}?text=${encodeURIComponent(prefillText.trim())}`;
}
