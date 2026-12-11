import type { ServiceType, SmmService } from '../types/smm.ts';

export interface OrderValidationResult {
  valid: boolean;
  error?: string;
  charge: number;
  effectiveQuantity: number;
  effectiveRate: number;
}

export function roundCurrency(value: number, decimals = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function resolveEffectiveRate(
  baseRatePer1000: number,
  serviceId: number | string,
  customRates?: Record<string, number>
): number {
  if (customRates) {
    const override = customRates[String(serviceId)];
    if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
      return override;
    }
  }
  return Number.isFinite(baseRatePer1000) && baseRatePer1000 >= 0 ? baseRatePer1000 : 0;
}

export function calculateOrderCharge(
  ratePer1000: number,
  quantity: number,
  serviceType: ServiceType = 'Default',
  runs = 1
): number {
  if (!Number.isFinite(ratePer1000) || !Number.isFinite(quantity) || quantity <= 0 || ratePer1000 < 0) {
    return 0;
  }
  if (serviceType === 'Package') {
    return roundCurrency(ratePer1000, 4);
  }
  const safeRuns = serviceType === 'Drip-feed' ? Math.max(1, Math.floor(runs || 1)) : 1;
  const raw = (ratePer1000 * quantity * safeRuns) / 1000;
  return roundCurrency(raw, 4);
}

export function resolveCurrencySymbol(currency = 'USD', customSymbol?: string): string {
  const trimmed = customSymbol?.trim();
  if (trimmed) return trimmed;
  if (currency === 'EUR') return '€';
  if (currency === 'GBP') return '£';
  if (currency === 'PKR') return 'Rs ';
  if (currency === 'INR') return '₹';
  if (currency === 'AED') return 'AED ';
  return '$';
}

export function formatCurrency(
  value: number,
  decimals = 2,
  currency = 'USD',
  customSymbol?: string
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const symbol = resolveCurrencySymbol(currency, customSymbol);
  return `${symbol}${safe.toFixed(decimals)}`;
}

export function parseCustomComments(comments?: string): string[] {
  if (!comments) return [];
  return comments
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function validateOrderInput(
  service:
    | Pick<SmmService, 'id' | 'min' | 'max' | 'ratePer1000' | 'enabled' | 'serviceType' | 'dripFeed'>
    | undefined,
  link: string,
  quantity: number,
  userBalance: number,
  options?: {
    comments?: string;
    runs?: number;
    interval?: number;
    customRates?: Record<string, number>;
  }
): OrderValidationResult {
  if (!service) {
    return { valid: false, error: 'Please select a service first.', charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  if (!service.enabled) {
    return { valid: false, error: 'This service is temporarily unavailable.', charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  const trimmedLink = link.trim();
  if (!trimmedLink) {
    return { valid: false, error: 'Please enter a valid target URL or handle.', charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  if (!/^https?:\/\/.+/i.test(trimmedLink) && !trimmedLink.startsWith('@')) {
    return {
      valid: false,
      error: 'Target link must start with https://, http://, or @handle.',
      charge: 0,
      effectiveQuantity: 0,
      effectiveRate: 0,
    };
  }

  const serviceType: ServiceType = service.serviceType || 'Default';
  let effectiveQuantity = quantity;
  let runs = 1;

  if (serviceType === 'Package') {
    effectiveQuantity = 1;
  } else if (serviceType === 'Custom Comments') {
    const lines = parseCustomComments(options?.comments);
    if (lines.length === 0) {
      return {
        valid: false,
        error: 'Custom Comments requires at least one comment (one per line).',
        charge: 0,
        effectiveQuantity: 0,
        effectiveRate: 0,
      };
    }
    effectiveQuantity = lines.length;
  } else if (serviceType === 'Drip-feed') {
    const reqRuns = Number(options?.runs ?? 1);
    const reqInterval = Number(options?.interval ?? 0);
    if (!Number.isInteger(reqRuns) || reqRuns < 2 || reqRuns > 200) {
      return {
        valid: false,
        error: 'Drip-feed requires between 2 and 200 runs.',
        charge: 0,
        effectiveQuantity: 0,
        effectiveRate: 0,
      };
    }
    if (!Number.isInteger(reqInterval) || reqInterval < 5 || reqInterval > 10080) {
      return {
        valid: false,
        error: 'Drip-feed interval must be between 5 and 10,080 minutes.',
        charge: 0,
        effectiveQuantity: 0,
        effectiveRate: 0,
      };
    }
    runs = reqRuns;
  }

  if (!Number.isInteger(effectiveQuantity) || effectiveQuantity <= 0) {
    return { valid: false, error: 'Quantity must be a positive whole number.', charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  if (serviceType !== 'Package') {
    if (effectiveQuantity < service.min) {
      return {
        valid: false,
        error: `Minimum quantity for this service is ${service.min.toLocaleString()}.`,
        charge: 0,
        effectiveQuantity,
        effectiveRate: 0,
      };
    }
    if (effectiveQuantity > service.max) {
      return {
        valid: false,
        error: `Maximum quantity for this service is ${service.max.toLocaleString()}.`,
        charge: 0,
        effectiveQuantity,
        effectiveRate: 0,
      };
    }
  }

  const effectiveRate = resolveEffectiveRate(service.ratePer1000, service.id, options?.customRates);
  const charge = calculateOrderCharge(effectiveRate, effectiveQuantity, serviceType, runs);

  if (charge > userBalance) {
    return {
      valid: false,
      error: `Insufficient wallet balance ($${userBalance.toFixed(2)} available, $${charge.toFixed(2)} required).`,
      charge,
      effectiveQuantity,
      effectiveRate,
    };
  }

  return {
    valid: true,
    charge,
    effectiveQuantity: serviceType === 'Drip-feed' ? effectiveQuantity * runs : effectiveQuantity,
    effectiveRate,
  };
}

export function computeRefundAmount(
  charge: number,
  quantity: number,
  remains: number,
  status: 'Partial' | 'Canceled' | 'Failed',
  alreadyRefunded = 0
): number {
  if (!Number.isFinite(charge) || charge <= 0) return 0;
  let targetRefund = 0;
  if (status === 'Canceled' || status === 'Failed') {
    targetRefund = charge;
  } else if (status === 'Partial') {
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(remains) || remains <= 0) {
      return 0;
    }
    const clampedRemains = Math.min(remains, quantity);
    targetRefund = roundCurrency((charge * clampedRemains) / quantity, 4);
  }
  const delta = roundCurrency(targetRefund - Math.max(0, alreadyRefunded), 4);
  return delta > 0 ? delta : 0;
}

export function detectPriceChange(oldProviderRate: number, newProviderRate: number): boolean {
  if (!Number.isFinite(oldProviderRate) || !Number.isFinite(newProviderRate)) return false;
  return Math.abs(oldProviderRate - newProviderRate) >= 0.0001;
}

export function maskSecretKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return trimmed.length <= 2 ? '****' : `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

export function filterServices(
  services: SmmService[],
  query: string,
  category: string,
  onlyEnabled = true
): SmmService[] {
  const normalizedQuery = query.trim().toLowerCase();
  return services.filter((svc) => {
    if (onlyEnabled && !svc.enabled) return false;
    if (category && category !== 'All' && svc.category !== category) return false;
    if (!normalizedQuery) return true;
    return (
      svc.name.toLowerCase().includes(normalizedQuery) ||
      svc.category.toLowerCase().includes(normalizedQuery) ||
      String(svc.id).includes(normalizedQuery) ||
      svc.description.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function computeResellerPrice(providerRate: number, marginPercent: number): number {
  if (!Number.isFinite(providerRate) || providerRate < 0) return 0;
  const safeMargin = Number.isFinite(marginPercent) ? Math.max(0, marginPercent) : 0;
  const computed = providerRate * (1 + safeMargin / 100);
  return Math.round(computed * 100) / 100;
}

export interface PaginatedResult<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: number
): PaginatedResult<T> {
  const safeSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    totalItems,
    totalPages,
    currentPage,
  };
}
