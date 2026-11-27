import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(
  process.env.AXDOMAINS_DATA_DIR?.trim() ||
    process.env.PERSISTENT_DATA_DIR?.trim() ||
    path.join(process.cwd(), 'data'),
);
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function getDataDir(): string {
  return DATA_DIR;
}

const DB_PATH = path.join(DATA_DIR, 'axdomains.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS user_wallets (
    uid TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    credits INTEGER NOT NULL DEFAULT 0,
    ads_watched INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS credit_ledger (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    category TEXT NOT NULL,
    reference_domain TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ad_watch_sessions (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    ad_slot TEXT NOT NULL,
    started_at_ms INTEGER NOT NULL,
    min_duration_ms INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS domain_registrations (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    fqdn TEXT NOT NULL,
    kind TEXT NOT NULL,
    parent_zone TEXT NOT NULL,
    status TEXT NOT NULL,
    provider TEXT NOT NULL,
    registrar_tx_id TEXT NOT NULL,
    cloudflare_zone_id TEXT NOT NULL,
    nameservers_json TEXT NOT NULL,
    ssl_status TEXT NOT NULL,
    hosting_mode TEXT NOT NULL,
    hosting_target TEXT NOT NULL,
    verification_step INTEGER NOT NULL,
    verification_summary TEXT NOT NULL,
    failure_reason TEXT NOT NULL,
    credits_spent INTEGER NOT NULL,
    price_usd REAL NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS domain_orders (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    fqdn TEXT NOT NULL,
    years INTEGER NOT NULL,
    provider TEXT NOT NULL,
    total_usd REAL NOT NULL,
    payment_status TEXT NOT NULL,
    provisioning_status TEXT NOT NULL,
    stripe_session_id TEXT NOT NULL,
    failure_reason TEXT NOT NULL,
    registrant_name TEXT NOT NULL,
    registrant_email TEXT NOT NULL,
    hosting_target TEXT NOT NULL,
    order_type TEXT NOT NULL DEFAULT 'register',
    domain_id TEXT NOT NULL DEFAULT '',
    registrant_contact_json TEXT NOT NULL DEFAULT '{}',
    payment_intent_id TEXT NOT NULL DEFAULT '',
    refund_id TEXT NOT NULL DEFAULT '',
    retry_count INTEGER NOT NULL DEFAULT 0,
    last_error_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_events (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    fqdn TEXT NOT NULL,
    event_type TEXT NOT NULL,
    level TEXT NOT NULL,
    message TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS abuse_reports (
    id TEXT PRIMARY KEY,
    reporter_uid TEXT NOT NULL,
    reporter_email TEXT NOT NULL,
    fqdn TEXT NOT NULL,
    reason TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dns_records (
    id TEXT PRIMARY KEY,
    domain_id TEXT NOT NULL,
    uid TEXT NOT NULL,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    content TEXT NOT NULL,
    ttl INTEGER NOT NULL,
    priority INTEGER NOT NULL,
    proxied INTEGER NOT NULL,
    cloudflare_record_id TEXT NOT NULL,
    propagated INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS hosted_sites (
    fqdn TEXT PRIMARY KEY,
    id TEXT NOT NULL DEFAULT '',
    uid TEXT NOT NULL,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL DEFAULT '',
    style_preset TEXT NOT NULL DEFAULT 'gaming_clan',
    html_content TEXT NOT NULL,
    custom_origin_url TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS zone_settings (
    domain_id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    ssl_mode TEXT NOT NULL DEFAULT 'full',
    always_use_https INTEGER NOT NULL DEFAULT 1,
    auto_https_rewrites INTEGER NOT NULL DEFAULT 1,
    security_level TEXT NOT NULL DEFAULT 'medium',
    browser_integrity_check INTEGER NOT NULL DEFAULT 1,
    cloudflare_synced INTEGER NOT NULL DEFAULT 0,
    last_cache_purge_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_cart_items (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    fqdn TEXT NOT NULL,
    tld TEXT NOT NULL,
    kind TEXT NOT NULL,
    years INTEGER NOT NULL,
    register_usd REAL NOT NULL,
    renew_usd REAL NOT NULL,
    provider TEXT NOT NULL,
    whois_privacy INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

for (const sql of [
  'ALTER TABLE user_wallets ADD COLUMN ads_watched INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE hosted_sites ADD COLUMN id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE hosted_sites ADD COLUMN prompt TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE hosted_sites ADD COLUMN style_preset TEXT NOT NULL DEFAULT 'gaming_clan'",
  "ALTER TABLE hosted_sites ADD COLUMN created_at TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE domain_orders ADD COLUMN order_type TEXT NOT NULL DEFAULT 'register'",
  "ALTER TABLE domain_orders ADD COLUMN domain_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE domain_orders ADD COLUMN registrant_contact_json TEXT NOT NULL DEFAULT '{}'",
  "ALTER TABLE domain_orders ADD COLUMN payment_intent_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE domain_orders ADD COLUMN refund_id TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE domain_orders ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE domain_orders ADD COLUMN last_error_at TEXT NOT NULL DEFAULT ''",
]) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

export interface WalletRow {
  uid: string;
  email: string;
  credits: number;
  ads_watched: number;
  updated_at: string;
}

export interface CreditLedgerRow {
  id: string;
  uid: string;
  amount: number;
  reason: string;
  category: string;
  reference_domain: string;
  created_at: string;
}

export interface DomainRow {
  id: string;
  uid: string;
  fqdn: string;
  kind: 'subdomain' | 'premium';
  parent_zone: string;
  status: string;
  provider: string;
  registrar_tx_id: string;
  cloudflare_zone_id: string;
  nameservers_json: string;
  ssl_status: string;
  hosting_mode: string;
  hosting_target: string;
  verification_step: number;
  verification_summary: string;
  failure_reason: string;
  credits_spent: number;
  price_usd: number;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface DomainOrderRow {
  id: string;
  uid: string;
  fqdn: string;
  years: number;
  provider: string;
  total_usd: number;
  payment_status: string;
  provisioning_status: string;
  stripe_session_id: string;
  failure_reason: string;
  registrant_name: string;
  registrant_email: string;
  hosting_target: string;
  order_type?: string;
  domain_id?: string;
  registrant_contact_json?: string;
  payment_intent_id?: string;
  refund_id?: string;
  retry_count?: number;
  last_error_at?: string;
  created_at: string;
  updated_at: string;
}

export interface OrderEventRow {
  id: string;
  order_id: string;
  fqdn: string;
  event_type: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  details_json: string;
  created_at: string;
}

export interface AbuseReportRow {
  id: string;
  reporter_uid: string;
  reporter_email: string;
  fqdn: string;
  reason: string;
  details: string;
  status: string;
  created_at: string;
}

export interface DnsRecordRow {
  id: string;
  domain_id: string;
  uid: string;
  type: string;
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

export interface HostedSiteRow {
  fqdn: string;
  id: string;
  uid: string;
  title: string;
  prompt: string;
  style_preset: string;
  html_content: string;
  custom_origin_url: string;
  created_at: string;
  updated_at: string;
}

export interface ZoneSettingsRow {
  domain_id: string;
  uid: string;
  ssl_mode: string;
  always_use_https: number;
  auto_https_rewrites: number;
  security_level: string;
  browser_integrity_check: number;
  cloudflare_synced: number;
  last_cache_purge_at: string;
  updated_at: string;
}

export interface UserCartItemRow {
  id: string;
  uid: string;
  fqdn: string;
  tld: string;
  kind: 'premium' | 'subdomain';
  years: number;
  register_usd: number;
  renew_usd: number;
  provider: 'hostinger' | 'porkbun';
  whois_privacy: number;
  created_at: string;
  updated_at: string;
}

const rateBuckets = new Map<string, number[]>();

export function checkSlidingRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSeconds };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function ensureWallet(uid: string, email: string): WalletRow {
  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT uid, email, credits, ads_watched, updated_at FROM user_wallets WHERE uid = ?')
    .get(uid) as WalletRow | undefined;
  if (existing) {
    if (email && existing.email !== email) {
      db.prepare('UPDATE user_wallets SET email = ?, updated_at = ? WHERE uid = ?').run(email, now, uid);
      return { ...existing, email, updated_at: now };
    }
    return existing;
  }
  db.prepare(
    'INSERT INTO user_wallets (uid, email, credits, ads_watched, updated_at) VALUES (?, ?, 0, 0, ?)',
  ).run(uid, email, now);
  return { uid, email, credits: 0, ads_watched: 0, updated_at: now };
}

export function getWalletAndLedger(
  uid: string,
  email: string,
): {
  wallet: WalletRow;
  ledger: CreditLedgerRow[];
} {
  const wallet = ensureWallet(uid, email);
  const ledger = db
    .prepare(
      'SELECT id, uid, amount, reason, category, reference_domain, created_at FROM credit_ledger WHERE uid = ? ORDER BY created_at DESC LIMIT 100',
    )
    .all(uid) as unknown as CreditLedgerRow[];
  return { wallet, ledger };
}

export function createAdWatchSession(params: {
  uid: string;
  adSlot: string;
  minDurationMs: number;
}): { sessionId: string; startedAtMs: number; minDurationMs: number } {
  const sessionId = `ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const startedAtMs = Date.now();
  db.prepare(
    'INSERT INTO ad_watch_sessions (id, uid, ad_slot, started_at_ms, min_duration_ms, completed, completed_at) VALUES (?, ?, ?, ?, ?, 0, NULL)',
  ).run(sessionId, params.uid, params.adSlot, startedAtMs, params.minDurationMs);
  return { sessionId, startedAtMs, minDurationMs: params.minDurationMs };
}

export function completeAdWatchSession(params: {
  sessionId: string;
  uid: string;
  email: string;
  creditsPerWatch: number;
}): {
  ok: boolean;
  wallet: WalletRow;
  entry?: CreditLedgerRow;
  remainingMs?: number;
  error?: string;
} {
  const wallet = ensureWallet(params.uid, params.email);
  const session = db
    .prepare(
      'SELECT id, uid, ad_slot, started_at_ms, min_duration_ms, completed FROM ad_watch_sessions WHERE id = ? AND uid = ?',
    )
    .get(params.sessionId, params.uid) as
    | {
        id: string;
        uid: string;
        ad_slot: string;
        started_at_ms: number;
        min_duration_ms: number;
        completed: number;
      }
    | undefined;

  if (!session) {
    return { ok: false, wallet, error: 'Ad watch session not found.' };
  }
  if (session.completed === 1) {
    return { ok: false, wallet, error: 'This ad watch session has already been credited.' };
  }

  const elapsed = Date.now() - session.started_at_ms;
  if (elapsed < session.min_duration_ms - 500) {
    return {
      ok: false,
      wallet,
      remainingMs: session.min_duration_ms - elapsed,
      error: `Please finish watching the ad (${Math.ceil((session.min_duration_ms - elapsed) / 1000)}s remaining).`,
    };
  }

  const now = new Date().toISOString();
  const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const newCredits = wallet.credits + params.creditsPerWatch;
  const newAdsWatched = wallet.ads_watched + 1;

  db.exec('BEGIN IMMEDIATE');
  try {
    const updated = db
      .prepare('UPDATE ad_watch_sessions SET completed = 1, completed_at = ? WHERE id = ? AND completed = 0')
      .run(now, params.sessionId);
    if (updated.changes === 0) {
      db.exec('ROLLBACK');
      return { ok: false, wallet, error: 'Ad watch session already redeemed.' };
    }
    db.prepare('UPDATE user_wallets SET credits = ?, ads_watched = ?, updated_at = ? WHERE uid = ?').run(
      newCredits,
      newAdsWatched,
      now,
      params.uid,
    );
    db.prepare(
      'INSERT INTO credit_ledger (id, uid, amount, reason, category, reference_domain, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(
      txId,
      params.uid,
      params.creditsPerWatch,
      `Completed sponsored ad #${newAdsWatched} (${session.ad_slot})`,
      'ad_watch',
      '',
      now,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const entry = db
    .prepare('SELECT id, uid, amount, reason, category, reference_domain, created_at FROM credit_ledger WHERE id = ?')
    .get(txId) as unknown as CreditLedgerRow;

  return {
    ok: true,
    wallet: { ...wallet, credits: newCredits, ads_watched: newAdsWatched, updated_at: now },
    entry,
  };
}

export function deductCreditsAtomic(params: {
  uid: string;
  amount: number;
  reason: string;
  referenceDomain: string;
}): { ok: boolean; newBalance: number; error?: string } {
  const now = new Date().toISOString();
  const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare('SELECT credits FROM user_wallets WHERE uid = ?')
      .get(params.uid) as { credits: number } | undefined;
    if (!row || row.credits < params.amount) {
      db.exec('ROLLBACK');
      return { ok: false, newBalance: row?.credits ?? 0, error: 'Insufficient credits.' };
    }
    const newBalance = row.credits - params.amount;
    db.prepare('UPDATE user_wallets SET credits = ?, updated_at = ? WHERE uid = ?').run(
      newBalance,
      now,
      params.uid,
    );
    db.prepare(
      'INSERT INTO credit_ledger (id, uid, amount, reason, category, reference_domain, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(txId, params.uid, -params.amount, params.reason, 'redemption', params.referenceDomain, now);
    db.exec('COMMIT');
    return { ok: true, newBalance };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function saveDomainRegistration(row: DomainRow): void {
  db.prepare(
    `INSERT OR REPLACE INTO domain_registrations (
      id, uid, fqdn, kind, parent_zone, status, provider, registrar_tx_id,
      cloudflare_zone_id, nameservers_json, ssl_status, hosting_mode,
      hosting_target, verification_step, verification_summary, failure_reason,
      credits_spent, price_usd, expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.uid,
    row.fqdn,
    row.kind,
    row.parent_zone,
    row.status,
    row.provider,
    row.registrar_tx_id,
    row.cloudflare_zone_id,
    row.nameservers_json,
    row.ssl_status,
    row.hosting_mode,
    row.hosting_target,
    row.verification_step,
    row.verification_summary,
    row.failure_reason,
    row.credits_spent,
    row.price_usd,
    row.expires_at,
    row.created_at,
    row.updated_at,
  );
}

export function listUserDomains(uid: string): DomainRow[] {
  return db
    .prepare('SELECT * FROM domain_registrations WHERE uid = ? ORDER BY created_at DESC')
    .all(uid) as unknown as DomainRow[];
}

export function countUserActiveSubdomains(uid: string): number {
  const row = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM domain_registrations WHERE uid = ? AND kind = 'subdomain' AND status IN ('Active', 'DNS Configuration', 'Registration Processing', 'Pending Registration')",
    )
    .get(uid) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function getDomainById(id: string, uid: string): DomainRow | undefined {
  return db
    .prepare('SELECT * FROM domain_registrations WHERE id = ? AND uid = ?')
    .get(id, uid) as unknown as DomainRow | undefined;
}

export function getDomainByIdInternal(id: string): DomainRow | undefined {
  return db
    .prepare('SELECT * FROM domain_registrations WHERE id = ?')
    .get(id) as unknown as DomainRow | undefined;
}

export function isFqdnClaimedActive(fqdn: string): boolean {
  const row = db
    .prepare(
      "SELECT id FROM domain_registrations WHERE fqdn = ? AND status IN ('Active', 'DNS Configuration', 'Registration Processing')",
    )
    .get(fqdn) as { id: string } | undefined;
  return Boolean(row);
}

export function saveDomainOrder(order: DomainOrderRow): void {
  db.prepare(
    `INSERT OR REPLACE INTO domain_orders (
      id, uid, fqdn, years, provider, total_usd, payment_status, provisioning_status,
      stripe_session_id, failure_reason, registrant_name, registrant_email,
      hosting_target, order_type, domain_id, registrant_contact_json,
      payment_intent_id, refund_id, retry_count, last_error_at,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    order.id,
    order.uid,
    order.fqdn,
    order.years,
    order.provider,
    order.total_usd,
    order.payment_status,
    order.provisioning_status,
    order.stripe_session_id,
    order.failure_reason,
    order.registrant_name,
    order.registrant_email,
    order.hosting_target,
    order.order_type ?? 'register',
    order.domain_id ?? '',
    order.registrant_contact_json ?? '{}',
    order.payment_intent_id ?? '',
    order.refund_id ?? '',
    order.retry_count ?? 0,
    order.last_error_at ?? '',
    order.created_at,
    order.updated_at,
  );
}

export function claimOrderForProvisioning(orderId: string): {
  claimed: boolean;
  order?: DomainOrderRow;
} {
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare('SELECT * FROM domain_orders WHERE id = ?')
      .get(orderId) as unknown as DomainOrderRow | undefined;
    if (!existing) {
      db.exec('ROLLBACK');
      return { claimed: false };
    }
    const res = db
      .prepare(
        "UPDATE domain_orders SET provisioning_status = 'Registration Processing', updated_at = ? WHERE id = ? AND provisioning_status IN ('Pending Registration', 'Failed') AND payment_status NOT IN ('refunded')",
      )
      .run(now, orderId);
    if (res.changes === 0) {
      db.exec('COMMIT');
      return { claimed: false, order: existing };
    }
    const updated = db
      .prepare('SELECT * FROM domain_orders WHERE id = ?')
      .get(orderId) as unknown as DomainOrderRow;
    db.exec('COMMIT');
    return { claimed: true, order: updated };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listUserOrders(uid: string): DomainOrderRow[] {
  return db
    .prepare('SELECT * FROM domain_orders WHERE uid = ? ORDER BY created_at DESC')
    .all(uid) as unknown as DomainOrderRow[];
}

export function getOrderById(id: string, uid: string): DomainOrderRow | undefined {
  return db
    .prepare('SELECT * FROM domain_orders WHERE id = ? AND uid = ?')
    .get(id, uid) as unknown as DomainOrderRow | undefined;
}

export function getOrderByIdInternal(id: string): DomainOrderRow | undefined {
  return db
    .prepare('SELECT * FROM domain_orders WHERE id = ?')
    .get(id) as unknown as DomainOrderRow | undefined;
}

export function getOrderByStripeSessionId(stripeSessionId: string): DomainOrderRow | undefined {
  return db
    .prepare('SELECT * FROM domain_orders WHERE stripe_session_id = ?')
    .get(stripeSessionId) as unknown as DomainOrderRow | undefined;
}

export function listFailedOrPendingOrders(): DomainOrderRow[] {
  return db
    .prepare(
      "SELECT * FROM domain_orders WHERE provisioning_status != 'Active' OR payment_status IN ('failed', 'refunded', 'refund_failed') ORDER BY updated_at DESC LIMIT 100",
    )
    .all() as unknown as DomainOrderRow[];
}

export function appendOrderEvent(params: {
  orderId: string;
  fqdn: string;
  eventType: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  details?: Record<string, unknown>;
}): void {
  const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO order_events (id, order_id, fqdn, event_type, level, message, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    id,
    params.orderId,
    params.fqdn,
    params.eventType,
    params.level,
    params.message,
    JSON.stringify(params.details ?? {}),
    now,
  );
}

export function listOrderEvents(limit = 80): OrderEventRow[] {
  return db
    .prepare('SELECT * FROM order_events ORDER BY created_at DESC LIMIT ?')
    .all(limit) as unknown as OrderEventRow[];
}

export function saveAbuseReport(row: AbuseReportRow): void {
  db.prepare(
    'INSERT INTO abuse_reports (id, reporter_uid, reporter_email, fqdn, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    row.id,
    row.reporter_uid,
    row.reporter_email,
    row.fqdn,
    row.reason,
    row.details,
    row.status,
    row.created_at,
  );
}

export function listAbuseReports(limit = 50): AbuseReportRow[] {
  return db
    .prepare('SELECT * FROM abuse_reports ORDER BY created_at DESC LIMIT ?')
    .all(limit) as unknown as AbuseReportRow[];
}

export function saveDnsRecord(row: DnsRecordRow): void {
  db.prepare(
    `INSERT OR REPLACE INTO dns_records (
      id, domain_id, uid, type, name, content, ttl, priority, proxied,
      cloudflare_record_id, propagated, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.domain_id,
    row.uid,
    row.type,
    row.name,
    row.content,
    row.ttl,
    row.priority,
    row.proxied,
    row.cloudflare_record_id,
    row.propagated,
    row.created_at,
    row.updated_at,
  );
}

export function listDomainDnsRecords(domainId: string, uid: string): DnsRecordRow[] {
  return db
    .prepare('SELECT * FROM dns_records WHERE domain_id = ? AND uid = ? ORDER BY type ASC, name ASC')
    .all(domainId, uid) as unknown as DnsRecordRow[];
}

export function deleteDnsRecordRow(id: string, domainId: string, uid: string): void {
  db.prepare('DELETE FROM dns_records WHERE id = ? AND domain_id = ? AND uid = ?').run(
    id,
    domainId,
    uid,
  );
}

export function saveHostedSite(row: HostedSiteRow): void {
  db.prepare(
    `INSERT OR REPLACE INTO hosted_sites (
      fqdn, id, uid, title, prompt, style_preset, html_content, custom_origin_url, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.fqdn,
    row.id,
    row.uid,
    row.title,
    row.prompt,
    row.style_preset,
    row.html_content,
    row.custom_origin_url,
    row.created_at,
    row.updated_at,
  );
}

export function getHostedSiteByFqdn(fqdn: string): HostedSiteRow | undefined {
  return db
    .prepare('SELECT * FROM hosted_sites WHERE fqdn = ?')
    .get(fqdn) as unknown as HostedSiteRow | undefined;
}

export function listUserHostedSites(uid: string): HostedSiteRow[] {
  return db
    .prepare('SELECT * FROM hosted_sites WHERE uid = ? ORDER BY updated_at DESC')
    .all(uid) as unknown as HostedSiteRow[];
}

export function getZoneSettingsRow(domainId: string, uid: string): ZoneSettingsRow | undefined {
  return db
    .prepare('SELECT * FROM zone_settings WHERE domain_id = ? AND uid = ?')
    .get(domainId, uid) as unknown as ZoneSettingsRow | undefined;
}

export function saveZoneSettingsRow(row: ZoneSettingsRow): void {
  db.prepare(
    `INSERT OR REPLACE INTO zone_settings (
      domain_id, uid, ssl_mode, always_use_https, auto_https_rewrites,
      security_level, browser_integrity_check, cloudflare_synced, last_cache_purge_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.domain_id,
    row.uid,
    row.ssl_mode,
    row.always_use_https,
    row.auto_https_rewrites,
    row.security_level,
    row.browser_integrity_check,
    row.cloudflare_synced,
    row.last_cache_purge_at,
    row.updated_at,
  );
}

export function listUserCartItems(uid: string): UserCartItemRow[] {
  return db
    .prepare('SELECT * FROM user_cart_items WHERE uid = ? ORDER BY created_at ASC')
    .all(uid) as unknown as UserCartItemRow[];
}

export function upsertUserCartItem(row: UserCartItemRow): void {
  db.prepare(
    `INSERT OR REPLACE INTO user_cart_items (
      id, uid, fqdn, tld, kind, years, register_usd, renew_usd, provider, whois_privacy, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.uid,
    row.fqdn,
    row.tld,
    row.kind,
    row.years,
    row.register_usd,
    row.renew_usd,
    row.provider,
    row.whois_privacy,
    row.created_at,
    row.updated_at,
  );
}

export function deleteUserCartItem(uid: string, fqdn: string): void {
  db.prepare('DELETE FROM user_cart_items WHERE uid = ? AND fqdn = ?').run(uid, fqdn);
}

export function clearUserCartItems(uid: string): void {
  db.prepare('DELETE FROM user_cart_items WHERE uid = ?').run(uid);
}
