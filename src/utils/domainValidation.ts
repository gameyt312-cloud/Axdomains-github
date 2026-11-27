import { AXDOMAINS_SUBDOMAIN_ZONES, DOMAIN_TLD_CATALOG, findTldEntry } from './domainCatalog.ts';

export const AXDOMAINS_PARENT_ZONES = AXDOMAINS_SUBDOMAIN_ZONES;

export type AxParentZone = (typeof AXDOMAINS_SUBDOMAIN_ZONES)[number];

export const PREMIUM_TLDS = DOMAIN_TLD_CATALOG.map((item) => item.tld);

export const PURCHASABLE_REGISTRARS = ['hostinger', 'porkbun'] as const;
export type PurchasableRegistrar = (typeof PURCHASABLE_REGISTRARS)[number];

export const SUBDOMAIN_CREDIT_COST = 1000;
export const AD_CREDITS_PER_WATCH = 10;
export const ADS_REQUIRED_FOR_SUBDOMAIN = SUBDOMAIN_CREDIT_COST / AD_CREDITS_PER_WATCH; // 100 ads
export const AD_WATCH_DURATION_SECONDS = 15;
export const MAX_FREE_SUBDOMAINS_PER_USER = 5;

export const DOMAIN_STATUSES = [
  'Pending Registration',
  'Registration Processing',
  'DNS Configuration',
  'Active',
  'Suspended',
  'Expired',
  'Failed',
] as const;

export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

export const DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT'] as const;
export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number];

export const RESERVED_SUBDOMAIN_LABELS = new Set([
  'www',
  'api',
  'ns1',
  'ns2',
  'ns3',
  'ns4',
  'mail',
  'smtp',
  'imap',
  'pop',
  'admin',
  'root',
  'localhost',
  'cloudflare',
  'hostinger',
  'axdomains',
  'porkbun',
  'stripe',
  'billing',
  'support',
  'status',
  'app',
  'cdn',
  'ftp',
  'webmail',
  'cpanel',
  'autodiscover',
  '_dmarc',
]);

export const ABUSE_SUBDOMAIN_KEYWORDS = [
  'paypal',
  'google',
  'apple',
  'microsoft',
  'amazon',
  'stripe',
  'metamask',
  'coinbase',
  'binance',
  'signin',
  'login',
  'verify',
  'webscr',
  'phish',
  'malware',
  'ransom',
  'account-update',
  'security-alert',
  'support-desk',
];

const FQDN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_REGEX = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;

export interface ParsedDomainResult {
  valid: boolean;
  fqdn: string;
  kind: 'subdomain' | 'premium' | 'external' | 'invalid';
  parentZone: string;
  label: string;
  priceUsd: number;
  renewUsd: number;
  creditCost: number;
  error?: string;
}

export interface RegistrantContactInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  organization?: string;
}

export function normalizePurchasableRegistrar(raw: string | undefined): PurchasableRegistrar {
  const clean = (raw ?? '').trim().toLowerCase();
  if (clean === 'porkbun') return 'porkbun';
  return 'hostinger';
}

export function isSupportedPurchasableRegistrar(raw: string | undefined): raw is PurchasableRegistrar {
  const clean = (raw ?? '').trim().toLowerCase();
  return clean === 'hostinger' || clean === 'porkbun';
}

export function usdToPennies(usd: number): number {
  const numeric = Number(usd);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.round(numeric * 100);
}

export function normalizeDomainInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '');
}

export function isValidFqdn(fqdn: string): boolean {
  if (!fqdn || fqdn.length < 4 || fqdn.length > 253) return false;
  const labels = fqdn.split('.');
  if (labels.length < 2) return false;
  return labels.every((lbl) => FQDN_LABEL_REGEX.test(lbl));
}

export function isAbusiveSubdomainPrefix(prefix: string): string | null {
  if (RESERVED_SUBDOMAIN_LABELS.has(prefix)) {
    return `The subdomain label "${prefix}" is reserved for platform infrastructure.`;
  }
  if (prefix.startsWith('xn--')) {
    return 'Punycode (xn--) subdomain prefixes are restricted under free subdomain abuse policy.';
  }
  for (const blocked of ABUSE_SUBDOMAIN_KEYWORDS) {
    if (prefix === blocked || prefix.startsWith(`${blocked}-`) || prefix.endsWith(`-${blocked}`)) {
      return `The subdomain label "${prefix}" contains restricted brand or phishing keyword "${blocked}".`;
    }
  }
  return null;
}

export function parseDomainQuery(raw: string): ParsedDomainResult {
  const fqdn = normalizeDomainInput(raw);
  if (!isValidFqdn(fqdn)) {
    return {
      valid: false,
      fqdn,
      kind: 'invalid',
      parentZone: '',
      label: '',
      priceUsd: 0,
      renewUsd: 0,
      creditCost: 0,
      error: 'Enter a valid domain name such as mywebsite.axdomains.net or example.com.',
    };
  }

  for (const parentZone of AXDOMAINS_SUBDOMAIN_ZONES) {
    if (fqdn === parentZone) {
      return {
        valid: false,
        fqdn,
        kind: 'invalid',
        parentZone,
        label: '',
        priceUsd: 0,
        renewUsd: 0,
        creditCost: SUBDOMAIN_CREDIT_COST,
        error: `Include a subdomain prefix before .${parentZone} (e.g., mywebsite.${parentZone}).`,
      };
    }
    const suffix = `.${parentZone}`;
    if (fqdn.endsWith(suffix)) {
      const prefix = fqdn.slice(0, fqdn.length - suffix.length);
      if (prefix.includes('.')) {
        return {
          valid: false,
          fqdn,
          kind: 'invalid',
          parentZone,
          label: prefix,
          priceUsd: 0,
          renewUsd: 0,
          creditCost: SUBDOMAIN_CREDIT_COST,
          error: 'Only single-level subdomains (e.g. mywebsite.axdomains.net) are supported.',
        };
      }
      if (prefix.length < 3) {
        return {
          valid: false,
          fqdn,
          kind: 'invalid',
          parentZone,
          label: prefix,
          priceUsd: 0,
          renewUsd: 0,
          creditCost: SUBDOMAIN_CREDIT_COST,
          error: 'Subdomain prefix must be at least 3 characters long.',
        };
      }
      const abuseError = isAbusiveSubdomainPrefix(prefix);
      if (abuseError) {
        return {
          valid: false,
          fqdn,
          kind: 'invalid',
          parentZone,
          label: prefix,
          priceUsd: 0,
          renewUsd: 0,
          creditCost: SUBDOMAIN_CREDIT_COST,
          error: abuseError,
        };
      }
      return {
        valid: true,
        fqdn,
        kind: 'subdomain',
        parentZone,
        label: prefix,
        priceUsd: 0,
        renewUsd: 0,
        creditCost: SUBDOMAIN_CREDIT_COST,
      };
    }
  }

  const parts = fqdn.split('.');
  const tld = parts[parts.length - 1];
  const catalogMatch = parts.length === 2 ? findTldEntry(tld) : undefined;
  if (catalogMatch) {
    return {
      valid: true,
      fqdn,
      kind: 'premium',
      parentZone: catalogMatch.tld,
      label: parts[0],
      priceUsd: catalogMatch.registerUsd,
      renewUsd: catalogMatch.renewUsd,
      creditCost: 0,
    };
  }

  return {
    valid: true,
    fqdn,
    kind: 'external',
    parentZone: tld,
    label: parts.slice(0, -1).join('.'),
    priceUsd: 0,
    renewUsd: 0,
    creditCost: 0,
    error: `Public DNS & RDAP inspection is available for ${fqdn}. Registration supports all 112+ catalog TLDs and 12 AXDOMAINS subdomain zones.`,
  };
}

export function normalizeRegistrantContact(raw: Partial<RegistrantContactInput> | undefined): RegistrantContactInput {
  const cleanPhone = String(raw?.phone ?? '')
    .trim()
    .replace(/[\s()-]/g, '');
  const normalizedPhone = cleanPhone && !cleanPhone.startsWith('+') ? `+${cleanPhone}` : cleanPhone;

  return {
    firstName: String(raw?.firstName ?? '').trim().slice(0, 60),
    lastName: String(raw?.lastName ?? '').trim().slice(0, 60),
    email: String(raw?.email ?? '').trim().toLowerCase().slice(0, 254),
    phone: normalizedPhone.slice(0, 24),
    address: String(raw?.address ?? '').trim().slice(0, 120),
    city: String(raw?.city ?? '').trim().slice(0, 64),
    state: String(raw?.state ?? '').trim().slice(0, 64),
    postalCode: String(raw?.postalCode ?? '').trim().slice(0, 20),
    country: String(raw?.country ?? '').trim().toUpperCase().slice(0, 10),
    organization: raw?.organization ? String(raw.organization).trim().slice(0, 100) : '',
  };
}

export function validateRegistrantContact(raw: Partial<RegistrantContactInput> | undefined): {
  valid: boolean;
  contact: RegistrantContactInput;
  error?: string;
} {
  const contact = normalizeRegistrantContact(raw);

  if (contact.firstName.length < 1 || contact.lastName.length < 1) {
    return { valid: false, contact, error: 'ICANN requires registrant first name and last name.' };
  }
  if (!EMAIL_REGEX.test(contact.email)) {
    return { valid: false, contact, error: 'Enter a valid ICANN registrant email address.' };
  }
  if (!/^\+\d{7,15}$/.test(contact.phone.replace('.', ''))) {
    return {
      valid: false,
      contact,
      error: 'Enter a valid international phone number including country code (e.g. +14155550199).',
    };
  }
  if (contact.address.length < 4) {
    return { valid: false, contact, error: 'Enter the registrant street address (at least 4 characters).' };
  }
  if (contact.city.length < 2) {
    return { valid: false, contact, error: 'Enter the registrant city.' };
  }
  if (contact.state.length < 2) {
    return { valid: false, contact, error: 'Enter the registrant state / province / region.' };
  }
  if (contact.postalCode.length < 2) {
    return { valid: false, contact, error: 'Enter the registrant postal / ZIP code.' };
  }
  if (!COUNTRY_CODE_REGEX.test(contact.country)) {
    return { valid: false, contact, error: 'Country must be a valid 2-letter ISO code (e.g. US, GB, DE, BD).' };
  }

  return { valid: true, contact };
}

export function calculateDomainOrderTotal(params: {
  registerUsd: number;
  renewUsd: number;
  years: number;
  whoisPrivacy?: boolean;
}): number {
  const safeYears = Math.max(1, Math.min(10, Math.floor(params.years)));
  const firstYear = Math.max(0, Number(params.registerUsd));
  const renewalYears = Math.max(0, safeYears - 1) * Math.max(0, Number(params.renewUsd));
  const privacy = params.whoisPrivacy ? 0 : 0; // Free WHOIS privacy included
  return Number((firstYear + renewalYears + privacy).toFixed(2));
}

export interface DnsRecordValidationInput {
  type: DnsRecordType;
  name: string;
  content: string;
  ttl: number;
  priority?: number;
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  if (!IPV4_REGEX.test(ip)) return false;
  const [a, b] = ip.split('.').map(Number);
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function validateDnsRecordInput(input: DnsRecordValidationInput): { valid: boolean; error?: string } {
  const name = input.name.trim().toLowerCase();
  const content = input.content.trim();
  const ttl = Number(input.ttl);
  const priority = Number(input.priority ?? 0);

  if (!name || name.length > 253) {
    return { valid: false, error: 'Record host name must be 1–253 characters.' };
  }
  if (
    name !== '@' &&
    name !== '*' &&
    !/^(?:[a-z0-9_*](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)*[a-z0-9_*](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/.test(name)
  ) {
    return { valid: false, error: 'Record host name contains invalid DNS label characters.' };
  }

  if (!Number.isInteger(ttl) || ttl < 60 || ttl > 86400) {
    return { valid: false, error: 'TTL must be an integer between 60 and 86400 seconds.' };
  }

  if (!content || content.length > 512) {
    return { valid: false, error: 'Record value must be 1–512 characters.' };
  }

  switch (input.type) {
    case 'A':
      if (!IPV4_REGEX.test(content)) {
        return { valid: false, error: 'A record content must be a valid public IPv4 address.' };
      }
      if (isPrivateOrReservedIpv4(content)) {
        return { valid: false, error: 'A record cannot point to private, loopback, or link-local IPv4 ranges.' };
      }
      return { valid: true };
    case 'AAAA':
      if (!IPV6_REGEX.test(content)) {
        return { valid: false, error: 'AAAA record content must be a valid IPv6 address.' };
      }
      return { valid: true };
    case 'CNAME': {
      const cleanTarget = content.toLowerCase().replace(/\.$/, '');
      if (IPV4_REGEX.test(cleanTarget) || !isValidFqdn(cleanTarget)) {
        return { valid: false, error: 'CNAME target must be a valid hostname (e.g. cname.vercel-dns.com), not an IP.' };
      }
      return { valid: true };
    }
    case 'MX': {
      const cleanHost = content.toLowerCase().replace(/\.$/, '');
      if (!Number.isInteger(priority) || priority < 0 || priority > 65535) {
        return { valid: false, error: 'MX priority must be an integer between 0 and 65535.' };
      }
      if (IPV4_REGEX.test(cleanHost) || !isValidFqdn(cleanHost)) {
        return { valid: false, error: 'MX target must be a valid mail server hostname.' };
      }
      return { valid: true };
    }
    case 'TXT':
      return { valid: true };
    default:
      return { valid: false, error: 'Unsupported DNS record type.' };
  }
}

export interface ActivationVerificationChecks {
  registrarOrZoneAuthorized: boolean;
  dnsZoneConfigured: boolean;
  requiredRecordsCreated: boolean;
  publicDnsPropagated: boolean;
  databaseSaved: boolean;
  failureReason?: string;
}

export interface ActivationEvaluation {
  canActivate: boolean;
  completedSteps: number;
  nextStatus: DomainStatus;
  summary: string;
}

export function evaluateActivationReadiness(checks: ActivationVerificationChecks): ActivationEvaluation {
  const ordered = [
    checks.registrarOrZoneAuthorized,
    checks.dnsZoneConfigured,
    checks.requiredRecordsCreated,
    checks.publicDnsPropagated,
    checks.databaseSaved,
  ];
  let completedSteps = 0;
  for (const passed of ordered) {
    if (passed) completedSteps += 1;
    else break;
  }

  if (checks.failureReason && checks.failureReason.trim().length > 0 && completedSteps < 5) {
    return {
      canActivate: false,
      completedSteps,
      nextStatus: 'Failed',
      summary: checks.failureReason.trim(),
    };
  }

  if (completedSteps === 5) {
    return {
      canActivate: true,
      completedSteps: 5,
      nextStatus: 'Active',
      summary: 'All 5 registration, DNS configuration, propagation, and database checks verified.',
    };
  }

  if (!checks.registrarOrZoneAuthorized) {
    return {
      canActivate: false,
      completedSteps,
      nextStatus: 'Pending Registration',
      summary: 'Awaiting registrar transaction or authorized parent zone confirmation.',
    };
  }

  if (!checks.dnsZoneConfigured || !checks.requiredRecordsCreated) {
    return {
      canActivate: false,
      completedSteps,
      nextStatus: 'DNS Configuration',
      summary: 'Configuring authoritative DNS zone and creating required DNS records.',
    };
  }

  if (!checks.publicDnsPropagated) {
    return {
      canActivate: false,
      completedSteps,
      nextStatus: 'Registration Processing',
      summary: 'Records created; awaiting public DNS propagation verification.',
    };
  }

  return {
    canActivate: false,
    completedSteps,
    nextStatus: 'Registration Processing',
    summary: 'Finalizing persistent registration record in database.',
  };
}
