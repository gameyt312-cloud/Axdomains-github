import type {
  DnsRecordType,
  DomainStatus,
  ParsedDomainResult,
  PurchasableRegistrar,
  RegistrantContactInput,
} from '../utils/domainValidation';
import type { TldCatalogEntry } from '../utils/domainCatalog';

export interface DomainRegistrationItem {
  id: string;
  ownerId: string;
  fqdn: string;
  kind: 'subdomain' | 'premium';
  parentZone: string;
  status: DomainStatus;
  provider: string;
  registrarTxId: string;
  cloudflareZoneId: string;
  nameservers: string[];
  sslStatus: 'Pending' | 'Active' | 'Error' | 'Unverified';
  hostingMode: 'custom_dns' | 'axdomains_hosted' | 'external_preset';
  hostingTarget: string;
  verificationStep: number;
  verificationSummary: string;
  failureReason: string;
  creditsSpent: number;
  priceUsd: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface DomainOrderItem {
  id: string;
  ownerId: string;
  fqdn: string;
  years: number;
  provider: string;
  totalUsd: number;
  paymentStatus:
    | 'pending_payment'
    | 'paid'
    | 'failed'
    | 'unconfigured'
    | 'refunded'
    | 'refund_failed';
  provisioningStatus: DomainStatus;
  stripeSessionId: string;
  failureReason: string;
  orderType?: 'register' | 'renew';
  domainId?: string;
  refundId?: string;
  retryCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  fqdn: string;
  tld: string;
  kind: 'premium' | 'subdomain';
  years: number;
  registerUsd: number;
  renewUsd: number;
  provider: PurchasableRegistrar;
  whoisPrivacy: boolean;
}

export type { RegistrantContactInput, PurchasableRegistrar };

export interface CatalogResponse {
  tldCount: number;
  subdomainZoneCount: number;
  tlds: TldCatalogEntry[];
  subdomainZones: string[];
  adEconomy: {
    creditsPerAd: number;
    adsRequired: number;
    subdomainCostCredits: number;
    adDurationSeconds: number;
  };
}

export interface DnsRecordItem {
  id: string;
  domain_id: string;
  uid: string;
  type: DnsRecordType;
  name: string;
  content: string;
  ttl: number;
  priority: number;
  proxied: number;
  cloudflare_record_id: string;
  propagated: number;
  created_at: string;
  updated_at: string;
}

export interface DohAnswerItem {
  name: string;
  type: number;
  typeName: string;
  TTL: number;
  data: string;
}

export interface RdapSummary {
  queried: boolean;
  found: boolean;
  registrar?: string;
  status: string[];
  createdAt?: string;
  expiresAt?: string;
  nameservers: string[];
  sourceUrl: string;
  error?: string;
}

export interface TlsProbeResult {
  reachable: boolean;
  httpsStatus: number | null;
  tlsValid: boolean;
  protocol: string | null;
  issuer: string | null;
  subjectCn: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  resolvedIp: string | null;
  error?: string;
}

export interface AvailabilityCheckResult {
  parsed: ParsedDomainResult;
  available: boolean | null;
  liveRegistrarChecked?: boolean;
  livePriceSource?: string;
  providers?: string[];
  takenReason: string | null;
  parentZoneConfiguredInCloudflare?: boolean;
  parentZoneStatus?: string;
  parentNameservers?: string[];
  rdap?: RdapSummary;
  publicDnsRecords: DohAnswerItem[];
  nameservers?: string[];
  dohProvider: string;
}

export interface LivePricingQuoteResult {
  fqdn: string;
  years: number;
  provider: PurchasableRegistrar;
  registerUsd: number;
  renewUsd: number;
  totalUsd: number;
  liveSource: string;
  registrarQueried: boolean;
  available: boolean | null;
}

export interface DnsInspectResult {
  fqdn: string;
  dns: {
    records: DohAnswerItem[];
    nameservers: string[];
    hasAnyRecords: boolean;
    provider: string;
  };
  tls: TlsProbeResult;
  inspectedAt: string;
}

export interface CreditLedgerEntry {
  id: string;
  uid: string;
  amount: number;
  reason: string;
  category: string;
  reference_domain: string;
  milestone_key: string | null;
  created_at: string;
}

export interface WalletResponse {
  credits: number;
  adsWatched: number;
  adsRequired: number;
  creditsPerAd: number;
  adDurationSeconds: number;
  updatedAt: string;
  ledger: CreditLedgerEntry[];
}

export interface AdStartResponse {
  sessionId: string;
  durationSeconds: number;
  creditsReward: number;
  startedAtMs: number;
}

export interface CheckoutSessionResult {
  requiresConfiguration: boolean;
  missingVariables?: string[];
  message?: string;
  checkoutUrl?: string;
  sessionId?: string;
  order: DomainOrderItem;
  domain?: DomainRegistrationItem;
}

export interface InfrastructureStatusResponse {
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
  storage?: {
    dataDir: string;
    isPersistentMountConfigured: boolean;
  };
}

export interface HostedSiteItem {
  id: string;
  ownerId: string;
  fqdn: string;
  title: string;
  prompt: string;
  stylePreset: string;
  htmlContent: string;
  customOriginUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface ZoneSettingsItem {
  domainId: string;
  ownerId: string;
  sslMode: 'off' | 'flexible' | 'full' | 'strict';
  alwaysUseHttps: boolean;
  autoHttpsRewrites: boolean;
  securityLevel: 'essentially_off' | 'low' | 'medium' | 'high' | 'under_attack';
  browserIntegrityCheck: boolean;
  cloudflareSynced: boolean;
  lastCachePurgeAt: string;
  updatedAt: string;
}

export interface OrderEventItem {
  id: string;
  order_id: string;
  fqdn: string;
  event_type: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  details_json: string;
  created_at: string;
}

export interface AbuseReportItem {
  id: string;
  reporter_uid: string;
  reporter_email: string;
  fqdn: string;
  reason: string;
  details: string;
  status: string;
  created_at: string;
}

export interface AdminOverviewResponse {
  dataDir: string;
  failedOrders: DomainOrderItem[];
  events: OrderEventItem[];
  abuseReports: AbuseReportItem[];
}
