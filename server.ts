import 'dotenv/config';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { AXDOMAINS_SUBDOMAIN_ZONES, DOMAIN_TLD_CATALOG, findTldEntry } from './src/utils/domainCatalog.ts';
import {
  ADS_REQUIRED_FOR_SUBDOMAIN,
  AD_CREDITS_PER_WATCH,
  AD_WATCH_DURATION_SECONDS,
  AXDOMAINS_PARENT_ZONES,
  MAX_FREE_SUBDOMAINS_PER_USER,
  SUBDOMAIN_CREDIT_COST,
  calculateDomainOrderTotal,
  evaluateActivationReadiness,
  isSupportedPurchasableRegistrar,
  normalizePurchasableRegistrar,
  parseDomainQuery,
  validateDnsRecordInput,
  validateRegistrantContact,
  type DnsRecordType,
} from './src/utils/domainValidation.ts';
import {
  AI_SITE_STYLE_PRESETS,
  isValidZoneSecurityLevel,
  isValidZoneSslMode,
  makeCloudDocId,
  sanitizeGeneratedSiteHtml,
  type AiSiteStylePresetId,
} from './src/utils/aiSiteUtils.ts';
import { generateAiWebsiteWithGemini } from './server/aiWebsite.ts';
import { requireAuth, type AuthenticatedRequest } from './server/auth.ts';
import {
  appendOrderEvent,
  checkSlidingRateLimit,
  clearUserCartItems,
  completeAdWatchSession,
  countUserActiveSubdomains,
  createAdWatchSession,
  deductCreditsAtomic,
  deleteDnsRecordRow,
  deleteUserCartItem,
  ensureWallet,
  getDataDir,
  getDomainById,
  getHostedSiteByFqdn,
  getOrderByIdInternal,
  getOrderByStripeSessionId,
  getWalletAndLedger,
  getZoneSettingsRow,
  isFqdnClaimedActive,
  listAbuseReports,
  listDomainDnsRecords,
  listFailedOrPendingOrders,
  listOrderEvents,
  listUserCartItems,
  listUserDomains,
  listUserHostedSites,
  listUserOrders,
  saveAbuseReport,
  saveDnsRecord,
  saveDomainOrder,
  saveDomainRegistration,
  saveHostedSite,
  saveZoneSettingsRow,
  upsertUserCartItem,
  type DomainOrderRow,
  type DomainRow,
  type HostedSiteRow,
  type ZoneSettingsRow,
} from './server/db.ts';
import { inspectPublicDns, probeHttpsAndTls, queryDohRecord, queryPublicRdap } from './server/dnsAndRdap.ts';
import { fulfillPaidOrder } from './server/orderFulfillment.ts';
import {
  createCloudflareDnsRecord,
  createStripeCheckoutSession,
  deleteCloudflareDnsRecord,
  findCloudflareZone,
  getCloudflareZoneSettings,
  getInfrastructureStatus,
  listCloudflareDnsRecords,
  purgeCloudflareZoneCache,
  queryLiveRegistrarAvailabilityAndPrice,
  refundStripePayment,
  updateCloudflareZoneSettings,
} from './server/providers.ts';
import { verifyStripeWebhookSignature } from './server/stripeWebhook.ts';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = 'strikezonebd@gmail.com';

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const email = req.user?.email?.toLowerCase() ?? '';
  if (!req.user || email !== ADMIN_EMAIL) {
    res.status(403).json({ error: 'Administrator privileges required for this operation.' });
    return;
  }
  next();
}

function mapDomainRow(row: DomainRow) {
  let nameservers: string[] = [];
  try {
    const parsed = JSON.parse(row.nameservers_json) as unknown;
    if (Array.isArray(parsed)) {
      nameservers = parsed.filter((item): item is string => typeof item === 'string');
    }
  } catch {
    nameservers = [];
  }
  return {
    id: row.id,
    ownerId: row.uid,
    fqdn: row.fqdn,
    kind: row.kind,
    parentZone: row.parent_zone,
    status: row.status,
    provider: row.provider,
    registrarTxId: row.registrar_tx_id,
    cloudflareZoneId: row.cloudflare_zone_id,
    nameservers,
    sslStatus: row.ssl_status,
    hostingMode: row.hosting_mode,
    hostingTarget: row.hosting_target,
    verificationStep: row.verification_step,
    verificationSummary: row.verification_summary,
    failureReason: row.failure_reason,
    creditsSpent: row.credits_spent,
    priceUsd: row.price_usd,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrderRow(row: DomainOrderRow) {
  return {
    id: row.id,
    ownerId: row.uid,
    fqdn: row.fqdn,
    years: row.years,
    provider: row.provider,
    totalUsd: row.total_usd,
    paymentStatus: row.payment_status,
    provisioningStatus: row.provisioning_status,
    stripeSessionId: row.stripe_session_id,
    failureReason: row.failure_reason,
    orderType: (row.order_type === 'renew' ? 'renew' : 'register') as 'register' | 'renew',
    domainId: row.domain_id || undefined,
    refundId: row.refund_id || undefined,
    retryCount: row.retry_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapHostedSiteRow(row: HostedSiteRow) {
  return {
    id: row.id || makeCloudDocId(row.uid, row.fqdn),
    ownerId: row.uid,
    fqdn: row.fqdn,
    title: row.title,
    prompt: row.prompt ?? '',
    stylePreset: row.style_preset || 'gaming_clan',
    htmlContent: row.html_content,
    customOriginUrl: row.custom_origin_url,
    createdAt: row.created_at || row.updated_at,
    updatedAt: row.updated_at,
  };
}

function mapZoneSettingsRow(row: ZoneSettingsRow) {
  return {
    domainId: row.domain_id,
    ownerId: row.uid,
    sslMode: row.ssl_mode,
    alwaysUseHttps: Boolean(row.always_use_https),
    autoHttpsRewrites: Boolean(row.auto_https_rewrites),
    securityLevel: row.security_level,
    browserIntegrityCheck: Boolean(row.browser_integrity_check),
    cloudflareSynced: Boolean(row.cloudflare_synced),
    lastCachePurgeAt: row.last_cache_purge_at,
    updatedAt: row.updated_at,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // CRITICAL (#6): Mount Stripe webhook BEFORE express.json() so raw body bytes remain intact for HMAC signature check
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json', limit: '512kb' }),
    async (req: Request, res: Response) => {
      const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '';
      const sigHeader = req.get('stripe-signature');
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

      const sigCheck = verifyStripeWebhookSignature(rawBody, sigHeader, secret);
      if (!sigCheck.valid) {
        console.error('[Stripe Webhook Rejected]', sigCheck.error);
        res.status(400).json({ error: sigCheck.error ?? 'Invalid webhook signature.' });
        return;
      }

      let event: {
        id?: string;
        type?: string;
        data?: {
          object?: {
            id?: string;
            metadata?: { order_id?: string; fqdn?: string };
          };
        };
      };
      try {
        event = JSON.parse(rawBody.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Malformed Stripe webhook JSON payload.' });
        return;
      }

      if (event.type === 'checkout.session.completed' && event.data?.object) {
        const sessionObj = event.data.object;
        const stripeSessionId = sessionObj.id ?? '';
        const metaOrderId = sessionObj.metadata?.order_id;
        const matchedOrder =
          (metaOrderId ? getOrderByIdInternal(metaOrderId) : undefined) ??
          (stripeSessionId ? getOrderByStripeSessionId(stripeSessionId) : undefined);

        if (!matchedOrder) {
          console.warn('[Stripe Webhook] checkout.session.completed for unknown order', {
            stripeSessionId,
            metaOrderId,
          });
          res.status(200).json({ received: true, matched: false });
          return;
        }

        appendOrderEvent({
          orderId: matchedOrder.id,
          fqdn: matchedOrder.fqdn,
          eventType: 'stripe_webhook_received',
          level: 'info',
          message: `Verified Stripe webhook event ${event.type} (${event.id ?? 'no_evt_id'}).`,
          details: { stripeSessionId },
        });

        const outcome = await fulfillPaidOrder({
          orderId: matchedOrder.id,
          stripeSessionId,
          trigger: 'webhook',
        });

        res.status(200).json({
          received: true,
          matched: true,
          ok: outcome.ok,
          idempotent: outcome.idempotent ?? false,
          refunded: outcome.refunded ?? false,
        });
        return;
      }

      res.status(200).json({ received: true, ignoredType: event.type ?? 'unknown' });
    },
  );

  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // 1. Health, Catalog & Infrastructure Readiness
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'axdomains-api',
      dataDir: getDataDir(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/catalog', (_req: Request, res: Response) => {
    res.json({
      tldCount: DOMAIN_TLD_CATALOG.length,
      subdomainZoneCount: AXDOMAINS_SUBDOMAIN_ZONES.length,
      tlds: DOMAIN_TLD_CATALOG,
      subdomainZones: AXDOMAINS_SUBDOMAIN_ZONES,
      adEconomy: {
        creditsPerAd: AD_CREDITS_PER_WATCH,
        adsRequired: ADS_REQUIRED_FOR_SUBDOMAIN,
        subdomainCostCredits: SUBDOMAIN_CREDIT_COST,
        adDurationSeconds: AD_WATCH_DURATION_SECONDS,
      },
    });
  });

  app.get('/api/infrastructure/status', async (_req: Request, res: Response) => {
    try {
      const status = await getInfrastructureStatus();
      res.json(status);
    } catch (err) {
      res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Failed to inspect infrastructure status.' });
    }
  });

  // 2. Live Pricing Quote (#9)
  app.get('/api/pricing/live', async (req: Request, res: Response) => {
    const rawDomain = typeof req.query.domain === 'string' ? req.query.domain : '';
    const years = Math.max(1, Math.min(10, Math.floor(Number(req.query.years ?? 1))));
    const preferred = isSupportedPurchasableRegistrar(
      typeof req.query.provider === 'string' ? req.query.provider : undefined,
    )
      ? normalizePurchasableRegistrar(String(req.query.provider))
      : undefined;

    const parsed = parseDomainQuery(rawDomain);
    if (!parsed.valid || parsed.kind !== 'premium') {
      res.status(400).json({ error: parsed.error ?? 'Provide a valid premium domain to price.' });
      return;
    }

    const liveQuote = await queryLiveRegistrarAvailabilityAndPrice({
      fqdn: parsed.fqdn,
      preferredProvider: preferred,
      years,
    });
    const catalogRegister = parsed.priceUsd;
    const catalogRenew = parsed.renewUsd || parsed.priceUsd;
    const registerUsd = Math.max(catalogRegister, liveQuote.liveRegisterUsd ?? 0);
    const renewUsd = Math.max(catalogRenew, liveQuote.liveRenewUsd ?? 0);

    res.json({
      fqdn: parsed.fqdn,
      years,
      provider: preferred ?? (liveQuote.source === 'porkbun' ? 'porkbun' : 'hostinger'),
      registerUsd: Number(registerUsd.toFixed(2)),
      renewUsd: Number(renewUsd.toFixed(2)),
      totalUsd: calculateDomainOrderTotal({ registerUsd, renewUsd, years, whoisPrivacy: true }),
      liveSource: liveQuote.source,
      registrarQueried: liveQuote.registrarQueried,
      available: liveQuote.available,
    });
  });

  // 3. Public Live Domain Availability, Registrar API, RDAP & DNS Lookup (#8, #9)
  app.get('/api/domains/check', async (req: Request, res: Response) => {
    const rawDomain = typeof req.query.domain === 'string' ? req.query.domain : '';
    const preferredProvider = isSupportedPurchasableRegistrar(
      typeof req.query.provider === 'string' ? req.query.provider : undefined,
    )
      ? normalizePurchasableRegistrar(String(req.query.provider))
      : undefined;

    const parsed = parseDomainQuery(rawDomain);
    if (!parsed.valid) {
      res.status(400).json({ error: parsed.error ?? 'Invalid domain query.', parsed });
      return;
    }

    try {
      if (parsed.kind === 'subdomain') {
        const [subDns, parentDns, cfParentZone] = await Promise.all([
          inspectPublicDns(parsed.fqdn),
          inspectPublicDns(parsed.parentZone),
          findCloudflareZone(parsed.parentZone),
        ]);
        let existingCfMatch = false;
        if (cfParentZone) {
          const cfRecords = await listCloudflareDnsRecords(cfParentZone.id, parsed.fqdn);
          existingCfMatch = cfRecords.ok && cfRecords.records.length > 0;
        }
        const localClaimed = isFqdnClaimedActive(parsed.fqdn);
        const takenInPublicDns = subDns.hasAnyRecords || existingCfMatch || localClaimed;

        res.json({
          parsed,
          available: !takenInPublicDns,
          takenReason: takenInPublicDns
            ? existingCfMatch || subDns.hasAnyRecords
              ? 'Subdomain already resolves in public DNS or Cloudflare zone.'
              : 'Subdomain is already registered in AXDOMAINS.'
            : null,
          parentZoneConfiguredInCloudflare: Boolean(cfParentZone && cfParentZone.status === 'active'),
          parentZoneStatus: cfParentZone?.status ?? 'not_configured',
          parentNameservers: cfParentZone?.name_servers ?? parentDns.nameservers,
          publicDnsRecords: subDns.records,
          dohProvider: subDns.provider,
        });
        return;
      }

      const [rdap, dnsInfo, liveQuote] = await Promise.all([
        queryPublicRdap(parsed.fqdn),
        inspectPublicDns(parsed.fqdn),
        queryLiveRegistrarAvailabilityAndPrice({
          fqdn: parsed.fqdn,
          preferredProvider,
          years: 1,
        }),
      ]);

      // #8: Use registrar availability API as authoritative source of truth when configured!
      let available: boolean | null = null;
      if (liveQuote.registrarQueried && liveQuote.available !== null) {
        available = liveQuote.available;
      } else if (rdap.found || dnsInfo.hasAnyRecords) {
        available = false;
      } else if (rdap.queried) {
        available = true;
      }

      const effectiveRegisterUsd = Math.max(parsed.priceUsd, liveQuote.liveRegisterUsd ?? 0);
      const effectiveRenewUsd = Math.max(parsed.renewUsd, liveQuote.liveRenewUsd ?? 0);
      const tldEntry = findTldEntry(parsed.parentZone);

      res.json({
        parsed: {
          ...parsed,
          priceUsd: Number(effectiveRegisterUsd.toFixed(2)),
          renewUsd: Number(effectiveRenewUsd.toFixed(2)),
        },
        available,
        liveRegistrarChecked: liveQuote.registrarQueried,
        livePriceSource: liveQuote.source,
        providers: tldEntry?.providers ?? ['Hostinger', 'Porkbun'],
        takenReason:
          available === false
            ? rdap.registrar
              ? `Registered via ${rdap.registrar}`
              : liveQuote.registrarQueried
                ? `Marked unavailable by ${liveQuote.source} registrar registry.`
                : 'Domain already has active public DNS / RDAP records.'
            : !liveQuote.registrarQueried
              ? 'Checked via public RDAP/DNS; configure registrar API keys for authoritative checkout lock.'
              : null,
        rdap,
        publicDnsRecords: dnsInfo.records,
        nameservers: rdap.nameservers.length > 0 ? rdap.nameservers : dnsInfo.nameservers,
        dohProvider: dnsInfo.provider,
      });
    } catch (err) {
      res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'Domain availability lookup failed.' });
    }
  });

  // 4. Public Live DNS & TLS/SSL Certificate Inspector
  app.get('/api/dns/inspect', async (req: Request, res: Response) => {
    const rawDomain = typeof req.query.domain === 'string' ? req.query.domain : '';
    const parsed = parseDomainQuery(rawDomain);
    if (!parsed.valid && parsed.kind !== 'external') {
      res.status(400).json({ error: parsed.error ?? 'Invalid domain name.' });
      return;
    }

    try {
      const [dnsInfo, tlsInfo] = await Promise.all([
        inspectPublicDns(parsed.fqdn),
        probeHttpsAndTls(parsed.fqdn),
      ]);
      res.json({
        fqdn: parsed.fqdn,
        dns: dnsInfo,
        tls: tlsInfo,
        inspectedAt: new Date().toISOString(),
      });
    } catch (err) {
      res
        .status(500)
        .json({ error: err instanceof Error ? err.message : 'DNS & TLS inspection failed.' });
    }
  });

  // 5. Authenticated Wallet & Ad-Watch Credits (100 Ads = 1,000 Credits, Abuse Rate-Limited)
  app.get('/api/wallet', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const data = getWalletAndLedger(user.uid, user.email);
    res.json({
      credits: data.wallet.credits,
      adsWatched: data.wallet.ads_watched,
      adsRequired: ADS_REQUIRED_FOR_SUBDOMAIN,
      creditsPerAd: AD_CREDITS_PER_WATCH,
      adDurationSeconds: AD_WATCH_DURATION_SECONDS,
      updatedAt: data.wallet.updated_at,
      ledger: data.ledger,
    });
  });

  app.post('/api/ads/start', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rl = checkSlidingRateLimit(`ads_start:${user.uid}`, 10, 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Too many ad session starts. Wait ${rl.retryAfterSeconds}s before trying again.`,
      });
      return;
    }
    const adSlot =
      typeof req.body?.adSlot === 'string' ? req.body.adSlot.trim().slice(0, 64) : 'rewarded_video_slot';
    const session = createAdWatchSession({
      uid: user.uid,
      adSlot: adSlot || 'rewarded_video_slot',
      minDurationMs: AD_WATCH_DURATION_SECONDS * 1000,
    });
    res.json({
      sessionId: session.sessionId,
      durationSeconds: AD_WATCH_DURATION_SECONDS,
      creditsReward: AD_CREDITS_PER_WATCH,
      startedAtMs: session.startedAtMs,
    });
  });

  app.post('/api/ads/complete', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rl = checkSlidingRateLimit(`ads_complete:${user.uid}`, 8, 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Ad completion rate limit reached. Wait ${rl.retryAfterSeconds}s.`,
      });
      return;
    }
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Missing ad session ID.' });
      return;
    }

    const result = completeAdWatchSession({
      sessionId,
      uid: user.uid,
      email: user.email,
      creditsPerWatch: AD_CREDITS_PER_WATCH,
    });

    if (!result.ok) {
      res.status(400).json({
        error: result.error,
        credits: result.wallet.credits,
        adsWatched: result.wallet.ads_watched,
        remainingMs: result.remainingMs ?? 0,
      });
      return;
    }

    res.json({
      credited: true,
      credits: result.wallet.credits,
      adsWatched: result.wallet.ads_watched,
      entry: result.entry,
    });
  });

  // 6. Authenticated Domains & Orders Portfolio
  app.get('/api/domains', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    ensureWallet(user.uid, user.email);
    const rows = listUserDomains(user.uid);
    res.json({ domains: rows.map(mapDomainRow) });
  });

  app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    ensureWallet(user.uid, user.email);
    const rows = listUserOrders(user.uid);
    res.json({ orders: rows.map(mapOrderRow) });
  });

  // 7. Real 1,000-Credit Subdomain Registration (Earned via 100 Ads, Abuse Quota Protected)
  app.post(
    '/api/domains/register-subdomain',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const rl = checkSlidingRateLimit(`subdomain_reg:${user.uid}`, 5, 10 * 60 * 1000);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Subdomain registration rate limit exceeded. Wait ${rl.retryAfterSeconds}s.`,
        });
        return;
      }

      const activeSubdomains = countUserActiveSubdomains(user.uid);
      if (activeSubdomains >= MAX_FREE_SUBDOMAINS_PER_USER) {
        res.status(403).json({
          error: `Free subdomain quota reached (${MAX_FREE_SUBDOMAINS_PER_USER} active subdomains per account). Upgrade or manage an existing subdomain.`,
        });
        return;
      }

      const fqdnInput = typeof req.body?.fqdn === 'string' ? req.body.fqdn : '';
      const hostingMode =
        req.body?.hostingMode === 'axdomains_hosted' ||
        req.body?.hostingMode === 'external_preset' ||
        req.body?.hostingMode === 'custom_dns'
          ? req.body.hostingMode
          : 'custom_dns';
      const recordType: DnsRecordType = req.body?.recordType === 'CNAME' ? 'CNAME' : 'A';
      const rawTarget = typeof req.body?.hostingTarget === 'string' ? req.body.hostingTarget.trim() : '';

      const parsed = parseDomainQuery(fqdnInput);
      if (!parsed.valid || parsed.kind !== 'subdomain') {
        res.status(400).json({
          error: parsed.error ?? `Subdomain must end in one of: ${AXDOMAINS_PARENT_ZONES.join(', ')}`,
        });
        return;
      }

      let resolvedRecordType: DnsRecordType = recordType;
      let resolvedTarget = rawTarget;

      if (hostingMode === 'axdomains_hosted') {
        const edgeIp = process.env.HOSTING_EDGE_IP?.trim();
        const edgeCname = process.env.HOSTING_EDGE_CNAME?.trim();
        if (edgeIp) {
          resolvedRecordType = 'A';
          resolvedTarget = edgeIp;
        } else if (edgeCname) {
          resolvedRecordType = 'CNAME';
          resolvedTarget = edgeCname;
        } else {
          res.status(503).json({
            error:
              'AXDOMAINS managed hosting edge is not configured on the server (HOSTING_EDGE_IP or HOSTING_EDGE_CNAME missing). Choose Custom DNS / External Host and enter your own public IPv4 or CNAME target.',
          });
          return;
        }
      }

      const dnsValidation = validateDnsRecordInput({
        type: resolvedRecordType,
        name: parsed.fqdn,
        content: resolvedTarget,
        ttl: 300,
      });
      if (!dnsValidation.valid) {
        res.status(400).json({ error: dnsValidation.error ?? 'Invalid hosting DNS target.' });
        return;
      }

      const wallet = ensureWallet(user.uid, user.email);
      if (wallet.credits < SUBDOMAIN_CREDIT_COST) {
        res.status(400).json({
          error: `Insufficient credits. Watch ${ADS_REQUIRED_FOR_SUBDOMAIN} ads to earn ${SUBDOMAIN_CREDIT_COST} credits (current: ${wallet.credits} credits / ${wallet.ads_watched} ads watched).`,
        });
        return;
      }

      if (isFqdnClaimedActive(parsed.fqdn)) {
        res.status(409).json({ error: `${parsed.fqdn} is already claimed by an active registration.` });
        return;
      }

      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
      const domainId = `dom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const cfZone = await findCloudflareZone(parsed.parentZone);
      if (!process.env.CLOUDFLARE_API_TOKEN?.trim() || !cfZone || cfZone.status !== 'active') {
        const failureReason = !process.env.CLOUDFLARE_API_TOKEN?.trim()
          ? 'CLOUDFLARE_API_TOKEN is not configured on the server. Real public DNS provisioning cannot execute without live Cloudflare credentials.'
          : `Parent domain zone "${parsed.parentZone}" is not active in the configured Cloudflare account.`;

        const evaluation = evaluateActivationReadiness({
          registrarOrZoneAuthorized: false,
          dnsZoneConfigured: false,
          requiredRecordsCreated: false,
          publicDnsPropagated: false,
          databaseSaved: false,
          failureReason,
        });

        const failedRow: DomainRow = {
          id: domainId,
          uid: user.uid,
          fqdn: parsed.fqdn,
          kind: 'subdomain',
          parent_zone: parsed.parentZone,
          status: evaluation.nextStatus,
          provider: 'cloudflare',
          registrar_tx_id: '',
          cloudflare_zone_id: cfZone?.id ?? '',
          nameservers_json: JSON.stringify(cfZone?.name_servers ?? []),
          ssl_status: 'Unverified',
          hosting_mode: hostingMode,
          hosting_target: resolvedTarget,
          verification_step: evaluation.completedSteps,
          verification_summary: evaluation.summary,
          failure_reason: failureReason,
          credits_spent: 0,
          price_usd: 0,
          expires_at: expiresAt,
          created_at: now,
          updated_at: now,
        };
        saveDomainRegistration(failedRow);

        res.status(503).json({
          error: failureReason,
          domain: mapDomainRow(failedRow),
          credits: wallet.credits,
        });
        return;
      }

      const existingRecords = await listCloudflareDnsRecords(cfZone.id, parsed.fqdn);
      if (existingRecords.ok && existingRecords.records.length > 0) {
        res.status(409).json({
          error: `${parsed.fqdn} already has existing records in Cloudflare DNS (${existingRecords.records[0].type} -> ${existingRecords.records[0].content}).`,
        });
        return;
      }

      const primaryRes = await createCloudflareDnsRecord(cfZone.id, {
        type: resolvedRecordType,
        name: parsed.fqdn,
        content: resolvedTarget,
        ttl: 300,
        proxied: true,
      });

      if (!primaryRes.ok || !primaryRes.record) {
        const failureReason = primaryRes.error ?? 'Cloudflare rejected DNS record creation.';
        const evaluation = evaluateActivationReadiness({
          registrarOrZoneAuthorized: true,
          dnsZoneConfigured: true,
          requiredRecordsCreated: false,
          publicDnsPropagated: false,
          databaseSaved: false,
          failureReason,
        });
        const failedRow: DomainRow = {
          id: domainId,
          uid: user.uid,
          fqdn: parsed.fqdn,
          kind: 'subdomain',
          parent_zone: parsed.parentZone,
          status: evaluation.nextStatus,
          provider: 'cloudflare',
          registrar_tx_id: '',
          cloudflare_zone_id: cfZone.id,
          nameservers_json: JSON.stringify(cfZone.name_servers),
          ssl_status: 'Unverified',
          hosting_mode: hostingMode,
          hosting_target: resolvedTarget,
          verification_step: evaluation.completedSteps,
          verification_summary: evaluation.summary,
          failure_reason: failureReason,
          credits_spent: 0,
          price_usd: 0,
          expires_at: expiresAt,
          created_at: now,
          updated_at: now,
        };
        saveDomainRegistration(failedRow);
        res.status(502).json({ error: failureReason, domain: mapDomainRow(failedRow), credits: wallet.credits });
        return;
      }

      const verifyTxtRes = await createCloudflareDnsRecord(cfZone.id, {
        type: 'TXT',
        name: `_axdomains-verify.${parsed.fqdn}`,
        content: `axdomains-owner=${user.uid}`,
        ttl: 300,
        proxied: false,
      });

      await new Promise((r) => setTimeout(r, 1200));
      const dohCheck = await queryDohRecord(parsed.fqdn, resolvedRecordType);
      const propagated = dohCheck.answers.length > 0;

      const debit = deductCreditsAtomic({
        uid: user.uid,
        amount: SUBDOMAIN_CREDIT_COST,
        reason: `Registered subdomain ${parsed.fqdn}`,
        referenceDomain: parsed.fqdn,
      });

      if (!debit.ok) {
        await deleteCloudflareDnsRecord(cfZone.id, primaryRes.record.id);
        if (verifyTxtRes.record) await deleteCloudflareDnsRecord(cfZone.id, verifyTxtRes.record.id);
        res.status(400).json({ error: debit.error ?? 'Credit deduction failed.' });
        return;
      }

      const evaluation = evaluateActivationReadiness({
        registrarOrZoneAuthorized: true,
        dnsZoneConfigured: true,
        requiredRecordsCreated: true,
        publicDnsPropagated: propagated,
        databaseSaved: true,
      });

      const row: DomainRow = {
        id: domainId,
        uid: user.uid,
        fqdn: parsed.fqdn,
        kind: 'subdomain',
        parent_zone: parsed.parentZone,
        status: evaluation.nextStatus,
        provider: 'cloudflare',
        registrar_tx_id: `cf_rec_${primaryRes.record.id}`,
        cloudflare_zone_id: cfZone.id,
        nameservers_json: JSON.stringify(cfZone.name_servers),
        ssl_status: propagated ? 'Active' : 'Pending',
        hosting_mode: hostingMode,
        hosting_target: resolvedTarget,
        verification_step: evaluation.completedSteps,
        verification_summary: evaluation.summary,
        failure_reason: '',
        credits_spent: SUBDOMAIN_CREDIT_COST,
        price_usd: 0,
        expires_at: expiresAt,
        created_at: now,
        updated_at: now,
      };
      saveDomainRegistration(row);

      saveDnsRecord({
        id: `rec_${Date.now()}_1`,
        domain_id: domainId,
        uid: user.uid,
        type: resolvedRecordType,
        name: '@',
        content: resolvedTarget,
        ttl: 300,
        priority: 0,
        proxied: 1,
        cloudflare_record_id: primaryRes.record.id,
        propagated: propagated ? 1 : 0,
        created_at: now,
        updated_at: now,
      });

      if (verifyTxtRes.record) {
        saveDnsRecord({
          id: `rec_${Date.now()}_2`,
          domain_id: domainId,
          uid: user.uid,
          type: 'TXT',
          name: '_axdomains-verify',
          content: `axdomains-owner=${user.uid}`,
          ttl: 300,
          priority: 0,
          proxied: 0,
          cloudflare_record_id: verifyTxtRes.record.id,
          propagated: 1,
          created_at: now,
          updated_at: now,
        });
      }

      res.status(201).json({
        domain: mapDomainRow(row),
        credits: debit.newBalance,
        propagated,
      });
    },
  );

  // 8. Complete Purchase System: Checkout Session Creation (Live Price & Availability Lock, Full ICANN Contact)
  app.post(
    '/api/checkout/create-session',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const fqdnInput = typeof req.body?.fqdn === 'string' ? req.body.fqdn : '';
      const years = Math.max(1, Math.min(10, Math.floor(Number(req.body?.years ?? 1))));
      const rawProvider = typeof req.body?.provider === 'string' ? req.body.provider.trim().toLowerCase() : 'hostinger';

      if (!isSupportedPurchasableRegistrar(rawProvider)) {
        res.status(400).json({
          error: `Unsupported domain registrar "${rawProvider}". Select Hostinger or Porkbun (Cloudflare manages DNS/SSL after purchase).`,
        });
        return;
      }
      const preferredProvider = normalizePurchasableRegistrar(rawProvider);

      // Backward-compatible construction if legacy fields sent alongside registrantContact
      const contactInput = req.body?.registrantContact
        ? req.body.registrantContact
        : {
            firstName: String(req.body?.registrantName ?? '').trim().split(/\s+/)[0] ?? '',
            lastName: String(req.body?.registrantName ?? '').trim().split(/\s+/).slice(1).join(' ') ?? '',
            email: req.body?.registrantEmail,
            phone: req.body?.registrantPhone,
            address: req.body?.registrantAddress,
            city: req.body?.registrantCity,
            state: req.body?.registrantState,
            postalCode: req.body?.registrantPostalCode,
            country: req.body?.registrantCountry,
            organization: req.body?.registrantOrganization,
          };

      const contactValidation = validateRegistrantContact(contactInput);
      if (!contactValidation.valid) {
        res.status(400).json({ error: contactValidation.error ?? 'Complete ICANN registrant contact information is required.' });
        return;
      }
      const contact = contactValidation.contact;
      const registrantFullName = `${contact.firstName} ${contact.lastName}`.trim();
      const hostingTarget = typeof req.body?.hostingTarget === 'string' ? req.body.hostingTarget.trim() : '';

      const parsed = parseDomainQuery(fqdnInput);
      if (!parsed.valid || parsed.kind !== 'premium') {
        res.status(400).json({ error: parsed.error ?? 'Select a valid domain from our 112+ TLD catalog.' });
        return;
      }

      // #8 & #9: Query authoritative registrar availability & live wholesale price before charging
      const liveQuote = await queryLiveRegistrarAvailabilityAndPrice({
        fqdn: parsed.fqdn,
        preferredProvider,
        years,
      });

      if (liveQuote.registrarQueried && liveQuote.available === false) {
        res.status(409).json({
          error: `${parsed.fqdn} is not available for registration at ${liveQuote.source}.`,
        });
        return;
      }

      const registerUsd = Math.max(parsed.priceUsd, liveQuote.liveRegisterUsd ?? 0);
      const renewUsd = Math.max(parsed.renewUsd || parsed.priceUsd, liveQuote.liveRenewUsd ?? 0);
      const totalUsd = calculateDomainOrderTotal({
        registerUsd,
        renewUsd,
        years,
        whoisPrivacy: true,
      });

      const now = new Date().toISOString();
      const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const domainId = `dom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const expiresAt = new Date(Date.now() + years * 365 * 24 * 60 * 60 * 1000).toISOString();

      const infra = await getInfrastructureStatus();
      const missingProviderVars: string[] = [];
      if (preferredProvider === 'hostinger' && !infra.hostinger.configured) {
        missingProviderVars.push('HOSTINGER_API_TOKEN');
      }
      if (
        preferredProvider === 'porkbun' &&
        (!process.env.PORKBUN_API_KEY?.trim() || !process.env.PORKBUN_SECRET_API_KEY?.trim())
      ) {
        missingProviderVars.push('PORKBUN_API_KEY', 'PORKBUN_SECRET_API_KEY');
      }
      const missingVariables: string[] = [
        ...infra.billing.missingVariables,
        ...missingProviderVars,
        ...(infra.cloudflare.configured ? [] : ['CLOUDFLARE_API_TOKEN']),
        ...(infra.cloudflare.accountConfigured ? [] : ['CLOUDFLARE_ACCOUNT_ID']),
      ];

      if (missingVariables.length > 0) {
        const failureReason = `Order saved as Pending Registration. Configure server secrets (${missingVariables.join(', ')}) to execute real Stripe payment & ${preferredProvider} registration.`;

        const orderRow: DomainOrderRow = {
          id: orderId,
          uid: user.uid,
          fqdn: parsed.fqdn,
          years,
          provider: preferredProvider,
          total_usd: totalUsd,
          payment_status: 'unconfigured',
          provisioning_status: 'Pending Registration',
          stripe_session_id: '',
          failure_reason: failureReason,
          registrant_name: registrantFullName,
          registrant_email: contact.email,
          hosting_target: hostingTarget,
          order_type: 'register',
          domain_id: domainId,
          registrant_contact_json: JSON.stringify(contact),
          payment_intent_id: '',
          refund_id: '',
          retry_count: 0,
          last_error_at: '',
          created_at: now,
          updated_at: now,
        };
        saveDomainOrder(orderRow);
        appendOrderEvent({
          orderId,
          fqdn: parsed.fqdn,
          eventType: 'checkout_blocked_unconfigured',
          level: 'warn',
          message: failureReason,
          details: { missingVariables },
        });

        const pendingDomain: DomainRow = {
          id: domainId,
          uid: user.uid,
          fqdn: parsed.fqdn,
          kind: 'premium',
          parent_zone: parsed.parentZone,
          status: 'Pending Registration',
          provider: preferredProvider,
          registrar_tx_id: '',
          cloudflare_zone_id: '',
          nameservers_json: '[]',
          ssl_status: 'Unverified',
          hosting_mode: 'custom_dns',
          hosting_target: hostingTarget,
          verification_step: 0,
          verification_summary: failureReason,
          failure_reason: failureReason,
          credits_spent: 0,
          price_usd: totalUsd,
          expires_at: expiresAt,
          created_at: now,
          updated_at: now,
        };
        saveDomainRegistration(pendingDomain);

        res.status(202).json({
          requiresConfiguration: true,
          missingVariables,
          message: failureReason,
          order: mapOrderRow(orderRow),
          domain: mapDomainRow(pendingDomain),
        });
        return;
      }

      const appUrl = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`;
      const stripeSession = await createStripeCheckoutSession({
        orderId,
        fqdn: parsed.fqdn,
        years,
        totalUsd,
        customerEmail: contact.email,
        appUrl,
        orderType: 'register',
      });

      if (!stripeSession.ok || !stripeSession.sessionId || !stripeSession.checkoutUrl) {
        res.status(502).json({ error: stripeSession.error ?? 'Failed to initialize Stripe Checkout session.' });
        return;
      }

      const orderRow: DomainOrderRow = {
        id: orderId,
        uid: user.uid,
        fqdn: parsed.fqdn,
        years,
        provider: preferredProvider,
        total_usd: totalUsd,
        payment_status: 'pending_payment',
        provisioning_status: 'Pending Registration',
        stripe_session_id: stripeSession.sessionId,
        failure_reason: '',
        registrant_name: registrantFullName,
        registrant_email: contact.email,
        hosting_target: hostingTarget,
        order_type: 'register',
        domain_id: domainId,
        registrant_contact_json: JSON.stringify(contact),
        payment_intent_id: '',
        refund_id: '',
        retry_count: 0,
        last_error_at: '',
        created_at: now,
        updated_at: now,
      };
      saveDomainOrder(orderRow);
      appendOrderEvent({
        orderId,
        fqdn: parsed.fqdn,
        eventType: 'checkout_session_created',
        level: 'info',
        message: `Initialized Stripe Checkout session for ${parsed.fqdn} ($${totalUsd.toFixed(2)} via ${preferredProvider}).`,
        details: { sessionId: stripeSession.sessionId },
      });

      res.status(201).json({
        requiresConfiguration: false,
        checkoutUrl: stripeSession.checkoutUrl,
        sessionId: stripeSession.sessionId,
        order: mapOrderRow(orderRow),
      });
    },
  );

  // 9. Complete Checkout Order (Redirect return handler — Idempotent with Stripe Webhook #6)
  app.post('/api/checkout/complete', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';

    const outcome = await fulfillPaidOrder({
      orderId: orderId || undefined,
      stripeSessionId: sessionId || undefined,
      expectedUid: user.uid,
      trigger: 'return',
    });

    if (!outcome.order) {
      res.status(outcome.statusCode).json({ error: outcome.error ?? 'Order completion failed.' });
      return;
    }

    if (!outcome.ok) {
      res.status(outcome.statusCode).json({
        error: outcome.error ?? 'Order provisioning failed.',
        refunded: outcome.refunded ?? false,
        refundId: outcome.refundId,
        order: mapOrderRow(outcome.order),
        domain: outcome.domain ? mapDomainRow(outcome.domain) : undefined,
      });
      return;
    }

    res.status(200).json({
      idempotent: outcome.idempotent ?? false,
      order: mapOrderRow(outcome.order),
      domain: outcome.domain ? mapDomainRow(outcome.domain) : undefined,
    });
  });

  // 10. Domain Renewal Checkout Endpoint
  app.post(
    '/api/domains/:domainId/renew',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const domainId = String(req.params.domainId ?? '');
      const years = Math.max(1, Math.min(5, Math.floor(Number(req.body?.years ?? 1))));
      const domain = getDomainById(domainId, user.uid);
      if (!domain) {
        res.status(404).json({ error: 'Domain not found.' });
        return;
      }
      if (domain.kind === 'subdomain') {
        res.status(400).json({ error: 'Free AXDOMAINS subdomains renew automatically while active and compliant.' });
        return;
      }

      const provider = normalizePurchasableRegistrar(domain.provider);
      const parsed = parseDomainQuery(domain.fqdn);
      const liveQuote = await queryLiveRegistrarAvailabilityAndPrice({
        fqdn: domain.fqdn,
        preferredProvider: provider,
        years,
      });

      const unitRenewUsd = Math.max(
        parsed.renewUsd || parsed.priceUsd || 14.99,
        liveQuote.liveRenewUsd ?? 0,
      );
      const totalUsd = Number((unitRenewUsd * years).toFixed(2));
      const now = new Date().toISOString();
      const orderId = `ren_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const infra = await getInfrastructureStatus();
      const missingVariables: string[] = [...infra.billing.missingVariables];
      if (provider === 'hostinger' && !infra.hostinger.configured) {
        missingVariables.push('HOSTINGER_API_TOKEN');
      }
      if (
        provider === 'porkbun' &&
        (!process.env.PORKBUN_API_KEY?.trim() || !process.env.PORKBUN_SECRET_API_KEY?.trim())
      ) {
        missingVariables.push('PORKBUN_API_KEY', 'PORKBUN_SECRET_API_KEY');
      }

      if (missingVariables.length > 0) {
        const failureReason = `Renewal order queued. Configure ${missingVariables.join(', ')} on server to complete paid ${provider} renewal.`;
        const orderRow: DomainOrderRow = {
          id: orderId,
          uid: user.uid,
          fqdn: domain.fqdn,
          years,
          provider,
          total_usd: totalUsd,
          payment_status: 'unconfigured',
          provisioning_status: 'Pending Registration',
          stripe_session_id: '',
          failure_reason: failureReason,
          registrant_name: user.name || 'Domain Owner',
          registrant_email: user.email,
          hosting_target: domain.hosting_target,
          order_type: 'renew',
          domain_id: domain.id,
          registrant_contact_json: '{}',
          payment_intent_id: '',
          refund_id: '',
          retry_count: 0,
          last_error_at: '',
          created_at: now,
          updated_at: now,
        };
        saveDomainOrder(orderRow);
        res.status(202).json({
          requiresConfiguration: true,
          missingVariables,
          message: failureReason,
          order: mapOrderRow(orderRow),
        });
        return;
      }

      const appUrl = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`;
      const stripeSession = await createStripeCheckoutSession({
        orderId,
        fqdn: domain.fqdn,
        years,
        totalUsd,
        customerEmail: user.email,
        appUrl,
        orderType: 'renew',
      });

      if (!stripeSession.ok || !stripeSession.sessionId || !stripeSession.checkoutUrl) {
        res.status(502).json({ error: stripeSession.error ?? 'Failed to initialize Stripe renewal session.' });
        return;
      }

      const orderRow: DomainOrderRow = {
        id: orderId,
        uid: user.uid,
        fqdn: domain.fqdn,
        years,
        provider,
        total_usd: totalUsd,
        payment_status: 'pending_payment',
        provisioning_status: 'Pending Registration',
        stripe_session_id: stripeSession.sessionId,
        failure_reason: '',
        registrant_name: user.name || 'Domain Owner',
        registrant_email: user.email,
        hosting_target: domain.hosting_target,
        order_type: 'renew',
        domain_id: domain.id,
        registrant_contact_json: '{}',
        payment_intent_id: '',
        refund_id: '',
        retry_count: 0,
        last_error_at: '',
        created_at: now,
        updated_at: now,
      };
      saveDomainOrder(orderRow);
      res.status(201).json({
        requiresConfiguration: false,
        checkoutUrl: stripeSession.checkoutUrl,
        sessionId: stripeSession.sessionId,
        order: mapOrderRow(orderRow),
      });
    },
  );

  // 11. Re-run Real 5-Step Verification Check on an Existing Domain
  app.post('/api/domains/:domainId/reverify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = String(req.params.domainId ?? '');
    const row = getDomainById(domainId, user.uid);
    if (!row) {
      res.status(404).json({ error: 'Domain registration not found.' });
      return;
    }

    const zoneLookupName = row.kind === 'subdomain' ? row.parent_zone : row.fqdn;
    const cfZone = await findCloudflareZone(zoneLookupName);
    const dnsInfo = await inspectPublicDns(row.fqdn);
    const tlsInfo = await probeHttpsAndTls(row.fqdn);

    const hasRegistrarOrZone =
      row.kind === 'subdomain'
        ? Boolean(cfZone && cfZone.status === 'active')
        : Boolean(row.registrar_tx_id && cfZone);

    const cfRecords = cfZone ? await listCloudflareDnsRecords(cfZone.id, row.fqdn) : { ok: false, records: [] };
    const hasRecords = cfRecords.ok && cfRecords.records.length > 0;

    const evaluation = evaluateActivationReadiness({
      registrarOrZoneAuthorized: hasRegistrarOrZone,
      dnsZoneConfigured: Boolean(cfZone),
      requiredRecordsCreated: hasRecords,
      publicDnsPropagated: dnsInfo.hasAnyRecords,
      databaseSaved: true,
      failureReason: !hasRegistrarOrZone
        ? row.failure_reason || 'Infrastructure zone or registrar authorization is not active.'
        : undefined,
    });

    const updated: DomainRow = {
      ...row,
      status: evaluation.nextStatus,
      cloudflare_zone_id: cfZone?.id ?? row.cloudflare_zone_id,
      nameservers_json: cfZone ? JSON.stringify(cfZone.name_servers) : row.nameservers_json,
      ssl_status: tlsInfo.tlsValid ? 'Active' : dnsInfo.hasAnyRecords ? 'Pending' : 'Unverified',
      verification_step: evaluation.completedSteps,
      verification_summary: evaluation.summary,
      failure_reason: evaluation.canActivate ? '' : row.failure_reason,
      updated_at: new Date().toISOString(),
    };
    saveDomainRegistration(updated);

    res.json({
      domain: mapDomainRow(updated),
      publicDns: dnsInfo,
      tls: tlsInfo,
    });
  });

  // 12. Authoritative DNS Records CRUD (Cloudflare API backed)
  app.get('/api/dns/records/:domainId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = String(req.params.domainId ?? '');
    const domain = getDomainById(domainId, user.uid);
    if (!domain) {
      res.status(404).json({ error: 'Domain not found.' });
      return;
    }

    const localRecords = listDomainDnsRecords(domainId, user.uid);
    let liveCloudflareRecords: unknown[] = [];
    if (domain.cloudflare_zone_id && process.env.CLOUDFLARE_API_TOKEN?.trim()) {
      const cf = await listCloudflareDnsRecords(domain.cloudflare_zone_id, domain.fqdn);
      if (cf.ok) liveCloudflareRecords = cf.records;
    }
    const publicDns = await inspectPublicDns(domain.fqdn);
    res.json({
      domain: mapDomainRow(domain),
      records: localRecords,
      liveCloudflareRecords,
      publicDns,
    });
  });

  app.post('/api/dns/records/:domainId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = String(req.params.domainId ?? '');
    const domain = getDomainById(domainId, user.uid);
    if (!domain) {
      res.status(404).json({ error: 'Domain not found.' });
      return;
    }

    const type = req.body?.type as DnsRecordType;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '@';
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const ttl = Number(req.body?.ttl ?? 300);
    const priority = Number(req.body?.priority ?? 0);
    const proxied = Boolean(req.body?.proxied);

    const validation = validateDnsRecordInput({ type, name, content, ttl, priority });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error ?? 'Invalid DNS record payload.' });
      return;
    }

    if (!process.env.CLOUDFLARE_API_TOKEN?.trim() || !domain.cloudflare_zone_id) {
      res.status(503).json({
        error:
          'Real DNS management requires an active Cloudflare Zone ID and CLOUDFLARE_API_TOKEN on the server. DNS record was not created.',
      });
      return;
    }

    const fqdnHost = name === '@' ? domain.fqdn : name.endsWith(domain.fqdn) ? name : `${name}.${domain.fqdn}`;
    const cfRes = await createCloudflareDnsRecord(domain.cloudflare_zone_id, {
      type,
      name: fqdnHost,
      content,
      ttl,
      priority,
      proxied,
    });

    if (!cfRes.ok || !cfRes.record) {
      res.status(502).json({ error: cfRes.error ?? 'Cloudflare rejected DNS record creation.' });
      return;
    }

    const now = new Date().toISOString();
    const recordId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const doh = await queryDohRecord(fqdnHost, type);

    const newRow = {
      id: recordId,
      domain_id: domain.id,
      uid: user.uid,
      type,
      name,
      content,
      ttl,
      priority: type === 'MX' ? priority : 0,
      proxied: proxied ? 1 : 0,
      cloudflare_record_id: cfRes.record.id,
      propagated: doh.answers.length > 0 ? 1 : 0,
      created_at: now,
      updated_at: now,
    };
    saveDnsRecord(newRow);
    res.status(201).json({ record: newRow });
  });

  app.delete(
    '/api/dns/records/:domainId/:recordId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const domainId = String(req.params.domainId ?? '');
      const recordId = String(req.params.recordId ?? '');
      const domain = getDomainById(domainId, user.uid);
      if (!domain) {
        res.status(404).json({ error: 'Domain not found.' });
        return;
      }

      const records = listDomainDnsRecords(domainId, user.uid);
      const target = records.find((r) => r.id === recordId);
      if (!target) {
        res.status(404).json({ error: 'DNS record not found.' });
        return;
      }

      if (domain.cloudflare_zone_id && target.cloudflare_record_id && process.env.CLOUDFLARE_API_TOKEN?.trim()) {
        const delRes = await deleteCloudflareDnsRecord(domain.cloudflare_zone_id, target.cloudflare_record_id);
        if (!delRes.ok) {
          res.status(502).json({ error: delRes.error ?? 'Failed to delete record from Cloudflare DNS.' });
          return;
        }
      }

      deleteDnsRecordRow(recordId, domainId, user.uid);
      res.json({ deleted: true });
    },
  );

  // 13. Cloud-Synced Shopping Cart (Zero Phone/PC Local Storage)
  app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rows = listUserCartItems(user.uid);
    res.json({
      items: rows.map((r) => ({
        fqdn: r.fqdn,
        tld: r.tld,
        kind: r.kind,
        years: r.years,
        registerUsd: r.register_usd,
        renewUsd: r.renew_usd,
        provider: normalizePurchasableRegistrar(r.provider),
        whoisPrivacy: Boolean(r.whois_privacy),
      })),
    });
  });

  app.post('/api/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const parsed = parseDomainQuery(typeof req.body?.fqdn === 'string' ? req.body.fqdn : '');
    if (!parsed.valid || (parsed.kind !== 'premium' && parsed.kind !== 'subdomain')) {
      res.status(400).json({ error: parsed.error ?? 'Invalid domain for cart.' });
      return;
    }
    const years = Math.max(1, Math.min(10, Math.floor(Number(req.body?.years ?? 1))));
    const provider = normalizePurchasableRegistrar(
      typeof req.body?.provider === 'string' ? req.body.provider : undefined,
    );
    const now = new Date().toISOString();
    const row = {
      id: makeCloudDocId(user.uid, parsed.fqdn),
      uid: user.uid,
      fqdn: parsed.fqdn,
      tld: parsed.parentZone,
      kind: parsed.kind,
      years,
      register_usd: parsed.priceUsd,
      renew_usd: parsed.renewUsd,
      provider,
      whois_privacy: 1,
      created_at: now,
      updated_at: now,
    } as const;
    upsertUserCartItem(row);
    res.status(201).json({
      item: {
        fqdn: row.fqdn,
        tld: row.tld,
        kind: row.kind,
        years: row.years,
        registerUsd: row.register_usd,
        renewUsd: row.renew_usd,
        provider: row.provider,
        whoisPrivacy: true,
      },
    });
  });

  app.delete('/api/cart/:fqdn', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const fqdn = String(req.params.fqdn ?? '').toLowerCase();
    deleteUserCartItem(user.uid, fqdn);
    res.json({ deleted: true });
  });

  app.delete('/api/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    clearUserCartItems(user.uid);
    res.json({ cleared: true });
  });

  // 14. Cloudflare Zone SSL/TLS, HTTPS & Security Edge Settings + Cache Purge
  app.get('/api/zones/:domainId/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = String(req.params.domainId ?? '');
    const domain = getDomainById(domainId, user.uid);
    if (!domain) {
      res.status(404).json({ error: 'Domain not found.' });
      return;
    }

    let existing = getZoneSettingsRow(domainId, user.uid);
    const now = new Date().toISOString();
    let cloudflareSynced = false;

    if (domain.cloudflare_zone_id && process.env.CLOUDFLARE_API_TOKEN?.trim()) {
      const cfSettings = await getCloudflareZoneSettings(domain.cloudflare_zone_id);
      if (cfSettings.ok && cfSettings.settings) {
        cloudflareSynced = true;
        existing = {
          domain_id: domainId,
          uid: user.uid,
          ssl_mode: cfSettings.settings.sslMode,
          always_use_https: cfSettings.settings.alwaysUseHttps ? 1 : 0,
          auto_https_rewrites: cfSettings.settings.autoHttpsRewrites ? 1 : 0,
          security_level: cfSettings.settings.securityLevel,
          browser_integrity_check: cfSettings.settings.browserIntegrityCheck ? 1 : 0,
          cloudflare_synced: 1,
          last_cache_purge_at: existing?.last_cache_purge_at ?? '',
          updated_at: now,
        };
        saveZoneSettingsRow(existing);
      }
    }

    if (!existing) {
      existing = {
        domain_id: domainId,
        uid: user.uid,
        ssl_mode: 'full',
        always_use_https: 1,
        auto_https_rewrites: 1,
        security_level: 'medium',
        browser_integrity_check: 1,
        cloudflare_synced: cloudflareSynced ? 1 : 0,
        last_cache_purge_at: '',
        updated_at: now,
      };
      saveZoneSettingsRow(existing);
    }

    res.json({ settings: mapZoneSettingsRow(existing) });
  });

  app.patch('/api/zones/:domainId/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = String(req.params.domainId ?? '');
    const domain = getDomainById(domainId, user.uid);
    if (!domain) {
      res.status(404).json({ error: 'Domain not found.' });
      return;
    }

    const current = getZoneSettingsRow(domainId, user.uid);
    const sslMode = isValidZoneSslMode(req.body?.sslMode)
      ? req.body.sslMode
      : isValidZoneSslMode(current?.ssl_mode)
        ? current.ssl_mode
        : 'full';
    const securityLevel = isValidZoneSecurityLevel(req.body?.securityLevel)
      ? req.body.securityLevel
      : isValidZoneSecurityLevel(current?.security_level)
        ? current.security_level
        : 'medium';
    const alwaysUseHttps =
      typeof req.body?.alwaysUseHttps === 'boolean'
        ? req.body.alwaysUseHttps
        : Boolean(current ? current.always_use_https : 1);
    const autoHttpsRewrites =
      typeof req.body?.autoHttpsRewrites === 'boolean'
        ? req.body.autoHttpsRewrites
        : Boolean(current ? current.auto_https_rewrites : 1);
    const browserIntegrityCheck =
      typeof req.body?.browserIntegrityCheck === 'boolean'
        ? req.body.browserIntegrityCheck
        : Boolean(current ? current.browser_integrity_check : 1);

    let cloudflareSynced = false;
    let syncNote: string | undefined;
    if (domain.cloudflare_zone_id && process.env.CLOUDFLARE_API_TOKEN?.trim()) {
      const cfUpdate = await updateCloudflareZoneSettings(domain.cloudflare_zone_id, {
        sslMode,
        alwaysUseHttps,
        autoHttpsRewrites,
        securityLevel,
        browserIntegrityCheck,
      });
      if (!cfUpdate.ok) {
        res.status(502).json({ error: cfUpdate.error ?? 'Cloudflare rejected edge configuration update.' });
        return;
      }
      cloudflareSynced = true;
    } else {
      syncNote =
        'Saved to AXDOMAINS cloud config. Attach an active Cloudflare Zone ID & CLOUDFLARE_API_TOKEN to push changes live to Cloudflare Edge.';
    }

    const updated: ZoneSettingsRow = {
      domain_id: domainId,
      uid: user.uid,
      ssl_mode: sslMode,
      always_use_https: alwaysUseHttps ? 1 : 0,
      auto_https_rewrites: autoHttpsRewrites ? 1 : 0,
      security_level: securityLevel,
      browser_integrity_check: browserIntegrityCheck ? 1 : 0,
      cloudflare_synced: cloudflareSynced ? 1 : 0,
      last_cache_purge_at: current?.last_cache_purge_at ?? '',
      updated_at: new Date().toISOString(),
    };
    saveZoneSettingsRow(updated);
    res.json({ settings: mapZoneSettingsRow(updated), note: syncNote });
  });

  app.post('/api/zones/:domainId/purge-cache', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = String(req.params.domainId ?? '');
    const domain = getDomainById(domainId, user.uid);
    if (!domain) {
      res.status(404).json({ error: 'Domain not found.' });
      return;
    }

    if (!domain.cloudflare_zone_id || !process.env.CLOUDFLARE_API_TOKEN?.trim()) {
      res.status(503).json({
        error: 'Cloudflare Zone ID and CLOUDFLARE_API_TOKEN are required on the server to purge live edge cache.',
      });
      return;
    }

    const purge = await purgeCloudflareZoneCache(domain.cloudflare_zone_id);
    if (!purge.ok) {
      res.status(502).json({ error: purge.error ?? 'Cloudflare cache purge failed.' });
      return;
    }

    const current = getZoneSettingsRow(domainId, user.uid);
    const now = new Date().toISOString();
    const updated: ZoneSettingsRow = {
      domain_id: domainId,
      uid: user.uid,
      ssl_mode: current?.ssl_mode ?? 'full',
      always_use_https: current?.always_use_https ?? 1,
      auto_https_rewrites: current?.auto_https_rewrites ?? 1,
      security_level: current?.security_level ?? 'medium',
      browser_integrity_check: current?.browser_integrity_check ?? 1,
      cloudflare_synced: 1,
      last_cache_purge_at: now,
      updated_at: now,
    };
    saveZoneSettingsRow(updated);
    res.json({ purged: true, purgedAt: now, settings: mapZoneSettingsRow(updated) });
  });

  // 15. AI Website Builder & Cloud Hosting
  app.get('/api/hosting', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rows = listUserHostedSites(user.uid);
    res.json({
      sites: rows.map(mapHostedSiteRow),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/hosting/ai-generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId.trim() : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 2000) : '';
    const stylePresetRaw =
      typeof req.body?.stylePreset === 'string' ? req.body.stylePreset.trim() : 'gaming_clan';
    const existingHtml = typeof req.body?.existingHtml === 'string' ? req.body.existingHtml : undefined;

    if (!prompt || prompt.length < 6) {
      res.status(400).json({ error: 'Describe the website you want to build (at least 6 characters).' });
      return;
    }

    const preset = AI_SITE_STYLE_PRESETS.some((p) => p.id === stylePresetRaw)
      ? (stylePresetRaw as AiSiteStylePresetId)
      : 'gaming_clan';

    let targetFqdn = `player-${user.uid.slice(0, 8).toLowerCase()}.axdomains.net`;
    if (domainId && domainId !== 'cloud_staging') {
      const domain = getDomainById(domainId, user.uid);
      if (!domain) {
        res.status(404).json({ error: 'Selected domain not found in your account.' });
        return;
      }
      targetFqdn = domain.fqdn;
    }

    try {
      const generated = await generateAiWebsiteWithGemini({
        fqdn: targetFqdn,
        prompt,
        stylePreset: preset,
        existingHtml,
      });

      const now = new Date().toISOString();
      const prev = getHostedSiteByFqdn(targetFqdn);
      const siteId = makeCloudDocId(user.uid, targetFqdn);
      const row: HostedSiteRow = {
        fqdn: targetFqdn,
        id: siteId,
        uid: user.uid,
        title: generated.title,
        prompt,
        style_preset: preset,
        html_content: generated.htmlContent,
        custom_origin_url: prev?.custom_origin_url ?? '',
        created_at: prev?.created_at || now,
        updated_at: now,
      };
      saveHostedSite(row);

      res.json({
        site: mapHostedSiteRow(row),
        summary: generated.summary,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI website generation failed.';
      const statusCode = message.includes('GEMINI_API_KEY') ? 503 : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/hosting/:domainId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domainId = String(req.params.domainId ?? '');
    let targetFqdn = `player-${user.uid.slice(0, 8).toLowerCase()}.axdomains.net`;
    if (domainId !== 'cloud_staging') {
      const domain = getDomainById(domainId, user.uid);
      if (!domain) {
        res.status(404).json({ error: 'Domain not found.' });
        return;
      }
      targetFqdn = domain.fqdn;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : targetFqdn;
    const rawHtml = typeof req.body?.htmlContent === 'string' ? req.body.htmlContent.slice(0, 95000) : '';
    const htmlContent = sanitizeGeneratedSiteHtml(rawHtml);
    const customOriginUrl =
      typeof req.body?.customOriginUrl === 'string' ? req.body.customOriginUrl.trim().slice(0, 255) : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 2000) : '';
    const stylePreset =
      typeof req.body?.stylePreset === 'string' ? req.body.stylePreset.trim().slice(0, 64) : 'gaming_clan';
    const now = new Date().toISOString();
    const prev = getHostedSiteByFqdn(targetFqdn);

    const row: HostedSiteRow = {
      fqdn: targetFqdn,
      id: makeCloudDocId(user.uid, targetFqdn),
      uid: user.uid,
      title: title || targetFqdn,
      prompt,
      style_preset: stylePreset || 'gaming_clan',
      html_content: htmlContent,
      custom_origin_url: customOriginUrl,
      created_at: prev?.created_at || now,
      updated_at: now,
    };
    saveHostedSite(row);

    res.json({ saved: true, fqdn: targetFqdn, updatedAt: now, site: mapHostedSiteRow(row) });
  });

  app.get('/site/:fqdn', (req: Request, res: Response) => {
    const parsed = parseDomainQuery(String(req.params.fqdn ?? ''));
    if (!parsed.valid) {
      res.status(400).type('text/plain').send('Invalid domain name.');
      return;
    }
    const site = getHostedSiteByFqdn(parsed.fqdn);
    if (!site) {
      res.status(404).type('text/plain').send(`No site deployed for ${parsed.fqdn}.`);
      return;
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; script-src 'none';",
    );
    res.type('text/html').send(sanitizeGeneratedSiteHtml(site.html_content));
  });

  // 16. Abuse & Phishing Reporting Endpoint (Free Subdomains & Domains)
  app.post('/api/abuse/report', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const rl = checkSlidingRateLimit(`abuse_report:${clientIp}`, 5, 10 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({ error: `Rate limit reached. Try again in ${rl.retryAfterSeconds}s.` });
      return;
    }

    const fqdnRaw = typeof req.body?.fqdn === 'string' ? req.body.fqdn.trim().toLowerCase() : '';
    const reporterEmail = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 254) : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 120) : '';
    const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 2000) : '';

    if (!fqdnRaw || !reason || details.length < 10) {
      res.status(400).json({ error: 'Provide the reported domain/subdomain, category, and at least 10 characters of details.' });
      return;
    }

    const report = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      reporter_uid: '',
      reporter_email: reporterEmail || 'anonymous',
      fqdn: fqdnRaw.slice(0, 253),
      reason,
      details,
      status: 'open',
      created_at: new Date().toISOString(),
    };
    saveAbuseReport(report);
    res.status(201).json({ submitted: true, reportId: report.id });
  });

  // 17. Admin Observability, Failed Order Retry, and Manual Refund Endpoints (#12)
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const failedOrders = listFailedOrPendingOrders().map(mapOrderRow);
    const events = listOrderEvents(100);
    const abuseReports = listAbuseReports(50);
    res.json({
      dataDir: getDataDir(),
      failedOrders,
      events,
      abuseReports,
    });
  });

  app.post(
    '/api/admin/orders/:orderId/retry',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const orderId = String(req.params.orderId ?? '');
      const outcome = await fulfillPaidOrder({ orderId, trigger: 'admin_retry' });
      res.status(outcome.ok ? 200 : outcome.statusCode).json({
        ok: outcome.ok,
        error: outcome.error,
        refunded: outcome.refunded,
        refundId: outcome.refundId,
        order: outcome.order ? mapOrderRow(outcome.order) : undefined,
        domain: outcome.domain ? mapDomainRow(outcome.domain) : undefined,
      });
    },
  );

  app.post(
    '/api/admin/orders/:orderId/refund',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const orderId = String(req.params.orderId ?? '');
      const order = getOrderByIdInternal(orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (!order.payment_intent_id) {
        res.status(400).json({ error: 'Order has no recorded Stripe payment_intent_id to refund.' });
        return;
      }
      const refund = await refundStripePayment({
        paymentIntentId: order.payment_intent_id,
        orderId: order.id,
        reason: 'Admin manual refund issued from AXDOMAINS operations panel',
      });
      if (!refund.ok || !refund.refundId) {
        res.status(502).json({ error: refund.error ?? 'Stripe refund request failed.' });
        return;
      }
      const now = new Date().toISOString();
      const updated: DomainOrderRow = {
        ...order,
        payment_status: 'refunded',
        provisioning_status: 'Failed',
        refund_id: refund.refundId,
        failure_reason: `${order.failure_reason ? `${order.failure_reason} ` : ''}Manual admin refund issued (${refund.refundId}).`,
        updated_at: now,
      };
      saveDomainOrder(updated);
      appendOrderEvent({
        orderId: order.id,
        fqdn: order.fqdn,
        eventType: 'stripe_manual_refund_issued',
        level: 'warn',
        message: `Admin issued refund ${refund.refundId}.`,
        details: { paymentIntentId: order.payment_intent_id },
      });
      res.json({ refunded: true, refundId: refund.refundId, order: mapOrderRow(updated) });
    },
  );

  // Global error handler for unexpected server failures
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[AXDOMAINS Unhandled API Error]', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Internal server error.',
      });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AXDOMAINS server listening on http://0.0.0.0:${PORT} (dataDir: ${getDataDir()})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AXDOMAINS server:', err);
  process.exit(1);
});
