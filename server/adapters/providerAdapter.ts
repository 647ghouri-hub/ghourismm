import dns from 'node:dns/promises';
import net from 'node:net';
import type { OrderStatus, ServiceType } from '../../src/types/smm.ts';
import {
  extractProviderError,
  isBlockedHostname,
  isPrivateOrBlockedIp,
  normalizeProviderUrl,
  parseBooleanFlag,
  parseProviderBalanceResponse,
  parseProviderBatchStatusResponse,
  parseProviderJson,
  parseProviderOrderCreateResponse,
  parseProviderOrderStatusRow,
  parseProviderServicesResponse,
} from '../../src/utils/providerParser.ts';

export class UpstreamTimeoutError extends Error {
  readonly isTimeout = true;
  constructor(message = 'Upstream provider API timed out.') {
    super(message);
    this.name = 'UpstreamTimeoutError';
  }
}

export class UpstreamHtmlResponseError extends Error {
  readonly isHtml = true;
  readonly isCloudflare: boolean;
  readonly httpStatus: number;
  constructor(message: string, isCloudflare = false, httpStatus = 200) {
    super(message);
    this.name = 'UpstreamHtmlResponseError';
    this.isCloudflare = isCloudflare;
    this.httpStatus = httpStatus;
  }
}

export interface UpstreamBalanceResult {
  balance: number;
  currency: string;
  latencyMs: number;
}

export interface UpstreamServiceItem {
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

export interface UpstreamCreateOrderParams {
  providerServiceId: string;
  link: string;
  quantity: number;
  serviceType: ServiceType;
  comments?: string;
  runs?: number;
  interval?: number;
}

export interface UpstreamCreateOrderResult {
  order: string;
  rawResponse: string;
  latencyMs: number;
}

export interface UpstreamOrderStatusResult {
  status: OrderStatus;
  startCount: number;
  remains: number;
  charge?: number;
  currency?: string;
}

export interface ProviderAdapter {
  readonly format: 'smm_v2';
  getBalance(): Promise<UpstreamBalanceResult>;
  getServices(): Promise<UpstreamServiceItem[]>;
  createOrder(params: UpstreamCreateOrderParams): Promise<UpstreamCreateOrderResult>;
  getOrderStatus(providerOrderId: string): Promise<UpstreamOrderStatusResult>;
  getOrdersStatusBatch(providerOrderIds: string[]): Promise<Record<string, UpstreamOrderStatusResult>>;
  refillOrder(providerOrderId: string): Promise<{ refill: string | boolean }>;
  cancelOrder(providerOrderId: string): Promise<{ cancel: boolean }>;
}

export interface AdapterOptions {
  allowLocalhostForTests?: boolean;
}

const READ_ONLY_ACTIONS = new Set(['balance', 'services', 'status']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 3;

async function assertUrlSafeForOutboundFetch(
  rawUrl: string,
  allowLocalhostForTests = false,
  preserveQuery = false
): Promise<string> {
  const norm = normalizeProviderUrl(rawUrl, { allowLocalhostForTests, preserveQuery });
  if (!norm.ok || !norm.url) {
    throw new Error(norm.error || 'Invalid provider API URL.');
  }
  const parsed = new URL(norm.url);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');

  if (allowLocalhostForTests) {
    return norm.url;
  }

  if (isBlockedHostname(host)) {
    throw new Error('Private, loopback, and internal network URLs are not permitted.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Private or reserved IP endpoints are not permitted.');
    }
    return norm.url;
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0) {
      throw new Error(`Could not resolve provider domain "${host}". Check the URL spelling.`);
    }
    for (const addr of resolved) {
      if (isPrivateOrBlockedIp(addr.address)) {
        throw new Error(`Provider domain "${host}" resolved to a blocked private/internal IP address.`);
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes('blocked') || err.message.includes('Could not resolve'))) {
      throw err;
    }
    throw new Error(`DNS lookup failed for "${host}". Verify the provider domain is reachable.`);
  }

  return norm.url;
}

const RETRYABLE_TRANSPORT_STATUSES = new Set([400, 403, 404, 405, 406, 415, 422]);
const KEY_AUTH_REJECT_PATTERN = /(?:invalid|incorrect|wrong|unauthorized|disabled|blocked)\s+(?:api\s*)?key/i;

function shouldRetryAlternativeTransport(
  httpStatus: number,
  message: string,
  isCloudflare = false
): boolean {
  if (isCloudflare) return false;
  if (KEY_AUTH_REJECT_PATTERN.test(message)) return false;
  if (RETRYABLE_TRANSPORT_STATUSES.has(httpStatus)) return true;
  return /incorrect request|invalid request|bad request|invalid action|action is required|missing action|action not found|missing key|key is required|api key is required|unsupported content|not acceptable|method not allowed|use post|use get/i.test(
    message
  );
}

export class SmmV2Adapter implements ProviderAdapter {
  readonly format = 'smm_v2' as const;
  private readonly apiUrl: string;
  private readonly apiKey: string;
  private readonly allowLocalhostForTests: boolean;

  constructor(apiUrl: string, apiKey: string, options?: AdapterOptions) {
    this.apiUrl = apiUrl.trim();
    this.apiKey = apiKey.trim();
    this.allowLocalhostForTests = Boolean(options?.allowLocalhostForTests);
  }

  private async fetchWithSafeRedirects(
    initialUrl: string,
    init: {
      method: 'POST' | 'GET';
      headers: Record<string, string>;
      body?: string | FormData;
      signal: AbortSignal;
    }
  ): Promise<globalThis.Response> {
    let currentUrl = await assertUrlSafeForOutboundFetch(
      initialUrl,
      this.allowLocalhostForTests,
      init.method === 'GET'
    );

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetch(currentUrl, {
        method: init.method,
        headers: init.headers,
        body: init.method === 'POST' ? init.body : undefined,
        redirect: 'manual',
        signal: init.signal,
      });

      if (!REDIRECT_STATUSES.has(response.status)) {
        return response;
      }

      const location = response.headers.get('location');
      if (!location) {
        return response;
      }

      if (hop === MAX_REDIRECTS) {
        throw new Error('Provider endpoint redirected too many times (more than 3 hops).');
      }

      const resolvedRedirect = new URL(location, currentUrl).toString();
      currentUrl = await assertUrlSafeForOutboundFetch(
        resolvedRedirect,
        this.allowLocalhostForTests,
        init.method === 'GET'
      );
    }

    throw new Error('Provider redirect loop aborted.');
  }

  private async sendSingleRequest<T>(
    params: Record<string, string | number | undefined>,
    mode: 'form' | 'multipart' | 'json' | 'get',
    timeoutMs: number
  ): Promise<{ data: T; rawText: string; latencyMs: number; httpStatus: number }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();

    const baseHeaders: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Cache-Control': 'no-cache',
    };

    try {
      let targetUrl = await assertUrlSafeForOutboundFetch(this.apiUrl, this.allowLocalhostForTests);
      let method: 'POST' | 'GET' = 'POST';
      let body: string | FormData | undefined;

      if (mode === 'form') {
        const form = new URLSearchParams();
        form.set('key', this.apiKey);
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) {
            form.set(k, String(v));
          }
        }
        baseHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
        body = form.toString();
      } else if (mode === 'multipart') {
        const fd = new FormData();
        fd.append('key', this.apiKey);
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) {
            fd.append(k, String(v));
          }
        }
        body = fd;
      } else if (mode === 'json') {
        const jsonObj: Record<string, string | number> = { key: this.apiKey };
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) {
            jsonObj[k] = v;
          }
        }
        baseHeaders['Content-Type'] = 'application/json';
        body = JSON.stringify(jsonObj);
      } else {
        method = 'GET';
        const u = new URL(targetUrl);
        u.searchParams.set('key', this.apiKey);
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) {
            u.searchParams.set(k, String(v));
          }
        }
        targetUrl = u.toString();
      }

      const response = await this.fetchWithSafeRedirects(targetUrl, {
        method,
        headers: baseHeaders,
        body,
        signal: controller.signal,
      });

      const latencyMs = Date.now() - started;
      const text = await response.text();
      const contentType = response.headers.get('content-type') || '';

      const jsonCheck = parseProviderJson(text, response.status, contentType);
      if (!jsonCheck.ok) {
        if (response.status === 504 || response.status === 408 || response.status === 524) {
          throw new UpstreamTimeoutError(`Provider gateway timed out (HTTP ${response.status}).`);
        }
        if (jsonCheck.isHtml) {
          throw new UpstreamHtmlResponseError(jsonCheck.error, jsonCheck.isCloudflare, response.status);
        }
        const err = new Error(jsonCheck.error) as Error & { httpStatus?: number };
        err.httpStatus = response.status;
        throw err;
      }

      const parsed = jsonCheck.data;
      const apiErr = extractProviderError(parsed);

      if (!response.ok) {
        if (response.status === 504 || response.status === 408 || response.status === 524) {
          throw new UpstreamTimeoutError(`Provider gateway timed out (HTTP ${response.status}).`);
        }
        const err = new Error(apiErr || `Provider returned HTTP ${response.status}.`) as Error & {
          httpStatus?: number;
        };
        err.httpStatus = response.status;
        throw err;
      }

      if (apiErr) {
        const err = new Error(apiErr) as Error & { httpStatus?: number };
        err.httpStatus = response.status;
        throw err;
      }

      return {
        data: parsed as T,
        rawText: text.slice(0, 1000),
        latencyMs,
        httpStatus: response.status,
      };
    } catch (err) {
      if (err instanceof UpstreamTimeoutError || err instanceof UpstreamHtmlResponseError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new UpstreamTimeoutError(`Upstream provider API timed out after ${Math.round(timeoutMs / 1000)}s.`);
      }
      if (err instanceof Error && /ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|socket hang up/i.test(err.message)) {
        throw new UpstreamTimeoutError(`Upstream connection interrupted: ${err.message}`);
      }
      if (err instanceof Error && /fetch failed|ENOTFOUND|ECONNREFUSED|CERT_|SSL/i.test(err.message)) {
        throw new Error(`Could not connect to provider API (${err.message}). Verify the endpoint URL and SSL.`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  private async postAction<T>(
    params: Record<string, string | number | undefined>
  ): Promise<{ data: T; rawText: string; latencyMs: number }> {
    const actionName = String(params.action || '');
    const timeoutMs = actionName === 'services' ? 45000 : 20000;
    const isReadOnly = READ_ONLY_ACTIONS.has(actionName);

    const modes: Array<'form' | 'multipart' | 'json' | 'get'> = isReadOnly
      ? ['form', 'multipart', 'json', 'get']
      : ['form', 'multipart', 'json'];

    let lastErr: unknown;
    for (let idx = 0; idx < modes.length; idx += 1) {
      const mode = modes[idx];
      try {
        const res = await this.sendSingleRequest<T>(params, mode, timeoutMs);
        return { data: res.data, rawText: res.rawText, latencyMs: res.latencyMs };
      } catch (err) {
        lastErr = err;
        const isLast = idx === modes.length - 1;
        if (isLast) break;

        const isCf = err instanceof UpstreamHtmlResponseError && err.isCloudflare;
        const status =
          err instanceof UpstreamHtmlResponseError
            ? err.httpStatus
            : ((err as { httpStatus?: number })?.httpStatus ?? 0);
        const msg = err instanceof Error ? err.message : '';

        // If a webpage HTML (200 OK landing/login page) came back, switching content-type won't turn /login into /api/v2
        if (err instanceof UpstreamHtmlResponseError && status < 400) {
          throw err;
        }
        if (!shouldRetryAlternativeTransport(status, msg, isCf)) {
          throw err;
        }
      }
    }
    throw lastErr;
  }

  async getBalance(): Promise<UpstreamBalanceResult> {
    const { data, latencyMs } = await this.postAction<unknown>({
      action: 'balance',
    });
    return parseProviderBalanceResponse(data, latencyMs);
  }

  async getServices(): Promise<UpstreamServiceItem[]> {
    const { data } = await this.postAction<unknown>({
      action: 'services',
    });
    return parseProviderServicesResponse(data);
  }

  async createOrder(params: UpstreamCreateOrderParams): Promise<UpstreamCreateOrderResult> {
    const payload: Record<string, string | number | undefined> = {
      action: 'add',
      service: params.providerServiceId,
      link: params.link,
      quantity: params.quantity,
    };
    if (params.serviceType === 'Custom Comments' && params.comments) {
      payload.comments = params.comments;
    }
    if (params.serviceType === 'Drip-feed' && params.runs && params.interval) {
      payload.runs = params.runs;
      payload.interval = params.interval;
    }
    const { data, rawText, latencyMs } = await this.postAction<unknown>(payload);
    const order = parseProviderOrderCreateResponse(data);
    return { order, rawResponse: rawText, latencyMs };
  }

  async getOrderStatus(providerOrderId: string): Promise<UpstreamOrderStatusResult> {
    const { data } = await this.postAction<unknown>({
      action: 'status',
      order: providerOrderId,
    });
    return parseProviderOrderStatusRow(data);
  }

  async getOrdersStatusBatch(
    providerOrderIds: string[]
  ): Promise<Record<string, UpstreamOrderStatusResult>> {
    const ids = Array.from(new Set(providerOrderIds.filter(Boolean))).slice(0, 100);
    if (ids.length === 0) return {};
    if (ids.length === 1) {
      const single = await this.getOrderStatus(ids[0]);
      return { [ids[0]]: single };
    }

    const { data } = await this.postAction<unknown>({
      action: 'status',
      orders: ids.join(','),
    });
    return parseProviderBatchStatusResponse(data, ids);
  }

  async refillOrder(providerOrderId: string): Promise<{ refill: string | boolean }> {
    const { data } = await this.postAction<{ refill?: unknown }>({
      action: 'refill',
      order: providerOrderId,
    });
    const raw = data && typeof data === 'object' ? (data as { refill?: unknown }).refill : undefined;
    if (typeof raw === 'boolean') return { refill: raw };
    if (raw === undefined || raw === null) return { refill: true };
    if (raw === 1 || raw === '1' || raw === 'true') return { refill: true };
    if (raw === 0 || raw === '0' || raw === 'false') return { refill: false };
    return { refill: String(raw) };
  }

  async cancelOrder(providerOrderId: string): Promise<{ cancel: boolean }> {
    const { data } = await this.postAction<{ cancel?: unknown }>({
      action: 'cancel',
      order: providerOrderId,
    });
    const raw = data && typeof data === 'object' ? (data as { cancel?: unknown }).cancel : undefined;
    return { cancel: raw === undefined ? true : parseBooleanFlag(raw) };
  }
}

function buildProbeCandidateUrls(normalizedUrl: string): string[] {
  const parsed = new URL(normalizedUrl);
  const candidates: string[] = [];
  const seen = new Set<string>([normalizedUrl]);

  const add = (url: string) => {
    if (!seen.has(url)) {
      seen.add(url);
      candidates.push(url);
    }
  };

  if (parsed.pathname.length > 1) {
    if (parsed.pathname.endsWith('/')) {
      add(`${parsed.origin}${parsed.pathname.slice(0, -1)}`);
    } else {
      add(`${parsed.origin}${parsed.pathname}/`);
    }
  }

  for (const candidatePath of ['/api/v2', '/api/v1', '/api', '/v2/api', '/api/v2/']) {
    add(`${parsed.origin}${candidatePath}`);
  }

  return candidates.slice(0, 6);
}

function isWorthProbingEndpoint(err: unknown): boolean {
  if (err instanceof UpstreamHtmlResponseError) {
    return !err.isCloudflare;
  }
  const status = (err as { httpStatus?: number })?.httpStatus ?? 0;
  const msg = err instanceof Error ? err.message : '';
  if (KEY_AUTH_REJECT_PATTERN.test(msg)) return false;
  if (status === 404 || status === 405 || status === 406) return true;
  return /non-JSON response|empty response|not found|404/i.test(msg);
}

export async function testBalanceWithEndpointProbe(
  apiUrl: string,
  apiKey: string,
  options?: AdapterOptions
): Promise<UpstreamBalanceResult & { resolvedApiUrl: string; suggestedApiUrl?: string }> {
  const norm = normalizeProviderUrl(apiUrl, options);
  if (!norm.ok || !norm.url) {
    throw new Error(norm.error || 'Invalid provider API URL.');
  }

  const primaryAdapter = new SmmV2Adapter(norm.url, apiKey, options);
  try {
    const bal = await primaryAdapter.getBalance();
    return { ...bal, resolvedApiUrl: norm.url };
  } catch (err) {
    if (err instanceof UpstreamHtmlResponseError && err.isCloudflare) {
      throw new Error(
        "Blocked by the provider's Cloudflare/WAF protection. Ask the provider to whitelist your server IP or disable Bot Fight Mode on their /api/v2 endpoint."
      );
    }

    if (isWorthProbingEndpoint(err)) {
      const candidates = buildProbeCandidateUrls(norm.url);
      let discoveredKeyRejection: { url: string; reason: string } | null = null;
      let discoveredCloudflare = false;

      for (const candidateUrl of candidates) {
        try {
          const candidateAdapter = new SmmV2Adapter(candidateUrl, apiKey, options);
          const bal = await candidateAdapter.getBalance();
          return {
            ...bal,
            resolvedApiUrl: candidateUrl,
            suggestedApiUrl: candidateUrl,
          };
        } catch (probeErr) {
          if (probeErr instanceof UpstreamHtmlResponseError && probeErr.isCloudflare) {
            discoveredCloudflare = true;
            continue;
          }
          const probeMsg = probeErr instanceof Error ? probeErr.message : '';
          if (KEY_AUTH_REJECT_PATTERN.test(probeMsg)) {
            discoveredKeyRejection = { url: candidateUrl, reason: probeMsg };
            break;
          }
        }
      }

      if (discoveredKeyRejection) {
        throw new Error(
          `Found API endpoint (${discoveredKeyRejection.url}), but the provider rejected your API key: ${discoveredKeyRejection.reason}`
        );
      }
      if (discoveredCloudflare) {
        throw new Error(
          "Blocked by the provider's Cloudflare/WAF protection on their API endpoint. Ask the provider to whitelist your server IP or disable Bot Fight Mode on /api/v2."
        );
      }
    }
    throw err;
  }
}

export function createProviderAdapter(
  format: 'smm_v2',
  apiUrl: string,
  apiKey: string,
  options?: AdapterOptions
): ProviderAdapter {
  if (format === 'smm_v2') {
    return new SmmV2Adapter(apiUrl, apiKey, options);
  }
  throw new Error(`Unsupported provider adapter format: ${String(format)}`);
}
