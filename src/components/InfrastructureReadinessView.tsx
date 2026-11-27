import { AlertTriangle, CheckCircle2, Database, RefreshCw, Server } from 'lucide-react';
import type { InfrastructureStatusResponse } from '../types/axdomains';
import { AXDOMAINS_SUBDOMAIN_ZONES, DOMAIN_TLD_CATALOG } from '../utils/domainCatalog';

interface InfrastructureReadinessViewProps {
  infra: InfrastructureStatusResponse | null;
  loading: boolean;
  onRefresh: () => void;
}

export function InfrastructureReadinessView({
  infra,
  loading,
  onRefresh,
}: InfrastructureReadinessViewProps) {
  const rewardedAdTag = Boolean((import.meta.env.VITE_REWARDED_AD_TAG_URL as string | undefined)?.trim());

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Real Infrastructure &amp; Provider Readiness
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Live server verification of Hostinger, Porkbun, Cloudflare DNS/SSL, Stripe Checkout +
              Webhooks, persistent storage, and hosting edge credentials. AXDOMAINS never fakes
              registrations.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Re-check Server Providers</span>
          </button>
        </div>

        {!infra ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Checking live server provider configuration...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            {/* Cloudflare DNS */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Cloudflare DNS &amp; Edge SSL
                </h2>
                {infra.cloudflare.tokenVerified ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Token Verified</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>Configuration Required</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Manages authoritative DNS zones, TLS/SSL edge rules, and 1,000-credit subdomains
                across {AXDOMAINS_SUBDOMAIN_ZONES.length} parent zones.
              </p>
              <dl className="text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">CLOUDFLARE_API_TOKEN</dt>
                  <dd className="font-mono text-slate-900">
                    {infra.cloudflare.configured ? 'Configured' : 'Missing'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">CLOUDFLARE_ACCOUNT_ID</dt>
                  <dd className="font-mono text-slate-900">
                    {infra.cloudflare.accountConfigured ? 'Configured' : 'Missing'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Active AXDOMAINS Zones</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {infra.cloudflare.activeParentZones.length} / {AXDOMAINS_SUBDOMAIN_ZONES.length}
                  </dd>
                </div>
              </dl>
              {infra.cloudflare.error && (
                <p className="text-xs text-red-700">{infra.cloudflare.error}</p>
              )}
            </div>

            {/* Hostinger Domains API */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <h2 className="text-sm font-semibold text-slate-900">Hostinger Domains API</h2>
                {infra.hostinger.configured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Connected</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>Configuration Required</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Real catalog lookup, WHOIS contact creation, portfolio purchase, and automated
                Cloudflare nameserver assignment across {DOMAIN_TLD_CATALOG.length}+ TLDs.
              </p>
              <div className="text-xs">
                <span className="text-slate-500">Required variable: </span>
                <span className="font-mono text-slate-800">
                  {infra.hostinger.missingVariables.length > 0
                    ? infra.hostinger.missingVariables.join(', ')
                    : 'HOSTINGER_API_TOKEN configured'}
                </span>
              </div>
            </div>

            {/* Multi-Registrar Gateway */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Verified Registrar Gateway
                </h2>
                {infra.registrar.configured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>{infra.registrar.provider} Active</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>Configuration Required</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Active registrars: <code className="font-mono">hostinger</code> &amp;{' '}
                <code className="font-mono">porkbun</code> (v3 penny pricing + updateNs checks).
              </p>
              <div className="text-xs">
                <span className="text-slate-500">Missing variables: </span>
                <span className="font-mono text-slate-800 break-words">
                  {infra.registrar.missingVariables.length > 0
                    ? infra.registrar.missingVariables.join(', ')
                    : 'All registrar variables set'}
                </span>
              </div>
            </div>

            {/* Stripe Billing + Webhooks */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Stripe Checkout, Webhooks &amp; Auto-Refunds
                </h2>
                {infra.billing.configured && infra.billing.webhookConfigured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Checkout &amp; Webhook Ready</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>Configuration Required</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Processes Stripe Checkout sessions, verifies{' '}
                <code className="font-mono">/api/webhooks/stripe</code> HMAC signatures, and issues
                automatic refunds if registrar provisioning fails after payment.
              </p>
              <div className="text-xs">
                <span className="text-slate-500">Required variables: </span>
                <span className="font-mono text-slate-800">
                  {infra.billing.missingVariables.length > 0
                    ? infra.billing.missingVariables.join(', ')
                    : 'STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET configured'}
                </span>
              </div>
            </div>

            {/* Cloud Storage Persistence */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Cloud Database &amp; SQLite Persistence
                </h2>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                  <Database className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>
                    {infra.storage?.isPersistentMountConfigured
                      ? 'Persistent Volume Configured'
                      : 'Cloud Firestore Sync Active'}
                  </span>
                </span>
              </div>
              <p className="text-xs text-slate-600">
                User domains, orders, AI sites, and cart sync to Cloud Firestore. For server-side
                SQLite durability across Cloud Run redeploys, mount a persistent volume and set{' '}
                <code className="font-mono">AXDOMAINS_DATA_DIR</code>.
              </p>
              {infra.storage && (
                <div className="text-xs font-mono text-slate-700 truncate">
                  Active SQLite path: {infra.storage.dataDir}
                </div>
              )}
            </div>

            {/* Hosting Edge + Rewarded Ads */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Hosting Edge &amp; Rewarded Ads
                </h2>
                {infra.hostingEdge.configured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Edge Configured</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0">
                    <Server className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                    <span>Bring Your Own Origin</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                100 ads × 10 credits (15s server-enforced timer, 5 free subdomains max per account).{' '}
                {rewardedAdTag ? 'External VAST/IMA tag active.' : 'Server-verified ad slot ready.'}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
