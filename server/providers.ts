import {
  AXDOMAINS_PARENT_ZONES,
  usdToPennies,
  type DnsRecordType,
  type PurchasableRegistrar,
  type RegistrantContactInput,
} from '../src/utils/domainValidation.ts';
import { getDataDir } from './db.ts';

export interface CloudflareZoneInfo {
  id: string;
  name: string;
  status: string;
  name_servers: string[];
}

export interface CloudflareDnsRecord {
  id: string;
  type: DnsRecordType;
  name: string;
  content: string;
  ttl: number;
  priority?: number;
  proxied?: boolean;
}

export interface InfrastructureStatus {
  cloudflare: {
    configured: boolean;
    tokenVerified: boolean;
    accountConfigured: boolean;
    activeParentZones: Array<{ zone: string; zoneId: string; status: string; nameservers: string[] }>;
    missingParentZones: string[];
    error?: string;
  };
  hostinger: {
    configured: boolean;
    missingVariables: string[];
  };
  registrar: {
    configured: boolean;
    provider: string | null;
    supportedProviders: PurchasableRegistrar[];
    missingVariables: string[];
  };
  billing: {
    configured: boolean;
    webhookConfigured: boolean;
    provider: string;
    missingVariables: string[];
  };
  hostingEdge: {
    configured: boolean;
    edgeIp: string | null;
    edgeCname: string | null;
    missingVariables: string[];
  };
  storage: {
    dataDir: string;
    isPersistentMountConfigured: boolean;
  };
}

function getZoneMapFromEnv(): Record<string, string> {
  const raw = process.env.CLOUDFLARE_ZONE_IDS;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        result[k.toLowerCase()] = v.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

async function cfRequest<T>(
  endpoint: string,
  init?: RequestInit,
): Promise<{ ok: boolean; result?: T; errors?: Array<{ message: string }> }> {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!token) {
    return { ok: false, errors: [{ message: 'CLOUDFLARE_API_TOKEN is not configured.' }] };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4${endpoint}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = (await res.json()) as {
      success?: boolean;
      result?: T;
      errors?: Array<{ message: string }>;
    };
    return {
      ok: Boolean(res.ok && data.success),
      result: data.result,
      errors: data.errors,
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      errors: [{ message: err instanceof Error ? err.message : 'Cloudflare API request failed' }],
    };
  }
}

export async function findCloudflareZone(zoneName: string): Promise<CloudflareZoneInfo | null> {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!token) return null;

  const zoneMap = getZoneMapFromEnv();
  const mappedId = zoneMap[zoneName.toLowerCase()];
  if (mappedId) {
    const res = await cfRequest<CloudflareZoneInfo>(`/zones/${encodeURIComponent(mappedId)}`);
    if (res.ok && res.result) return res.result;
  }

  const listRes = await cfRequest<CloudflareZoneInfo[]>(
    `/zones?name=${encodeURIComponent(zoneName)}&per_page=1`,
  );
  if (listRes.ok && Array.isArray(listRes.result) && listRes.result.length > 0) {
    return listRes.result[0];
  }
  return null;
}

export async function createCloudflareZone(
  fqdn: string,
): Promise<{ ok: boolean; zone?: CloudflareZoneInfo; error?: string }> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!accountId) {
    return {
      ok: false,
      error: 'CLOUDFLARE_ACCOUNT_ID is required to provision new Cloudflare DNS zones.',
    };
  }
  const res = await cfRequest<CloudflareZoneInfo>('/zones', {
    method: 'POST',
    body: JSON.stringify({
      name: fqdn,
      account: { id: accountId },
      jump_start: true,
      type: 'full',
    }),
  });
  if (!res.ok || !res.result) {
    return { ok: false, error: res.errors?.[0]?.message ?? 'Failed to create Cloudflare zone.' };
  }
  return { ok: true, zone: res.result };
}

export async function deleteCloudflareZone(
  zoneId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!zoneId) return { ok: true };
  const res = await cfRequest<{ id: string }>(`/zones/${encodeURIComponent(zoneId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    return { ok: false, error: res.errors?.[0]?.message ?? 'Failed to delete Cloudflare zone.' };
  }
  return { ok: true };
}

export async function listCloudflareDnsRecords(
  zoneId: string,
  fqdn?: string,
): Promise<{ ok: boolean; records: CloudflareDnsRecord[]; error?: string }> {
  const query = fqdn ? `?name=${encodeURIComponent(fqdn)}&per_page=100` : '?per_page=100';
  const res = await cfRequest<CloudflareDnsRecord[]>(
    `/zones/${encodeURIComponent(zoneId)}/dns_records${query}`,
  );
  if (!res.ok || !Array.isArray(res.result)) {
    return {
      ok: false,
      records: [],
      error: res.errors?.[0]?.message ?? 'Unable to list Cloudflare DNS records.',
    };
  }
  return { ok: true, records: res.result };
}

export async function createCloudflareDnsRecord(
  zoneId: string,
  payload: {
    type: DnsRecordType;
    name: string;
    content: string;
    ttl: number;
    priority?: number;
    proxied?: boolean;
  },
): Promise<{ ok: boolean; record?: CloudflareDnsRecord; error?: string }> {
  const body: Record<string, unknown> = {
    type: payload.type,
    name: payload.name,
    content: payload.content,
    ttl: payload.ttl,
  };
  if (payload.type === 'MX') {
    body.priority = payload.priority ?? 10;
  }
  if (payload.type === 'A' || payload.type === 'AAAA' || payload.type === 'CNAME') {
    body.proxied = Boolean(payload.proxied);
  }

  const res = await cfRequest<CloudflareDnsRecord>(
    `/zones/${encodeURIComponent(zoneId)}/dns_records`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
  if (!res.ok || !res.result) {
    return {
      ok: false,
      error: res.errors?.[0]?.message ?? 'Cloudflare rejected DNS record creation.',
    };
  }
  return { ok: true, record: res.result };
}

export async function deleteCloudflareDnsRecord(
  zoneId: string,
  recordId: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await cfRequest<{ id: string }>(
    `/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(recordId)}`,
    {
      method: 'DELETE',
    },
  );
  if (!res.ok) {
    return {
      ok: false,
      error: res.errors?.[0]?.message ?? 'Failed to delete Cloudflare DNS record.',
    };
  }
  return { ok: true };
}

export interface CloudflareZoneEdgeSettings {
  sslMode: 'off' | 'flexible' | 'full' | 'strict';
  alwaysUseHttps: boolean;
  autoHttpsRewrites: boolean;
  securityLevel: 'essentially_off' | 'low' | 'medium' | 'high' | 'under_attack';
  browserIntegrityCheck: boolean;
}

export async function getCloudflareZoneSettings(zoneId: string): Promise<{
  ok: boolean;
  settings?: CloudflareZoneEdgeSettings;
  error?: string;
}> {
  const [sslRes, httpsRes, rewritesRes, secRes, browserRes] = await Promise.all([
    cfRequest<{ value: CloudflareZoneEdgeSettings['sslMode'] }>(
      `/zones/${encodeURIComponent(zoneId)}/settings/ssl`,
    ),
    cfRequest<{ value: 'on' | 'off' }>(
      `/zones/${encodeURIComponent(zoneId)}/settings/always_use_https`,
    ),
    cfRequest<{ value: 'on' | 'off' }>(
      `/zones/${encodeURIComponent(zoneId)}/settings/automatic_https_rewrites`,
    ),
    cfRequest<{ value: CloudflareZoneEdgeSettings['securityLevel'] }>(
      `/zones/${encodeURIComponent(zoneId)}/settings/security_level`,
    ),
    cfRequest<{ value: 'on' | 'off' }>(
      `/zones/${encodeURIComponent(zoneId)}/settings/browser_check`,
    ),
  ]);

  if (!sslRes.ok || !sslRes.result) {
    return {
      ok: false,
      error: sslRes.errors?.[0]?.message ?? 'Failed to retrieve Cloudflare zone edge settings.',
    };
  }

  return {
    ok: true,
    settings: {
      sslMode: sslRes.result.value ?? 'full',
      alwaysUseHttps: httpsRes.result?.value === 'on',
      autoHttpsRewrites: rewritesRes.result?.value === 'on',
      securityLevel: secRes.result?.value ?? 'medium',
      browserIntegrityCheck: browserRes.result?.value === 'on',
    },
  };
}

export async function updateCloudflareZoneSettings(
  zoneId: string,
  patch: Partial<CloudflareZoneEdgeSettings>,
): Promise<{ ok: boolean; error?: string }> {
  const requests: Array<Promise<{ ok: boolean; errors?: Array<{ message: string }> }>> = [];
  if (patch.sslMode) {
    requests.push(
      cfRequest(`/zones/${encodeURIComponent(zoneId)}/settings/ssl`, {
        method: 'PATCH',
        body: JSON.stringify({ value: patch.sslMode }),
      }),
    );
  }
  if (typeof patch.alwaysUseHttps === 'boolean') {
    requests.push(
      cfRequest(`/zones/${encodeURIComponent(zoneId)}/settings/always_use_https`, {
        method: 'PATCH',
        body: JSON.stringify({ value: patch.alwaysUseHttps ? 'on' : 'off' }),
      }),
    );
  }
  if (typeof patch.autoHttpsRewrites === 'boolean') {
    requests.push(
      cfRequest(`/zones/${encodeURIComponent(zoneId)}/settings/automatic_https_rewrites`, {
        method: 'PATCH',
        body: JSON.stringify({ value: patch.autoHttpsRewrites ? 'on' : 'off' }),
      }),
    );
  }
  if (patch.securityLevel) {
    requests.push(
      cfRequest(`/zones/${encodeURIComponent(zoneId)}/settings/security_level`, {
        method: 'PATCH',
        body: JSON.stringify({ value: patch.securityLevel }),
      }),
    );
  }
  if (typeof patch.browserIntegrityCheck === 'boolean') {
    requests.push(
      cfRequest(`/zones/${encodeURIComponent(zoneId)}/settings/browser_check`, {
        method: 'PATCH',
        body: JSON.stringify({ value: patch.browserIntegrityCheck ? 'on' : 'off' }),
      }),
    );
  }

  const results = await Promise.all(requests);
  const failed = results.find((r) => !r.ok);
  if (failed) {
    return {
      ok: false,
      error: failed.errors?.[0]?.message ?? 'Cloudflare rejected zone setting update.',
    };
  }
  return { ok: true };
}

export async function purgeCloudflareZoneCache(
  zoneId: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await cfRequest<{ id: string }>(
    `/zones/${encodeURIComponent(zoneId)}/purge_cache`,
    {
      method: 'POST',
      body: JSON.stringify({ purge_everything: true }),
    },
  );
  if (!res.ok) {
    return {
      ok: false,
      error: res.errors?.[0]?.message ?? 'Cloudflare cache purge failed.',
    };
  }
  return { ok: true };
}

// ============================================================================
// Hostinger Domains & Billing API (https://developers.hostinger.com)
// ============================================================================

interface HostingerCatalogPriceItem {
  id: string;
  name?: string;
  currency: string;
  price: number; // cents
  first_period_price?: number; // cents
  period: number;
  period_unit: string;
  type?: string;
}

interface HostingerCatalogItem {
  id: string;
  name: string;
  category: string;
  metadata?: { tld?: string; domain_tld?: string };
  prices?: HostingerCatalogPriceItem[];
}

let cachedHostingerCatalog: { fetchedAt: number; items: HostingerCatalogItem[] } | null = null;

async function fetchHostingerCatalogItems(): Promise<{
  ok: boolean;
  items: HostingerCatalogItem[];
  error?: string;
}> {
  const token = process.env.HOSTINGER_API_TOKEN?.trim();
  if (!token) {
    return { ok: false, items: [], error: 'HOSTINGER_API_TOKEN is not configured.' };
  }
  if (cachedHostingerCatalog && Date.now() - cachedHostingerCatalog.fetchedAt < 5 * 60 * 1000) {
    return { ok: true, items: cachedHostingerCatalog.items };
  }
  try {
    const res = await fetch('https://developers.hostinger.com/api/billing/v1/catalog?category=DOMAINS', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      return { ok: false, items: [], error: `Hostinger catalog API returned HTTP ${res.status}.` };
    }
    const raw = (await res.json()) as HostingerCatalogItem[] | { data?: HostingerCatalogItem[] };
    const items = Array.isArray(raw) ? raw : Array.isArray(raw.data) ? raw.data : [];
    cachedHostingerCatalog = { fetchedAt: Date.now(), items };
    return { ok: true, items };
  } catch (err) {
    return {
      ok: false,
      items: [],
      error: err instanceof Error ? err.message : 'Hostinger catalog fetch failed.',
    };
  }
}

export async function resolveHostingerCatalogItem(params: {
  tld: string;
  years?: number;
  type?: 'REGISTRATION' | 'RENEWAL';
}): Promise<{
  ok: boolean;
  itemId?: string;
  priceUsd?: number;
  renewUsd?: number;
  error?: string;
}> {
  const cleanTld = params.tld.trim().toLowerCase().replace(/^\./, '');
  const years = Math.max(1, Math.min(10, Math.floor(params.years ?? 1)));
  const catalogRes = await fetchHostingerCatalogItems();
  if (!catalogRes.ok) {
    return { ok: false, error: catalogRes.error };
  }

  const matchesTld = (item: HostingerCatalogItem): boolean => {
    const metaTld = (item.metadata?.tld || item.metadata?.domain_tld || '').toLowerCase().replace(/^\./, '');
    if (metaTld === cleanTld) return true;
    const idLower = item.id.toLowerCase();
    const nameLower = item.name.toLowerCase();
    return (
      idLower.includes(`-${cleanTld}`) ||
      idLower.endsWith(`.${cleanTld}`) ||
      nameLower.includes(`.${cleanTld}`)
    );
  };

  const candidates = catalogRes.items.filter(matchesTld);
  for (const item of candidates) {
    const prices = item.prices ?? [];
    const periodMatch = prices.find(
      (p) =>
        p.period_unit?.toUpperCase() === 'YEAR' &&
        p.period === years &&
        (!params.type || !p.type || p.type.toUpperCase() === params.type),
    );
    if (periodMatch && periodMatch.id) {
      const registerCents = periodMatch.first_period_price ?? periodMatch.price;
      const renewEntry = prices.find(
        (p) => p.period_unit?.toUpperCase() === 'YEAR' && p.period === 1 && p.type?.toUpperCase() === 'RENEWAL',
      );
      return {
        ok: true,
        itemId: periodMatch.id,
        priceUsd: Number((registerCents / 100).toFixed(2)),
        renewUsd: Number(((renewEntry?.price ?? periodMatch.price) / 100).toFixed(2)),
      };
    }

    // Some Hostinger catalog entries have 1-year price and multiply per period
    const singleYear = prices.find(
      (p) => p.period_unit?.toUpperCase() === 'YEAR' && p.period === 1,
    );
    if (singleYear && singleYear.id && years === 1) {
      const registerCents = singleYear.first_period_price ?? singleYear.price;
      return {
        ok: true,
        itemId: singleYear.id,
        priceUsd: Number((registerCents / 100).toFixed(2)),
        renewUsd: Number((singleYear.price / 100).toFixed(2)),
      };
    }
  }

  return {
    ok: false,
    error: `Hostinger catalog has no active item_id for .${cleanTld} (${years} year${years > 1 ? 's' : ''}).`,
  };
}

async function getHostingerDefaultPaymentMethodId(token: string): Promise<number | undefined> {
  try {
    const res = await fetch('https://developers.hostinger.com/api/billing/v1/payment-methods', {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) return undefined;
    const raw = (await res.json()) as Array<{ id: number; is_default?: boolean }> | { data?: Array<{ id: number; is_default?: boolean }> };
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.data) ? raw.data : [];
    const preferred = list.find((m) => m.is_default) ?? list[0];
    return preferred?.id;
  } catch {
    return undefined;
  }
}

async function createHostingerWhoisProfile(params: {
  token: string;
  tld: string;
  contact: RegistrantContactInput;
}): Promise<{ ok: boolean; whoisId?: number; error?: string }> {
  const cleanTld = params.tld.trim().toLowerCase().replace(/^\./, '');
  const whoisDetails: Record<string, string> = {
    first_name: params.contact.firstName,
    last_name: params.contact.lastName,
    email: params.contact.email,
    phone: params.contact.phone,
    address: params.contact.address,
    city: params.contact.city,
    state: params.contact.state,
    zip: params.contact.postalCode,
  };
  if (params.contact.organization) {
    whoisDetails.organization_name = params.contact.organization;
  }

  try {
    const res = await fetch('https://developers.hostinger.com/api/domains/v1/whois', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        tld: cleanTld,
        country: params.contact.country,
        entity_type: params.contact.organization ? 'organization' : 'individual',
        whois_details: whoisDetails,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      id?: number;
      message?: string;
      errors?: Record<string, string[]>;
    };
    if (!res.ok || typeof body.id !== 'number') {
      const fieldErrors = body.errors
        ? Object.entries(body.errors)
            .map(([k, msgs]) => `${k}: ${Array.isArray(msgs) ? msgs.join(', ') : String(msgs)}`)
            .join('; ')
        : '';
      return {
        ok: false,
        error:
          fieldErrors ||
          body.message ||
          `Hostinger WHOIS contact profile rejected (HTTP ${res.status}).`,
      };
    }
    return { ok: true, whoisId: body.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Hostinger WHOIS contact creation failed.',
    };
  }
}

export async function checkHostingerDomainAvailability(fqdn: string): Promise<{
  queried: boolean;
  available?: boolean;
  restriction?: string;
  error?: string;
}> {
  const token = process.env.HOSTINGER_API_TOKEN?.trim();
  if (!token) return { queried: false };
  const parts = fqdn.split('.');
  const domain = parts[0];
  const tld = parts.slice(1).join('.');
  try {
    const res = await fetch('https://developers.hostinger.com/api/domains/v1/availability', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ domain, tlds: [tld] }),
    });
    if (!res.ok) return { queried: false, error: `Hostinger API returned HTTP ${res.status}` };
    const data = (await res.json()) as Array<{
      domain?: string;
      is_available?: boolean;
      restriction?: string | null;
    }>;
    const match = Array.isArray(data) ? data.find((d) => d.domain?.toLowerCase() === fqdn) : undefined;
    if (match && typeof match.is_available === 'boolean') {
      return {
        queried: true,
        available: match.is_available,
        restriction: match.restriction ?? undefined,
      };
    }
    return { queried: false };
  } catch (err) {
    return {
      queried: false,
      error: err instanceof Error ? err.message : 'Hostinger availability check failed',
    };
  }
}

// ============================================================================
// Porkbun JSON API v3 (https://api.porkbun.com/api/json/v3)
// ============================================================================

interface PorkbunPricingMap {
  [tld: string]: {
    registration?: string;
    renewal?: string;
    transfer?: string;
  };
}

let cachedPorkbunPricing: { fetchedAt: number; pricing: PorkbunPricingMap } | null = null;

export async function checkPorkbunCredentials(): Promise<{ ok: boolean; error?: string }> {
  const apikey = process.env.PORKBUN_API_KEY?.trim();
  const secretapikey = process.env.PORKBUN_SECRET_API_KEY?.trim();
  if (!apikey || !secretapikey) {
    return { ok: false, error: 'PORKBUN_API_KEY and PORKBUN_SECRET_API_KEY are required.' };
  }
  try {
    const res = await fetch('https://api.porkbun.com/api/json/v3/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apikey, secretapikey }),
    });
    const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string };
    if (!res.ok || body.status !== 'SUCCESS') {
      return { ok: false, error: body.message ?? `Porkbun auth check failed (HTTP ${res.status}).` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Porkbun ping request failed.' };
  }
}

export async function getPorkbunPricing(): Promise<{
  ok: boolean;
  pricing: PorkbunPricingMap;
  error?: string;
}> {
  if (cachedPorkbunPricing && Date.now() - cachedPorkbunPricing.fetchedAt < 5 * 60 * 1000) {
    return { ok: true, pricing: cachedPorkbunPricing.pricing };
  }
  try {
    const res = await fetch('https://api.porkbun.com/api/json/v3/pricing/get', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const body = (await res.json().catch(() => ({}))) as {
      status?: string;
      pricing?: PorkbunPricingMap;
      message?: string;
    };
    if (!res.ok || body.status !== 'SUCCESS' || !body.pricing) {
      return {
        ok: false,
        pricing: {},
        error: body.message ?? `Porkbun pricing returned HTTP ${res.status}`,
      };
    }
    cachedPorkbunPricing = { fetchedAt: Date.now(), pricing: body.pricing };
    return { ok: true, pricing: body.pricing };
  } catch (err) {
    return {
      ok: false,
      pricing: {},
      error: err instanceof Error ? err.message : 'Porkbun pricing lookup failed.',
    };
  }
}

export async function checkPorkbunDomainAvailability(fqdn: string): Promise<{
  queried: boolean;
  available?: boolean;
  priceUsd?: number;
  renewUsd?: number;
  pennies?: number;
  error?: string;
}> {
  const apikey = process.env.PORKBUN_API_KEY?.trim();
  const secretapikey = process.env.PORKBUN_SECRET_API_KEY?.trim();
  if (!apikey || !secretapikey) {
    return { queried: false };
  }
  try {
    const res = await fetch(
      `https://api.porkbun.com/api/json/v3/domain/checkDomain/${encodeURIComponent(fqdn)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apikey, secretapikey }),
      },
    );
    const body = (await res.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      response?: {
        avail?: 'yes' | 'no';
        price?: string;
        regularPrice?: string;
        additional?: {
          renewal?: { price?: string };
        };
      };
    };
    if (!res.ok || body.status !== 'SUCCESS' || !body.response) {
      return {
        queried: false,
        error: body.message ?? `Porkbun availability returned HTTP ${res.status}`,
      };
    }
    const priceUsd = Number(body.response.price ?? body.response.regularPrice ?? 0);
    const renewUsd = Number(
      body.response.additional?.renewal?.price ?? body.response.regularPrice ?? priceUsd,
    );
    return {
      queried: true,
      available: body.response.avail === 'yes',
      priceUsd: Number.isFinite(priceUsd) ? priceUsd : undefined,
      renewUsd: Number.isFinite(renewUsd) ? renewUsd : undefined,
      pennies: Number.isFinite(priceUsd) && priceUsd > 0 ? usdToPennies(priceUsd) : undefined,
    };
  } catch (err) {
    return {
      queried: false,
      error: err instanceof Error ? err.message : 'Porkbun domain check failed.',
    };
  }
}

// ============================================================================
// Unified Live Availability & Pricing (#8 & #9)
// ============================================================================

export interface LiveRegistrarQuote {
  registrarQueried: boolean;
  source: 'hostinger' | 'porkbun' | 'rdap_dns' | 'none';
  available: boolean | null;
  liveRegisterUsd?: number;
  liveRenewUsd?: number;
  itemId?: string;
  error?: string;
}

export async function queryLiveRegistrarAvailabilityAndPrice(params: {
  fqdn: string;
  preferredProvider?: PurchasableRegistrar;
  years?: number;
}): Promise<LiveRegistrarQuote> {
  const fqdn = params.fqdn.toLowerCase();
  const tld = fqdn.split('.').slice(1).join('.');
  const years = Math.max(1, Math.min(10, Math.floor(params.years ?? 1)));

  const hasHostinger = Boolean(process.env.HOSTINGER_API_TOKEN?.trim());
  const hasPorkbun = Boolean(
    process.env.PORKBUN_API_KEY?.trim() && process.env.PORKBUN_SECRET_API_KEY?.trim(),
  );

  const targetProvider =
    params.preferredProvider ??
    (process.env.REGISTRAR_PROVIDER?.trim().toLowerCase() === 'porkbun'
      ? 'porkbun'
      : hasHostinger
        ? 'hostinger'
        : hasPorkbun
          ? 'porkbun'
          : undefined);

  if (targetProvider === 'porkbun' && hasPorkbun) {
    const [avail, pricing] = await Promise.all([
      checkPorkbunDomainAvailability(fqdn),
      getPorkbunPricing(),
    ]);
    const tldPrice = pricing.pricing[tld];
    const registerUsd = avail.priceUsd ?? (tldPrice?.registration ? Number(tldPrice.registration) : undefined);
    const renewUsd = avail.renewUsd ?? (tldPrice?.renewal ? Number(tldPrice.renewal) : registerUsd);
    if (avail.queried) {
      return {
        registrarQueried: true,
        source: 'porkbun',
        available: Boolean(avail.available),
        liveRegisterUsd: registerUsd,
        liveRenewUsd: renewUsd,
        error: avail.error,
      };
    }
    return {
      registrarQueried: false,
      source: 'porkbun',
      available: null,
      liveRegisterUsd: registerUsd,
      liveRenewUsd: renewUsd,
      error: avail.error,
    };
  }

  if (targetProvider === 'hostinger' && hasHostinger) {
    const [avail, catalogItem] = await Promise.all([
      checkHostingerDomainAvailability(fqdn),
      resolveHostingerCatalogItem({ tld, years, type: 'REGISTRATION' }),
    ]);
    if (avail.queried) {
      return {
        registrarQueried: true,
        source: 'hostinger',
        available: Boolean(avail.available),
        liveRegisterUsd: catalogItem.priceUsd,
        liveRenewUsd: catalogItem.renewUsd,
        itemId: catalogItem.itemId,
        error: avail.restriction || avail.error,
      };
    }
    return {
      registrarQueried: false,
      source: 'hostinger',
      available: null,
      liveRegisterUsd: catalogItem.priceUsd,
      liveRenewUsd: catalogItem.renewUsd,
      itemId: catalogItem.itemId,
      error: avail.error,
    };
  }

  // Try public Porkbun pricing feed (requires no auth) for live wholesale pricing visibility if needed
  const publicPorkbunPricing = await getPorkbunPricing();
  const pbTld = publicPorkbunPricing.pricing[tld];
  return {
    registrarQueried: false,
    source: 'rdap_dns',
    available: null,
    liveRegisterUsd: pbTld?.registration ? Number(pbTld.registration) : undefined,
    liveRenewUsd: pbTld?.renewal ? Number(pbTld.renewal) : undefined,
  };
}

// ============================================================================
// Infrastructure Readiness Status
// ============================================================================

export async function getInfrastructureStatus(): Promise<InfrastructureStatus> {
  const cfToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const cfAccount = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const hostingerToken = process.env.HOSTINGER_API_TOKEN?.trim();
  const pbKey = process.env.PORKBUN_API_KEY?.trim();
  const pbSecret = process.env.PORKBUN_SECRET_API_KEY?.trim();

  const rawEnvProvider = process.env.REGISTRAR_PROVIDER?.trim().toLowerCase();
  const registrarProvider =
    rawEnvProvider === 'hostinger' || rawEnvProvider === 'porkbun'
      ? rawEnvProvider
      : hostingerToken
        ? 'hostinger'
        : pbKey && pbSecret
          ? 'porkbun'
          : rawEnvProvider || null;

  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const edgeIp = process.env.HOSTING_EDGE_IP?.trim() || null;
  const edgeCname = process.env.HOSTING_EDGE_CNAME?.trim() || null;
  const dataDir = getDataDir();

  let tokenVerified = false;
  let cfError: string | undefined;
  const activeParentZones: Array<{
    zone: string;
    zoneId: string;
    status: string;
    nameservers: string[];
  }> = [];
  const missingParentZones: string[] = [];

  if (cfToken) {
    const verifyRes = await cfRequest<{ status: string }>('/user/tokens/verify');
    tokenVerified = Boolean(verifyRes.ok && verifyRes.result?.status === 'active');
    if (!tokenVerified) {
      cfError = verifyRes.errors?.[0]?.message ?? 'Cloudflare token could not be verified.';
    } else {
      const checks = await Promise.all(
        AXDOMAINS_PARENT_ZONES.map(async (zone) => ({ zone, info: await findCloudflareZone(zone) })),
      );
      for (const item of checks) {
        if (item.info) {
          activeParentZones.push({
            zone: item.zone,
            zoneId: item.info.id,
            status: item.info.status,
            nameservers: item.info.name_servers,
          });
        } else {
          missingParentZones.push(item.zone);
        }
      }
    }
  } else {
    missingParentZones.push(...AXDOMAINS_PARENT_ZONES);
  }

  const missingRegistrarVars: string[] = [];
  let registrarConfigured = false;
  if (!registrarProvider) {
    missingRegistrarVars.push(
      'REGISTRAR_PROVIDER',
      'HOSTINGER_API_TOKEN or PORKBUN_API_KEY/PORKBUN_SECRET_API_KEY',
    );
  } else if (registrarProvider === 'hostinger') {
    if (!hostingerToken) missingRegistrarVars.push('HOSTINGER_API_TOKEN');
    registrarConfigured = missingRegistrarVars.length === 0;
  } else if (registrarProvider === 'porkbun') {
    if (!pbKey) missingRegistrarVars.push('PORKBUN_API_KEY');
    if (!pbSecret) missingRegistrarVars.push('PORKBUN_SECRET_API_KEY');
    registrarConfigured = missingRegistrarVars.length === 0;
  } else {
    missingRegistrarVars.push('REGISTRAR_PROVIDER (hostinger or porkbun)');
  }

  const billingMissing: string[] = [];
  if (!stripeKey) billingMissing.push('STRIPE_SECRET_KEY');
  if (!stripeWebhookSecret) billingMissing.push('STRIPE_WEBHOOK_SECRET');

  return {
    cloudflare: {
      configured: Boolean(cfToken),
      tokenVerified,
      accountConfigured: Boolean(cfAccount),
      activeParentZones,
      missingParentZones,
      error: cfError,
    },
    hostinger: {
      configured: Boolean(hostingerToken),
      missingVariables: hostingerToken ? [] : ['HOSTINGER_API_TOKEN'],
    },
    registrar: {
      configured: registrarConfigured,
      provider: registrarProvider,
      supportedProviders: ['hostinger', 'porkbun'],
      missingVariables: missingRegistrarVars,
    },
    billing: {
      configured: Boolean(stripeKey),
      webhookConfigured: Boolean(stripeWebhookSecret),
      provider: 'stripe',
      missingVariables: billingMissing,
    },
    hostingEdge: {
      configured: Boolean(edgeIp || edgeCname),
      edgeIp,
      edgeCname,
      missingVariables: edgeIp || edgeCname ? [] : ['HOSTING_EDGE_IP or HOSTING_EDGE_CNAME'],
    },
    storage: {
      dataDir,
      isPersistentMountConfigured: Boolean(
        process.env.AXDOMAINS_DATA_DIR?.trim() || process.env.PERSISTENT_DATA_DIR?.trim(),
      ),
    },
  };
}

// ============================================================================
// Stripe Checkout, Verification & Refunds
// ============================================================================

export async function createStripeCheckoutSession(params: {
  orderId: string;
  fqdn: string;
  years: number;
  totalUsd: number;
  customerEmail: string;
  appUrl: string;
  orderType?: 'register' | 'renew';
}): Promise<{ ok: boolean; sessionId?: string; checkoutUrl?: string; error?: string }> {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeKey) {
    return { ok: false, error: 'STRIPE_SECRET_KEY is not configured on the server.' };
  }

  const orderType = params.orderType ?? 'register';
  const unitAmountCents = Math.max(50, Math.round(params.totalUsd * 100));
  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('customer_email', params.customerEmail);
  form.set(
    'success_url',
    `${params.appUrl}/?checkout_session_id={CHECKOUT_SESSION_ID}&order_id=${encodeURIComponent(params.orderId)}&order_type=${encodeURIComponent(orderType)}`,
  );
  form.set(
    'cancel_url',
    `${params.appUrl}/?checkout_canceled=1&order_id=${encodeURIComponent(params.orderId)}`,
  );
  form.set('line_items[0][price_data][currency]', 'usd');
  form.set(
    'line_items[0][price_data][product_data][name]',
    `${params.fqdn} (${params.years} yr ${orderType === 'renew' ? 'renewal' : 'registration'})`,
  );
  form.set('line_items[0][price_data][unit_amount]', String(unitAmountCents));
  form.set('line_items[0][quantity]', '1');
  form.set('metadata[order_id]', params.orderId);
  form.set('metadata[fqdn]', params.fqdn);
  form.set('metadata[order_type]', orderType);

  try {
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    const data = (await res.json()) as { id?: string; url?: string; error?: { message?: string } };
    if (!res.ok || !data.id || !data.url) {
      return { ok: false, error: data.error?.message ?? `Stripe returned HTTP ${res.status}` };
    }
    return { ok: true, sessionId: data.id, checkoutUrl: data.url };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create Stripe Checkout session.',
    };
  }
}

export async function verifyStripePayment(
  paymentReference: string,
  expectedMinUsd: number,
): Promise<{
  verified: boolean;
  amountPaidUsd: number;
  paymentIntentId?: string;
  error?: string;
}> {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeKey) {
    return {
      verified: false,
      amountPaidUsd: 0,
      error: 'STRIPE_SECRET_KEY is not configured on the server.',
    };
  }

  const trimmed = paymentReference.trim();
  const endpoint = trimmed.startsWith('cs_')
    ? `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(trimmed)}`
    : `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(trimmed)}`;

  try {
    const res = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${stripeKey}` },
    });
    if (!res.ok) {
      return {
        verified: false,
        amountPaidUsd: 0,
        error: `Stripe verification returned HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as {
      id?: string;
      payment_status?: string;
      status?: string;
      amount_total?: number;
      amount_received?: number;
      payment_intent?: string | { id?: string } | null;
    };

    const isPaid = data.payment_status === 'paid' || data.status === 'succeeded';
    const cents = data.amount_total ?? data.amount_received ?? 0;
    const usd = cents / 100;
    const paymentIntentId =
      typeof data.payment_intent === 'string'
        ? data.payment_intent
        : data.payment_intent?.id || (trimmed.startsWith('pi_') ? trimmed : undefined);

    if (!isPaid || usd + 0.001 < expectedMinUsd) {
      return {
        verified: false,
        amountPaidUsd: usd,
        paymentIntentId,
        error: 'Payment has not settled for the required domain registration amount.',
      };
    }
    return { verified: true, amountPaidUsd: usd, paymentIntentId };
  } catch (err) {
    return {
      verified: false,
      amountPaidUsd: 0,
      error: err instanceof Error ? err.message : 'Stripe verification request failed.',
    };
  }
}

export async function refundStripePayment(params: {
  paymentIntentId: string;
  orderId: string;
  reason: string;
}): Promise<{ ok: boolean; refundId?: string; error?: string }> {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeKey) {
    return { ok: false, error: 'STRIPE_SECRET_KEY is missing; cannot issue Stripe refund.' };
  }
  if (!params.paymentIntentId) {
    return { ok: false, error: 'Missing Stripe payment_intent ID for automatic refund.' };
  }

  const form = new URLSearchParams();
  form.set('payment_intent', params.paymentIntentId);
  form.set('reason', 'requested_by_customer');
  form.set('metadata[order_id]', params.orderId);
  form.set('metadata[axdomains_reason]', params.reason.slice(0, 450));

  try {
    const res = await fetch('https://api.stripe.com/v1/refunds', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    const data = (await res.json()) as {
      id?: string;
      status?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.id) {
      return {
        ok: false,
        error: data.error?.message ?? `Stripe refund returned HTTP ${res.status}`,
      };
    }
    return { ok: true, refundId: data.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Stripe refund request failed.',
    };
  }
}

// ============================================================================
// Registrar Actions: Purchase (#1/#2/#3), Nameservers (#1/#2), Details (#10), Renew
// ============================================================================

export async function registerDomainWithRegistrar(params: {
  fqdn: string;
  years?: number;
  preferredProvider?: string;
  registrantContact: RegistrantContactInput;
}): Promise<{
  ok: boolean;
  provider: string;
  txId?: string;
  whoisProfileId?: number;
  error?: string;
}> {
  const rawProvider = (
    params.preferredProvider?.toLowerCase() ||
    process.env.REGISTRAR_PROVIDER?.trim().toLowerCase() ||
    (process.env.HOSTINGER_API_TOKEN ? 'hostinger' : '')
  );

  const years = Math.max(1, Math.min(10, Math.floor(params.years ?? 1)));
  const tld = params.fqdn.split('.').slice(1).join('.');

  if (rawProvider === 'hostinger') {
    const token = process.env.HOSTINGER_API_TOKEN?.trim();
    if (!token) {
      return {
        ok: false,
        provider: 'hostinger',
        error: 'HOSTINGER_API_TOKEN is required for Hostinger domain registration.',
      };
    }

    // 1. Resolve real catalog item_id from Hostinger Billing Catalog
    const catalogRes = await resolveHostingerCatalogItem({
      tld,
      years,
      type: 'REGISTRATION',
    });
    if (!catalogRes.ok || !catalogRes.itemId) {
      return {
        ok: false,
        provider: 'hostinger',
        error: catalogRes.error ?? `Unable to resolve Hostinger catalog item_id for .${tld}.`,
      };
    }

    // 2. Create verified ICANN WHOIS profile at Hostinger
    const whoisRes = await createHostingerWhoisProfile({
      token,
      tld,
      contact: params.registrantContact,
    });
    if (!whoisRes.ok || typeof whoisRes.whoisId !== 'number') {
      return {
        ok: false,
        provider: 'hostinger',
        error: whoisRes.error ?? 'Failed to create ICANN WHOIS contact profile on Hostinger.',
      };
    }

    // 3. Resolve payment method if present on Hostinger account
    const paymentMethodId = await getHostingerDefaultPaymentMethodId(token);

    // 4. Execute domain purchase with real contacts & catalog item_id
    const purchaseBody: Record<string, unknown> = {
      domain: params.fqdn,
      item_id: catalogRes.itemId,
      domain_contacts: {
        owner_id: whoisRes.whoisId,
        admin_id: whoisRes.whoisId,
        tech_id: whoisRes.whoisId,
        billing_id: whoisRes.whoisId,
      },
    };
    if (typeof paymentMethodId === 'number') {
      purchaseBody.payment_method_id = paymentMethodId;
    }

    const res = await fetch('https://developers.hostinger.com/api/domains/v1/portfolio', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(purchaseBody),
    });
    const body = (await res.json().catch(() => ({}))) as {
      id?: string | number;
      order_id?: string | number;
      message?: string;
      errors?: Record<string, string[]>;
    };
    if (!res.ok) {
      const detail = body.errors ? JSON.stringify(body.errors) : body.message;
      return {
        ok: false,
        provider: 'hostinger',
        error: detail ?? `Hostinger domain purchase returned HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      provider: 'hostinger',
      txId: String(body.order_id ?? body.id ?? `hst_${Date.now()}`),
      whoisProfileId: whoisRes.whoisId,
    };
  }

  if (rawProvider === 'porkbun') {
    const apikey = process.env.PORKBUN_API_KEY?.trim();
    const secretapikey = process.env.PORKBUN_SECRET_API_KEY?.trim();
    if (!apikey || !secretapikey) {
      return {
        ok: false,
        provider: 'porkbun',
        error: 'PORKBUN_API_KEY and PORKBUN_SECRET_API_KEY are required.',
      };
    }

    // 1. Pre-check credentials via /ping
    const ping = await checkPorkbunCredentials();
    if (!ping.ok) {
      return { ok: false, provider: 'porkbun', error: ping.error };
    }

    // 2. Fetch live domain check & exact price in pennies (#2)
    const avail = await checkPorkbunDomainAvailability(params.fqdn);
    if (!avail.queried) {
      return {
        ok: false,
        provider: 'porkbun',
        error: avail.error ?? 'Failed to retrieve live pricing from Porkbun.',
      };
    }
    if (!avail.available) {
      return {
        ok: false,
        provider: 'porkbun',
        error: `${params.fqdn} is not available at Porkbun.`,
      };
    }

    let costPennies = avail.pennies;
    if (!costPennies || costPennies <= 0) {
      const pricing = await getPorkbunPricing();
      const tldEntry = pricing.pricing[tld];
      costPennies = tldEntry?.registration ? usdToPennies(Number(tldEntry.registration)) : 0;
    }
    if (!costPennies || costPennies <= 0) {
      return {
        ok: false,
        provider: 'porkbun',
        error: `Could not verify integer penny registration cost for ${params.fqdn} from Porkbun.`,
      };
    }

    // 3. Call Porkbun domain/create with integer penny cost (#2)
    const res = await fetch(
      `https://api.porkbun.com/api/json/v3/domain/create/${encodeURIComponent(params.fqdn)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apikey,
          secretapikey,
          cost: costPennies,
          agreeToTerms: 'yes',
        }),
      },
    );
    const body = (await res.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      invoice?: string;
      cost?: number;
    };
    if (!res.ok || body.status !== 'SUCCESS') {
      return {
        ok: false,
        provider: 'porkbun',
        error:
          body.message ||
          `Porkbun domain creation failed (HTTP ${res.status}). Ensure your Porkbun account has valid default WHOIS contacts and sufficient funded balance.`,
      };
    }
    return {
      ok: true,
      provider: 'porkbun',
      txId: body.invoice ?? `pb_${Date.now()}`,
    };
  }

  return {
    ok: false,
    provider: rawProvider || 'unconfigured',
    error: `Unsupported or unconfigured registrar provider "${rawProvider || 'none'}". Supported providers: hostinger, porkbun.`,
  };
}

export async function updateRegistrarNameservers(params: {
  fqdn: string;
  provider: string;
  nameservers: string[];
}): Promise<{ ok: boolean; error?: string }> {
  const provider = params.provider.trim().toLowerCase();
  const cleanNs = params.nameservers.map((ns) => ns.trim()).filter(Boolean);
  if (cleanNs.length === 0) {
    return { ok: false, error: 'At least one authoritative nameserver is required.' };
  }

  if (provider === 'hostinger') {
    const token = process.env.HOSTINGER_API_TOKEN?.trim();
    if (!token) {
      return { ok: false, error: 'HOSTINGER_API_TOKEN is missing.' };
    }
    try {
      const res = await fetch(
        `https://developers.hostinger.com/api/domains/v1/portfolio/${encodeURIComponent(params.fqdn)}/nameservers`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ nameservers: cleanNs }),
        },
      );
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        return {
          ok: false,
          error: body.message ?? `Hostinger nameserver update returned HTTP ${res.status}.`,
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Hostinger nameserver update failed.',
      };
    }
  }

  if (provider === 'porkbun') {
    const apikey = process.env.PORKBUN_API_KEY?.trim();
    const secretapikey = process.env.PORKBUN_SECRET_API_KEY?.trim();
    if (!apikey || !secretapikey) {
      return { ok: false, error: 'Porkbun credentials missing.' };
    }
    try {
      const res = await fetch(
        `https://api.porkbun.com/api/json/v3/domain/updateNs/${encodeURIComponent(params.fqdn)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apikey, secretapikey, ns: cleanNs }),
        },
      );
      const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string };
      if (!res.ok || body.status !== 'SUCCESS') {
        return {
          ok: false,
          error: body.message ?? `Porkbun updateNs failed (HTTP ${res.status}).`,
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Porkbun nameserver update failed.',
      };
    }
  }

  return { ok: false, error: `Unsupported registrar "${provider}" for nameserver updates.` };
}

export async function fetchRegistrarDomainDetails(params: {
  fqdn: string;
  provider: string;
}): Promise<{
  ok: boolean;
  expiresAt?: string;
  subscriptionId?: string;
  nameservers?: string[];
  error?: string;
}> {
  const provider = params.provider.trim().toLowerCase();

  if (provider === 'hostinger') {
    const token = process.env.HOSTINGER_API_TOKEN?.trim();
    if (!token) return { ok: false, error: 'HOSTINGER_API_TOKEN is missing.' };
    try {
      const res = await fetch(
        `https://developers.hostinger.com/api/domains/v1/portfolio/${encodeURIComponent(params.fqdn)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        },
      );
      if (!res.ok) {
        return { ok: false, error: `Hostinger domain lookup returned HTTP ${res.status}.` };
      }
      const data = (await res.json()) as {
        expires_at?: string;
        subscription_id?: string | number;
        nameservers?: string[];
      };
      const normalizedExpires = data.expires_at
        ? new Date(data.expires_at).toISOString()
        : undefined;
      return {
        ok: true,
        expiresAt: normalizedExpires,
        subscriptionId:
          data.subscription_id !== undefined ? String(data.subscription_id) : undefined,
        nameservers: Array.isArray(data.nameservers) ? data.nameservers : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Hostinger domain details lookup failed.',
      };
    }
  }

  if (provider === 'porkbun') {
    const apikey = process.env.PORKBUN_API_KEY?.trim();
    const secretapikey = process.env.PORKBUN_SECRET_API_KEY?.trim();
    if (!apikey || !secretapikey) return { ok: false, error: 'Porkbun credentials missing.' };
    try {
      const res = await fetch('https://api.porkbun.com/api/json/v3/domain/listAll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apikey, secretapikey, start: 0 }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        domains?: Array<{ domain?: string; expireDate?: string }>;
      };
      if (!res.ok || body.status !== 'SUCCESS') {
        return { ok: false, error: body.message ?? `Porkbun listAll returned HTTP ${res.status}.` };
      }
      const entry = body.domains?.find((d) => d.domain?.toLowerCase() === params.fqdn.toLowerCase());
      if (!entry) {
        return { ok: false, error: `${params.fqdn} not found in Porkbun portfolio listAll.` };
      }
      const rawExpire = entry.expireDate; // "YYYY-MM-DD HH:MM:SS"
      const normalizedExpires = rawExpire
        ? new Date(rawExpire.includes('T') ? rawExpire : `${rawExpire.replace(' ', 'T')}Z`).toISOString()
        : undefined;
      return { ok: true, expiresAt: normalizedExpires };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Porkbun listAll lookup failed.',
      };
    }
  }

  return { ok: false, error: `Unsupported registrar "${provider}".` };
}

export async function renewDomainWithRegistrar(params: {
  fqdn: string;
  years?: number;
  provider: string;
}): Promise<{ ok: boolean; txId?: string; expiresAt?: string; error?: string }> {
  const provider = params.provider.trim().toLowerCase();
  const years = Math.max(1, Math.min(10, Math.floor(params.years ?? 1)));

  if (provider === 'hostinger') {
    const token = process.env.HOSTINGER_API_TOKEN?.trim();
    if (!token) return { ok: false, error: 'HOSTINGER_API_TOKEN is required.' };
    const details = await fetchRegistrarDomainDetails({ fqdn: params.fqdn, provider: 'hostinger' });
    if (!details.ok || !details.subscriptionId) {
      return {
        ok: false,
        error:
          details.error ??
          `Hostinger subscription_id was not found for ${params.fqdn}; cannot trigger automated renewal.`,
      };
    }

    const paymentMethodId = await getHostingerDefaultPaymentMethodId(token);
    const res = await fetch(
      `https://developers.hostinger.com/api/billing/v1/subscriptions/${encodeURIComponent(details.subscriptionId)}/renew`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(
          typeof paymentMethodId === 'number' ? { payment_method_id: paymentMethodId } : {},
        ),
      },
    );
    const body = (await res.json().catch(() => ({}))) as { id?: string | number; message?: string };
    if (!res.ok) {
      return {
        ok: false,
        error: body.message ?? `Hostinger subscription renewal returned HTTP ${res.status}.`,
      };
    }
    const updated = await fetchRegistrarDomainDetails({ fqdn: params.fqdn, provider: 'hostinger' });
    return {
      ok: true,
      txId: String(body.id ?? `hst_ren_${Date.now()}`),
      expiresAt: updated.expiresAt,
    };
  }

  if (provider === 'porkbun') {
    const apikey = process.env.PORKBUN_API_KEY?.trim();
    const secretapikey = process.env.PORKBUN_SECRET_API_KEY?.trim();
    if (!apikey || !secretapikey) {
      return { ok: false, error: 'PORKBUN_API_KEY and PORKBUN_SECRET_API_KEY are required.' };
    }
    const res = await fetch(
      `https://api.porkbun.com/api/json/v3/domain/renew/${encodeURIComponent(params.fqdn)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apikey, secretapikey, years }),
      },
    );
    const body = (await res.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      invoice?: string;
    };
    if (!res.ok || body.status !== 'SUCCESS') {
      return {
        ok: false,
        error: body.message ?? `Porkbun domain renewal failed (HTTP ${res.status}).`,
      };
    }
    const updated = await fetchRegistrarDomainDetails({ fqdn: params.fqdn, provider: 'porkbun' });
    return {
      ok: true,
      txId: body.invoice ?? `pb_ren_${Date.now()}`,
      expiresAt: updated.expiresAt,
    };
  }

  return { ok: false, error: `Unsupported registrar provider "${provider}" for renewals.` };
}
