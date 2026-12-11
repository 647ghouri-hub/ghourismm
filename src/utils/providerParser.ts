import type { OrderStatus, ServiceType } from '../types/smm.ts';
import { mapUpstreamOrderStatus } from './autoPurchase.ts';

export interface NormalizedProviderUrlResult {
  ok: boolean;
  url?: string;
  error?: string;
}

export interface ParsedBalanceResult {
  balance: number;
  currency: string;
  latencyMs: number;
}

export interface ParsedProviderService {
  providerServiceId: string;
  name: string;
  category: string;
  serviceType: ServiceType;
  description: string;
  providerRatePer1000: number;
  min: number;
  max: number;
  refill: boolean;
  dripFeed: boolean;
  cancel: boolean;
}

export interface ParsedOrderStatus {
  status: OrderStatus;
  startCount: number;
  remains: number;
  charge?: number;
  currency?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'ip6-localhost',
  'ip6-loopback',
]);

export function isPrivateOrBlockedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Strip IPv6 zone index if present
  const zoneClean = ip.split('%')[0];

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (zoneClean.startsWith('::ffff:')) {
    const tail = zoneClean.slice(7);
    if (tail.includes('.')) {
      return isPrivateOrBlockedIp(tail);
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrBlockedIp(ipv4);
      }
    }
  }

  // IPv4 dotted quad
  const v4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(zoneClean);
  if (v4Match) {
    const octets = v4Match.slice(1).map((n) => Number(n));
    if (octets.some((o) => o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  // IPv6 checks
  if (zoneClean.includes(':')) {
    if (zoneClean === '::' || zoneClean === '::1') return true;
    // Link-local fe80::/10 (fe80..febf)
    if (/^fe[89ab][0-9a-f]:/i.test(zoneClean)) return true;
    // Unique local fc00::/7 (fc.. or fd..)
    if (/^f[cd][0-9a-f]{2}:/i.test(zoneClean)) return true;
    return false;
  }

  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return true;
  }
  if (isPrivateOrBlockedIp(host)) return true;
  return false;
}

export function normalizeProviderUrl(
  rawUrl: string,
  options?: { allowLocalhostForTests?: boolean; preserveQuery?: boolean }
): NormalizedProviderUrlResult {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Provider API URL is required.' };
  }

  const hasExplicitScheme =
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(trimmed) ||
    /^(javascript|data|vbscript|file):/i.test(trimmed);
  const withScheme = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: 'Invalid API endpoint URL. Example: https://provider.com/api/v2' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Provider URL must use https:// or http://.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Provider URL must not include embedded username/password credentials.' };
  }

  if (!options?.allowLocalhostForTests && isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: 'Private, loopback, and internal network URLs are not permitted.' };
  }

  // Strip accidental trailing ?key=... if user pasted a full browser test URL
  if (!options?.preserveQuery && (parsed.searchParams.has('key') || parsed.searchParams.has('action'))) {
    parsed.search = '';
  }

  return { ok: true, url: parsed.toString() };
}

export function parseNumericField(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const noCommas = raw.trim().replace(/,/g, '');
  if (!noCommas) return NaN;
  const direct = Number(noCommas);
  if (Number.isFinite(direct)) return direct;
  const match =
    /^(?:(?:[$€£₹₨₺₽₩¥]|[A-Za-z]{2,6}\.?)\s*){0,2}([-+]?\d+(?:\.\d+)?)(?:\s*(?:[$€£₹₨₺₽₩¥]|[A-Za-z]{2,6})){0,2}$/.exec(
      noCommas
    );
  if (!match) return NaN;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : NaN;
}

export function parseBooleanFlag(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw === 1;
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'yes' || s === 'on';
  }
  return false;
}

export function mapProviderServiceType(rawType: unknown, dripFeedFlag: unknown): ServiceType {
  const s = String(rawType ?? '').toLowerCase();
  if (s.includes('package')) return 'Package';
  if (s.includes('comment')) return 'Custom Comments';
  if (s.includes('drip') || parseBooleanFlag(dripFeedFlag)) {
    return 'Drip-feed';
  }
  return 'Default';
}

export function stripBomAndTrim(text: string): string {
  return String(text || '').replace(/^\uFEFF/, '').trim();
}

export function parseProviderJson(
  rawText: string,
  httpStatus: number,
  contentType = ''
): { ok: true; data: unknown } | { ok: false; error: string; isHtml: boolean; isCloudflare: boolean } {
  const cleaned = stripBomAndTrim(rawText);
  if (!cleaned) {
    return {
      ok: false,
      error: `Provider returned an empty response (HTTP ${httpStatus}).`,
      isHtml: false,
      isCloudflare: false,
    };
  }

  try {
    return { ok: true, data: JSON.parse(cleaned) };
  } catch {
    const lower = cleaned.toLowerCase();
    const isHtml =
      contentType.toLowerCase().includes('text/html') ||
      lower.startsWith('<!doctype') ||
      lower.startsWith('<html') ||
      lower.includes('<head>') ||
      lower.includes('<body');
    const isCloudflare =
      lower.includes('cloudflare') ||
      lower.includes('just a moment') ||
      lower.includes('cf-browser-verification') ||
      lower.includes('attention required') ||
      lower.includes('enable javascript and cookies');

    if (isCloudflare) {
      return {
        ok: false,
        error: `Upstream provider blocked the request with Cloudflare/WAF protection (HTTP ${httpStatus}).`,
        isHtml: true,
        isCloudflare: true,
      };
    }

    if (isHtml) {
      return {
        ok: false,
        error: `Endpoint returned an HTML webpage instead of JSON (HTTP ${httpStatus}). Verify the API URL ends with the panel API path (usually /api/v2).`,
        isHtml: true,
        isCloudflare: false,
      };
    }

    const snippet = cleaned.replace(/\s+/g, ' ').slice(0, 140);
    return {
      ok: false,
      error: `Provider returned non-JSON response (HTTP ${httpStatus}): ${snippet}`,
      isHtml: false,
      isCloudflare: false,
    };
  }
}

const IGNORED_ERROR_VALUES = new Set(['', '0', 'false', 'none', 'null', 'ok', 'no error']);

export function extractProviderError(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;

  if (obj.error !== undefined && obj.error !== null && obj.error !== false && obj.error !== 0) {
    if (typeof obj.error === 'object' && !Array.isArray(obj.error)) {
      const errObj = obj.error as Record<string, unknown>;
      const nestedMsg = errObj.message ?? errObj.msg ?? errObj.error ?? errObj.detail;
      if (nestedMsg !== undefined && nestedMsg !== null && String(nestedMsg).trim() !== '') {
        return String(nestedMsg).trim();
      }
      const serialized = JSON.stringify(errObj);
      if (serialized && serialized !== '{}') return serialized;
    } else {
      const text = String(obj.error).trim();
      if (!IGNORED_ERROR_VALUES.has(text.toLowerCase())) {
        return text;
      }
    }
  }

  if (
    obj.status === 'error' ||
    obj.status === 'fail' ||
    obj.status === 'failed' ||
    obj.status === false ||
    obj.success === false
  ) {
    const msg = obj.message ?? obj.msg ?? obj.error_message ?? obj.reason ?? obj.detail;
    if (msg !== undefined && msg !== null && String(msg).trim() !== '') {
      return String(msg).trim();
    }
    return 'Upstream provider returned a failure response.';
  }
  return null;
}

function getCandidateContainers(obj: Record<string, unknown>): Record<string, unknown>[] {
  const list: Record<string, unknown>[] = [obj];
  for (const key of ['data', 'result', 'response', 'user', 'account']) {
    const candidate = obj[key];
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      list.push(candidate as Record<string, unknown>);
    }
  }
  return list;
}

export function parseProviderBalanceResponse(data: unknown, latencyMs: number): ParsedBalanceResult {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Provider balance response must be a JSON object.');
  }
  const obj = data as Record<string, unknown>;
  const containers = getCandidateContainers(obj);

  let rawBal: unknown = undefined;
  let balance = NaN;
  const balanceKeys = ['balance', 'funds', 'credit', 'credits', 'wallet', 'amount', 'money', 'user_balance'];
  for (const container of containers) {
    for (const k of balanceKeys) {
      if (container[k] !== undefined && container[k] !== null && container[k] !== '') {
        const parsedNum = parseNumericField(container[k]);
        if (Number.isFinite(parsedNum)) {
          rawBal = container[k];
          balance = parsedNum;
          break;
        }
      }
    }
    if (Number.isFinite(balance)) break;
  }

  if (!Number.isFinite(balance)) {
    throw new Error('Provider balance response is missing a numeric balance field.');
  }

  let rawCurrency: unknown = undefined;
  for (const container of containers) {
    if (container.currency !== undefined && container.currency !== null && String(container.currency).trim() !== '') {
      rawCurrency = container.currency;
      break;
    }
  }
  if (!rawCurrency && typeof rawBal === 'string') {
    const codeMatch = /\b(USD|PKR|INR|EUR|GBP|AED|SAR|USDT|TRY|RUB|CAD|AUD|BDT)\b/i.exec(rawBal);
    if (codeMatch) {
      rawCurrency = codeMatch[1];
    }
  }

  const currency = String(rawCurrency || 'USD').trim().toUpperCase().slice(0, 12) || 'USD';

  return {
    balance: Math.round(balance * 10000) / 10000,
    currency,
    latencyMs,
  };
}

export function parseProviderServicesResponse(data: unknown): ParsedProviderService[] {
  let rows: unknown[] | null = null;
  if (Array.isArray(data)) {
    rows = data;
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.services)) {
      rows = obj.services;
    } else if (Array.isArray(obj.data)) {
      rows = obj.data;
    } else if (Array.isArray(obj.result)) {
      rows = obj.result;
    } else if (Array.isArray(obj.response)) {
      rows = obj.response;
    } else if (Array.isArray(obj.list)) {
      rows = obj.list;
    } else if (
      obj.data &&
      typeof obj.data === 'object' &&
      !Array.isArray(obj.data) &&
      Array.isArray((obj.data as Record<string, unknown>).services)
    ) {
      rows = (obj.data as Record<string, unknown>).services as unknown[];
    } else {
      const vals = Object.values(obj);
      if (vals.length > 0 && vals.every((v) => v && typeof v === 'object')) {
        rows = vals;
      }
    }
  }

  if (!rows) {
    throw new Error('Provider services response must be a JSON array or services list.');
  }

  const out: ParsedProviderService[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const rawSvcId = row.service ?? row.id ?? row.service_id ?? row.serviceId;
    const rawName = row.name ?? row.service_name ?? row.title;
    if (rawSvcId === undefined || rawSvcId === null || String(rawSvcId).trim() === '' || !rawName) {
      continue;
    }

    const minRaw = parseNumericField(row.min ?? row.min_order);
    const maxRaw = parseNumericField(row.max ?? row.max_order);
    const min = Number.isFinite(minRaw) ? Math.max(1, Math.floor(minRaw)) : 1;
    const max = Number.isFinite(maxRaw) ? Math.max(min, Math.floor(maxRaw)) : Math.max(min, 10000);

    const rateRaw = parseNumericField(
      row.rate ?? row.price ?? row.cost ?? row.rate_per_1000 ?? row.price_per_1000
    );
    const providerRatePer1000 = Number.isFinite(rateRaw) && rateRaw >= 0 ? Math.round(rateRaw * 10000) / 10000 : 0;

    const category = String(row.category || 'General').trim().slice(0, 80) || 'General';
    const name = String(rawName).trim().slice(0, 240);
    if (!name) continue;

    const dripFeed = parseBooleanFlag(row.dripfeed ?? row.drip_feed ?? row.dripFeed);

    out.push({
      providerServiceId: String(rawSvcId).trim().slice(0, 64),
      name,
      category,
      serviceType: mapProviderServiceType(row.type, dripFeed),
      description: String(row.desc ?? row.description ?? '').trim().slice(0, 1000),
      providerRatePer1000,
      min,
      max,
      refill: parseBooleanFlag(row.refill),
      dripFeed,
      cancel: parseBooleanFlag(row.cancel),
    });
  }

  return out;
}

export function parseProviderOrderCreateResponse(data: unknown): string {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Provider did not return a valid JSON order object.');
  }
  const obj = data as Record<string, unknown>;
  const containers = getCandidateContainers(obj);
  for (const container of containers) {
    const orderId = container.order ?? container.order_id ?? container.id;
    if (orderId !== undefined && orderId !== null && String(orderId).trim() !== '') {
      return String(orderId).trim();
    }
  }
  throw new Error('Provider did not return an order ID.');
}

export function parseProviderOrderStatusRow(data: unknown): ParsedOrderStatus {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Provider order status response was not a valid JSON object.');
  }
  const obj = data as Record<string, unknown>;
  const startRaw = parseNumericField(obj.start_count ?? obj.startCount);
  const remainsRaw = parseNumericField(obj.remains);
  const chargeRaw = parseNumericField(obj.charge);
  return {
    status: mapUpstreamOrderStatus(obj.status),
    startCount: Number.isFinite(startRaw) ? Math.max(0, Math.floor(startRaw)) : 0,
    remains: Number.isFinite(remainsRaw) ? Math.max(0, Math.floor(remainsRaw)) : 0,
    charge: Number.isFinite(chargeRaw) ? chargeRaw : undefined,
    currency: obj.currency ? String(obj.currency).trim().toUpperCase().slice(0, 12) : undefined,
  };
}

export function parseProviderBatchStatusResponse(
  data: unknown,
  requestedIds: string[]
): Record<string, ParsedOrderStatus> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Provider batch status response was not an object map.');
  }
  const map = data as Record<string, unknown>;
  const out: Record<string, ParsedOrderStatus> = {};
  for (const id of requestedIds) {
    const row = map[id];
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    if ('error' in (row as Record<string, unknown>) && (row as Record<string, unknown>).error) continue;
    out[id] = parseProviderOrderStatusRow(row);
  }
  return out;
}
