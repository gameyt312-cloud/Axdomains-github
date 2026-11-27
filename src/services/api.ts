import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../firebase';
import type {
  AdStartResponse,
  AdminOverviewResponse,
  AvailabilityCheckResult,
  CartItem,
  CatalogResponse,
  CheckoutSessionResult,
  CreditLedgerEntry,
  DnsInspectResult,
  DnsRecordItem,
  DomainOrderItem,
  DomainRegistrationItem,
  HostedSiteItem,
  InfrastructureStatusResponse,
  LivePricingQuoteResult,
  PurchasableRegistrar,
  RegistrantContactInput,
  WalletResponse,
  ZoneSettingsItem,
} from '../types/axdomains';
import { makeCloudDocId, type AiSiteStylePresetId } from '../utils/aiSiteUtils';
import {
  normalizePurchasableRegistrar,
  type DnsRecordType,
  type DomainStatus,
} from '../utils/domainValidation';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error || `Request failed with HTTP ${res.status}`) as Error & {
      payload?: T;
      status?: number;
    };
    err.payload = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function fetchCatalog(): Promise<CatalogResponse> {
  const res = await fetch('/api/catalog');
  return parseJsonResponse<CatalogResponse>(res);
}

export async function fetchInfrastructureStatus(): Promise<InfrastructureStatusResponse> {
  const res = await fetch('/api/infrastructure/status');
  return parseJsonResponse<InfrastructureStatusResponse>(res);
}

export async function checkDomainAvailability(
  domain: string,
  provider?: PurchasableRegistrar,
): Promise<AvailabilityCheckResult> {
  const qs = new URLSearchParams({ domain });
  if (provider) qs.set('provider', provider);
  const res = await fetch(`/api/domains/check?${qs.toString()}`);
  return parseJsonResponse<AvailabilityCheckResult>(res);
}

export async function fetchLiveDomainPricing(
  domain: string,
  provider: PurchasableRegistrar,
  years: number,
): Promise<LivePricingQuoteResult> {
  const qs = new URLSearchParams({
    domain,
    provider,
    years: String(years),
  });
  const res = await fetch(`/api/pricing/live?${qs.toString()}`);
  return parseJsonResponse<LivePricingQuoteResult>(res);
}

export async function inspectDnsAndTls(domain: string): Promise<DnsInspectResult> {
  const res = await fetch(`/api/dns/inspect?domain=${encodeURIComponent(domain)}`);
  return parseJsonResponse<DnsInspectResult>(res);
}

export async function fetchWallet(): Promise<WalletResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/wallet', { headers });
  return parseJsonResponse<WalletResponse>(res);
}

export async function startAdWatch(adSlot = 'rewarded_video_slot'): Promise<AdStartResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ads/start', {
    method: 'POST',
    headers,
    body: JSON.stringify({ adSlot }),
  });
  return parseJsonResponse<AdStartResponse>(res);
}

export async function completeAdWatch(sessionId: string): Promise<{
  credited: boolean;
  credits: number;
  adsWatched: number;
  entry: CreditLedgerEntry;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ads/complete', {
    method: 'POST',
    headers,
    body: JSON.stringify({ sessionId }),
  });
  return parseJsonResponse(res);
}

export async function fetchUserDomains(): Promise<{ domains: DomainRegistrationItem[] }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/domains', { headers });
  return parseJsonResponse(res);
}

export async function fetchUserOrders(): Promise<{ orders: DomainOrderItem[] }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/orders', { headers });
  return parseJsonResponse(res);
}

export async function registerSubdomain(payload: {
  fqdn: string;
  hostingMode: 'custom_dns' | 'axdomains_hosted' | 'external_preset';
  recordType: 'A' | 'CNAME';
  hostingTarget: string;
}): Promise<{ domain: DomainRegistrationItem; credits: number; propagated: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/domains/register-subdomain', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function createCheckoutSession(payload: {
  fqdn: string;
  years: number;
  provider: PurchasableRegistrar;
  registrantContact: RegistrantContactInput;
  hostingTarget: string;
}): Promise<CheckoutSessionResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/checkout/create-session', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<CheckoutSessionResult>(res);
}

export async function completeCheckoutOrder(payload: {
  orderId: string;
  sessionId?: string;
}): Promise<{
  idempotent?: boolean;
  order: DomainOrderItem;
  domain?: DomainRegistrationItem;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/checkout/complete', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function renewDomain(
  domainId: string,
  years = 1,
): Promise<CheckoutSessionResult> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/domains/${encodeURIComponent(domainId)}/renew`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ years }),
  });
  return parseJsonResponse<CheckoutSessionResult>(res);
}

export async function reverifyDomain(domainId: string): Promise<{
  domain: DomainRegistrationItem;
  publicDns: DnsInspectResult['dns'];
  tls: DnsInspectResult['tls'];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/domains/${encodeURIComponent(domainId)}/reverify`, {
    method: 'POST',
    headers,
  });
  return parseJsonResponse(res);
}

export async function fetchDomainDnsRecords(domainId: string): Promise<{
  domain: DomainRegistrationItem;
  records: DnsRecordItem[];
  liveCloudflareRecords: Array<{
    id: string;
    type: string;
    name: string;
    content: string;
    ttl: number;
    proxied?: boolean;
  }>;
  publicDns: DnsInspectResult['dns'];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/dns/records/${encodeURIComponent(domainId)}`, { headers });
  return parseJsonResponse(res);
}

export async function createDnsRecord(
  domainId: string,
  payload: {
    type: DnsRecordType;
    name: string;
    content: string;
    ttl: number;
    priority: number;
    proxied: boolean;
  },
): Promise<{ record: DnsRecordItem }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/dns/records/${encodeURIComponent(domainId)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function deleteDnsRecord(domainId: string, recordId: string): Promise<{ deleted: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/dns/records/${encodeURIComponent(domainId)}/${encodeURIComponent(recordId)}`,
    {
      method: 'DELETE',
      headers,
    },
  );
  return parseJsonResponse(res);
}

export async function saveHostingSiteConfig(
  domainId: string,
  payload: {
    title: string;
    htmlContent: string;
    customOriginUrl: string;
    prompt?: string;
    stylePreset?: string;
  },
): Promise<{ saved: boolean; fqdn: string; updatedAt: string; site: HostedSiteItem }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/hosting/${encodeURIComponent(domainId)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function fetchUserHostedSites(): Promise<{
  sites: HostedSiteItem[];
  aiConfigured: boolean;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/hosting', { headers });
  return parseJsonResponse(res);
}

export async function aiGenerateWebsite(payload: {
  domainId: string;
  prompt: string;
  stylePreset: AiSiteStylePresetId;
  existingHtml?: string;
}): Promise<{ site: HostedSiteItem; summary: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/hosting/ai-generate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function fetchCloudCart(): Promise<{ items: CartItem[] }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/cart', { headers });
  return parseJsonResponse(res);
}

export async function upsertCloudCartItem(item: CartItem): Promise<{ item: CartItem }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/cart', {
    method: 'POST',
    headers,
    body: JSON.stringify(item),
  });
  return parseJsonResponse(res);
}

export async function removeCloudCartItem(fqdn: string): Promise<{ deleted: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/cart/${encodeURIComponent(fqdn)}`, {
    method: 'DELETE',
    headers,
  });
  return parseJsonResponse(res);
}

export async function clearCloudCart(): Promise<{ cleared: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/cart', {
    method: 'DELETE',
    headers,
  });
  return parseJsonResponse(res);
}

export async function fetchZoneSettings(domainId: string): Promise<{ settings: ZoneSettingsItem }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/zones/${encodeURIComponent(domainId)}/settings`, { headers });
  return parseJsonResponse(res);
}

export async function updateZoneSettings(
  domainId: string,
  patch: Partial<
    Pick<
      ZoneSettingsItem,
      'sslMode' | 'alwaysUseHttps' | 'autoHttpsRewrites' | 'securityLevel' | 'browserIntegrityCheck'
    >
  >,
): Promise<{ settings: ZoneSettingsItem; note?: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/zones/${encodeURIComponent(domainId)}/settings`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  return parseJsonResponse(res);
}

export async function purgeZoneCache(
  domainId: string,
): Promise<{ purged: boolean; purgedAt: string; settings: ZoneSettingsItem }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/zones/${encodeURIComponent(domainId)}/purge-cache`, {
    method: 'POST',
    headers,
  });
  return parseJsonResponse(res);
}

export async function submitAbuseReport(payload: {
  fqdn: string;
  email: string;
  reason: string;
  details: string;
}): Promise<{ submitted: boolean; reportId: string }> {
  const res = await fetch('/api/abuse/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/overview', { headers });
  return parseJsonResponse<AdminOverviewResponse>(res);
}

export async function adminRetryOrder(orderId: string): Promise<{
  ok: boolean;
  error?: string;
  refunded?: boolean;
  refundId?: string;
  order?: DomainOrderItem;
  domain?: DomainRegistrationItem;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/retry`, {
    method: 'POST',
    headers,
  });
  return parseJsonResponse(res);
}

export async function adminRefundOrder(orderId: string): Promise<{
  refunded: boolean;
  refundId: string;
  order: DomainOrderItem;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/refund`, {
    method: 'POST',
    headers,
  });
  return parseJsonResponse(res);
}

// --- Firestore Cloud Persistence & Sync Helpers ---

export async function ensureFirestoreUserProfile(
  user: User,
  serverCredits: number,
  serverAdsWatched: number,
): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: (user.email ?? 'user@example.com').slice(0, 254),
        displayName: (user.displayName ?? 'AXDOMAINS User').slice(0, 100),
        photoURL: (user.photoURL ?? '').slice(0, 512),
        credits: 0,
        adsWatched: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      const prevCredits = typeof existing.credits === 'number' ? existing.credits : 0;
      const prevAds = typeof existing.adsWatched === 'number' ? existing.adsWatched : 0;
      const deltaCredits = serverCredits - prevCredits;
      const deltaAds = serverAdsWatched - prevAds;
      if (
        (serverCredits !== prevCredits || serverAdsWatched !== prevAds) &&
        deltaCredits <= 10 &&
        deltaAds >= 0 &&
        deltaAds <= 1 &&
        'adsWatched' in existing
      ) {
        await setDoc(
          ref,
          {
            credits: Math.max(0, Math.min(100000, Math.floor(serverCredits))),
            adsWatched: Math.max(prevAds, Math.min(100000, Math.floor(serverAdsWatched))),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }
    }
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function fetchUserDomainsFromFirestore(uid: string): Promise<DomainRegistrationItem[]> {
  try {
    const q = query(collection(db, 'domains'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        ownerId: String(data.ownerId ?? uid),
        fqdn: String(data.fqdn ?? ''),
        kind: data.kind === 'subdomain' ? 'subdomain' : 'premium',
        parentZone: String(data.parentZone ?? ''),
        status: (data.status ?? 'Pending Registration') as DomainStatus,
        provider: String(data.provider ?? 'hostinger'),
        registrarTxId: String(data.registrarTxId ?? ''),
        cloudflareZoneId: String(data.cloudflareZoneId ?? ''),
        nameservers: Array.isArray(data.nameservers)
          ? data.nameservers.map((ns) => String(ns))
          : [],
        sslStatus: (data.sslStatus ?? 'Unverified') as DomainRegistrationItem['sslStatus'],
        hostingMode: (data.hostingMode ?? 'custom_dns') as DomainRegistrationItem['hostingMode'],
        hostingTarget: String(data.hostingTarget ?? ''),
        verificationStep: Number(data.verificationStep ?? 0),
        verificationSummary: String(data.verificationSummary ?? ''),
        failureReason: String(data.failureReason ?? ''),
        creditsSpent: Number(data.creditsSpent ?? 0),
        priceUsd: Number(data.priceUsd ?? 0),
        expiresAt: String(data.expiresAt ?? ''),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch {
    return [];
  }
}

export async function fetchUserOrdersFromFirestore(uid: string): Promise<DomainOrderItem[]> {
  try {
    const q = query(collection(db, 'orders'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        ownerId: String(data.ownerId ?? uid),
        fqdn: String(data.fqdn ?? ''),
        years: Number(data.years ?? 1),
        provider: String(data.provider ?? 'hostinger'),
        totalUsd: Number(data.totalUsd ?? 0),
        paymentStatus: (data.paymentStatus ?? 'pending_payment') as DomainOrderItem['paymentStatus'],
        provisioningStatus: (data.provisioningStatus ?? 'Pending Registration') as DomainStatus,
        stripeSessionId: String(data.stripeSessionId ?? ''),
        failureReason: String(data.failureReason ?? ''),
        orderType: data.orderType === 'renew' ? 'renew' : 'register',
        domainId: data.domainId ? String(data.domainId) : undefined,
        refundId: data.refundId ? String(data.refundId) : undefined,
        retryCount: typeof data.retryCount === 'number' ? data.retryCount : 0,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch {
    return [];
  }
}

export async function syncDomainToFirestore(domain: DomainRegistrationItem): Promise<void> {
  if (!auth.currentUser) return;
  const path = `domains/${domain.id}`;
  const ref = doc(db, 'domains', domain.id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      id: domain.id,
      ownerId: auth.currentUser.uid,
      fqdn: domain.fqdn.slice(0, 253),
      kind: domain.kind,
      parentZone: domain.parentZone.slice(0, 64),
      status: domain.status,
      provider: domain.provider.slice(0, 64),
      registrarTxId: domain.registrarTxId.slice(0, 128),
      cloudflareZoneId: domain.cloudflareZoneId.slice(0, 128),
      nameservers: domain.nameservers.slice(0, 6),
      sslStatus: domain.sslStatus,
      hostingMode: domain.hostingMode,
      hostingTarget: domain.hostingTarget.slice(0, 255),
      verificationStep: Math.max(0, Math.min(5, Math.floor(domain.verificationStep))),
      verificationSummary: domain.verificationSummary.slice(0, 500),
      failureReason: domain.failureReason.slice(0, 500),
      creditsSpent: Math.max(0, Math.floor(domain.creditsSpent)),
      priceUsd: Math.max(0, Number(domain.priceUsd)),
      expiresAt: domain.expiresAt.slice(0, 64),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function syncOrderToFirestore(order: DomainOrderItem): Promise<void> {
  if (!auth.currentUser) return;
  const path = `orders/${order.id}`;
  const ref = doc(db, 'orders', order.id);
  try {
    const existing = await getDoc(ref);
    const payload: Record<string, unknown> = {
      id: order.id,
      ownerId: auth.currentUser.uid,
      fqdn: order.fqdn.slice(0, 253),
      years: Math.max(1, Math.min(10, Math.floor(order.years))),
      provider: order.provider.slice(0, 64),
      totalUsd: Math.max(0, Number(order.totalUsd)),
      paymentStatus: order.paymentStatus,
      provisioningStatus: order.provisioningStatus,
      stripeSessionId: order.stripeSessionId.slice(0, 128),
      failureReason: order.failureReason.slice(0, 500),
      orderType: order.orderType === 'renew' ? 'renew' : 'register',
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (order.domainId) payload.domainId = order.domainId.slice(0, 128);
    if (order.refundId) payload.refundId = order.refundId.slice(0, 128);
    if (typeof order.retryCount === 'number') payload.retryCount = Math.max(0, Math.min(100, order.retryCount));

    await setDoc(ref, payload);
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function syncCartItemToFirestore(item: CartItem): Promise<void> {
  if (!auth.currentUser) return;
  const docId = makeCloudDocId(auth.currentUser.uid, item.fqdn);
  const path = `cart_items/${docId}`;
  const ref = doc(db, 'cart_items', docId);
  try {
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: docId,
      ownerId: auth.currentUser.uid,
      fqdn: item.fqdn.slice(0, 253),
      tld: item.tld.slice(0, 32),
      kind: item.kind,
      years: Math.max(1, Math.min(10, Math.floor(item.years))),
      registerUsd: Math.max(0, Number(item.registerUsd)),
      renewUsd: Math.max(0, Number(item.renewUsd)),
      provider: normalizePurchasableRegistrar(item.provider),
      whoisPrivacy: Boolean(item.whoisPrivacy),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function deleteCartItemFromFirestore(fqdn: string): Promise<void> {
  if (!auth.currentUser) return;
  const docId = makeCloudDocId(auth.currentUser.uid, fqdn);
  const ref = doc(db, 'cart_items', docId);
  try {
    await deleteDoc(ref);
  } catch {
    // Non-fatal
  }
}

export async function syncHostedSiteToFirestore(site: HostedSiteItem): Promise<void> {
  if (!auth.currentUser) return;
  const docId = makeCloudDocId(auth.currentUser.uid, site.fqdn);
  const path = `hosted_sites/${docId}`;
  const ref = doc(db, 'hosted_sites', docId);
  try {
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: docId,
      ownerId: auth.currentUser.uid,
      fqdn: site.fqdn.slice(0, 253),
      title: site.title.slice(0, 160),
      prompt: (site.prompt || '').slice(0, 2000),
      stylePreset: (site.stylePreset || 'gaming_clan').slice(0, 64),
      htmlContent: site.htmlContent.slice(0, 95000),
      customOriginUrl: (site.customOriginUrl || '').slice(0, 255),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function syncZoneSettingsToFirestore(settings: ZoneSettingsItem): Promise<void> {
  if (!auth.currentUser) return;
  const path = `zone_settings/${settings.domainId}`;
  const ref = doc(db, 'zone_settings', settings.domainId);
  try {
    await setDoc(ref, {
      id: settings.domainId,
      domainId: settings.domainId,
      ownerId: auth.currentUser.uid,
      sslMode: settings.sslMode,
      alwaysUseHttps: Boolean(settings.alwaysUseHttps),
      autoHttpsRewrites: Boolean(settings.autoHttpsRewrites),
      securityLevel: settings.securityLevel,
      browserIntegrityCheck: Boolean(settings.browserIntegrityCheck),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export function subscribeCloudCartFromFirestore(
  uid: string,
  onItems: (items: CartItem[]) => void,
): () => void {
  const q = query(collection(db, 'cart_items'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CartItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          fqdn: String(data.fqdn ?? ''),
          tld: String(data.tld ?? ''),
          kind: data.kind === 'subdomain' ? 'subdomain' : 'premium',
          years: Number(data.years ?? 1),
          registerUsd: Number(data.registerUsd ?? 0),
          renewUsd: Number(data.renewUsd ?? 0),
          provider: normalizePurchasableRegistrar(
            typeof data.provider === 'string' ? data.provider : undefined,
          ),
          whoisPrivacy: Boolean(data.whoisPrivacy ?? true),
        };
      });
      onItems(items);
    },
    () => {
      // Fallback to SQLite API state
    },
  );
}
