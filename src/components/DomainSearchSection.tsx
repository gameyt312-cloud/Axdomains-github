import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Globe,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tv,
  XCircle,
} from 'lucide-react';
import { checkDomainAvailability } from '../services/api';
import type {
  AvailabilityCheckResult,
  CartItem,
  InfrastructureStatusResponse,
} from '../types/axdomains';
import { AXDOMAINS_SUBDOMAIN_ZONES, DOMAIN_TLD_CATALOG, findTldEntry } from '../utils/domainCatalog';
import {
  ADS_REQUIRED_FOR_SUBDOMAIN,
  SUBDOMAIN_CREDIT_COST,
  normalizeDomainInput,
} from '../utils/domainValidation';

interface DomainSearchSectionProps {
  credits: number;
  adsWatched: number;
  isAuthenticated: boolean;
  infra: InfrastructureStatusResponse | null;
  cart: CartItem[];
  onAddToCart: (item: CartItem) => void;
  onOpenCart: () => void;
  onStartSubdomainRegistration: (fqdn: string) => void;
  onInspectDns: (fqdn: string) => void;
  onOpenCatalog: () => void;
  onOpenAds: () => void;
  onOpenHosting: () => void;
  onOpenInfrastructure: () => void;
}

const FEATURED_HERO_TLDS = ['com', 'net', 'io', 'ai', 'dev', 'shop', 'org', 'xyz'];

export function DomainSearchSection({
  credits,
  adsWatched,
  isAuthenticated,
  infra,
  cart,
  onAddToCart,
  onOpenCart,
  onStartSubdomainRegistration,
  onInspectDns,
  onOpenCatalog,
  onOpenAds,
  onOpenHosting,
  onOpenInfrastructure,
}: DomainSearchSectionProps) {
  const [query, setQuery] = useState('mywebsite.axdomains.net');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AvailabilityCheckResult | null>(null);

  async function runCheck(targetDomain: string) {
    const trimmed = targetDomain.trim();
    if (!trimmed) {
      setError('Enter a domain or subdomain to check live availability.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const normalized = trimmed.includes('.') ? trimmed : `${normalizeDomainInput(trimmed)}.com`;
      setQuery(normalized);
      const data = await checkDomainAvailability(normalized);
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Unable to complete live RDAP and DNS lookup.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runCheck(query);
  }

  const cfReady = Boolean(infra?.cloudflare.configured && infra?.cloudflare.tokenVerified);
  const registrarReady = Boolean(infra?.registrar.configured && infra?.billing.configured && cfReady);

  const brandStem = useMemo(() => {
    const clean = normalizeDomainInput(query);
    if (!clean) return 'mywebsite';
    const first = clean.split('.')[0];
    return first.length >= 3 ? first : 'mywebsite';
  }, [query]);

  const featuredTldEntries = useMemo(
    () => DOMAIN_TLD_CATALOG.filter((item) => FEATURED_HERO_TLDS.includes(item.tld)),
    [],
  );

  function addResultToCart(fqdn: string, tld: string, registerUsd: number, renewUsd: number) {
    onAddToCart({
      fqdn,
      tld,
      kind: 'premium',
      years: 1,
      registerUsd,
      renewUsd,
      provider: 'hostinger',
      whoisPrivacy: true,
    });
  }

  return (
    <div className="space-y-6">
      {/* Hostinger + Cloudflare Hero Search Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="bg-[#1D1E20] text-white rounded-2xl p-6 sm:p-8 lg:p-10 border border-slate-800"
      >
        <div className="max-w-3xl space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-300">
            <span>Hostinger Registrar API</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#F38020] font-semibold">Cloudflare Edge &amp; SSL</span>
            <span aria-hidden="true">·</span>
            <span>Porkbun v3 API</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#00B090] font-semibold">AI Cloud Hosting</span>
          </div>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white text-balance leading-tight">
            Find and register a real domain name on live internet infrastructure
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Register across 112+ real ICANN extensions with free WHOIS privacy and Cloudflare SSL,
            watch {ADS_REQUIRED_FOR_SUBDOMAIN} ads to earn 1,000 credits for a working subdomain,
            and launch websites built with AI strictly on Cloud infrastructure.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="domain-search-input" className="sr-only">
              Search domain or subdomain
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="domain-search-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type your desired domain (e.g. mybrand.com or mywebsite.axdomains.net)"
                className="w-full h-12 pl-11 pr-4 bg-white border border-slate-300 rounded-xl text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="h-12 px-7 bg-[#5025D1] text-white text-sm font-semibold rounded-xl hover:bg-[#431EB5] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2"
          >
            <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loading ? 'Checking Registry...' : 'Search Domain'}</span>
          </button>
        </form>

        {/* Popular TLD Strip */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {featuredTldEntries.map((item) => (
            <button
              key={item.tld}
              type="button"
              onClick={() => void runCheck(`${brandStem}.${item.tld}`)}
              className="px-3 py-2 rounded-lg bg-[#26282B] hover:bg-[#313438] border border-slate-700/80 text-left transition-colors"
            >
              <div className="font-mono text-xs font-bold text-white">.{item.tld}</div>
              <div className="font-mono text-xs text-emerald-400 tabular-nums mt-0.5">
                ${item.registerUsd.toFixed(2)}/yr
              </div>
            </button>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>Quick live checks:</span>
            {['mywebsite.axdomains.net', 'axdomains-launch.com', 'openai.com', 'studio-next.io'].map(
              (sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => void runCheck(sample)}
                  className="font-mono text-slate-200 hover:text-white underline decoration-slate-600 underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  {sample}
                </button>
              ),
            )}
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onOpenHosting}
              className="text-[#F38020] font-semibold hover:text-orange-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI Website Builder</span>
            </button>
            <button
              type="button"
              onClick={onOpenCatalog}
              className="text-white font-semibold hover:text-emerald-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Browse all {DOMAIN_TLD_CATALOG.length}+ extensions</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </motion.section>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800 flex items-start gap-2.5"
        >
          <XCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Availability Result */}
      {result && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-lg font-mono font-bold text-slate-900">
                  {result.parsed.fqdn}
                </span>
                {result.available === true && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                    <span>Available for Registration</span>
                  </span>
                )}
                {result.available === false && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                    <XCircle className="w-4 h-4 text-red-600" aria-hidden="true" />
                    <span>Already Registered / Taken</span>
                  </span>
                )}
                {result.available === null && (
                  <span className="text-xs font-semibold text-amber-700">
                    Registry verification inconclusive
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                <span>
                  {result.parsed.kind === 'subdomain'
                    ? 'AXDOMAINS Subdomain'
                    : `Real Domain (.${result.parsed.parentZone})`}
                </span>
                <span aria-hidden="true"> · </span>
                <span>Resolver: {result.dohProvider}</span>
                {result.providers && result.providers.length > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>Providers: {result.providers.join(', ')}</span>
                  </>
                )}
                {result.takenReason && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-slate-700">{result.takenReason}</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onInspectDns(result.parsed.fqdn)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Inspect Live DNS &amp; SSL
              </button>

              {result.available === true && result.parsed.kind === 'subdomain' && (
                <button
                  type="button"
                  onClick={() => onStartSubdomainRegistration(result.parsed.fqdn)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#5025D1] rounded-lg hover:bg-[#431EB5] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                >
                  <span>Redeem ({SUBDOMAIN_CREDIT_COST.toLocaleString()} Credits)</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}

              {result.available === true && result.parsed.kind === 'premium' && (
                <>
                  {cart.some((c) => c.fqdn === result.parsed.fqdn) ? (
                    <button
                      type="button"
                      onClick={onOpenCart}
                      className="px-4 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>In Cart — Checkout</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        addResultToCart(
                          result.parsed.fqdn,
                          result.parsed.parentZone,
                          result.parsed.priceUsd,
                          result.parsed.renewUsd || result.parsed.priceUsd,
                        )
                      }
                      className="px-5 py-2 text-xs font-semibold text-white bg-[#5025D1] rounded-lg hover:bg-[#431EB5] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                    >
                      <ShoppingCart className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Add to Cart (${result.parsed.priceUsd.toFixed(2)}/yr)</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {result.parsed.kind === 'subdomain' && !result.parentZoneConfiguredInCloudflare && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                Public DNS lookup completed, however parent zone{' '}
                <strong className="font-mono">{result.parsed.parentZone}</strong> is not yet active
                in server Cloudflare DNS credentials. Provisioning verifies live and requires{' '}
                <code className="font-mono">CLOUDFLARE_API_TOKEN</code>.
              </span>
              <button
                type="button"
                onClick={onOpenInfrastructure}
                className="font-semibold underline whitespace-nowrap shrink-0 text-amber-950"
              >
                Provider Setup
              </button>
            </div>
          )}

          {result.parsed.kind === 'premium' && result.available === true && !registrarReady && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                <strong className="font-mono">{result.parsed.fqdn}</strong> is available in live
                registry lookup. You can add it to your cart and create an order now; live payment
                &amp; registration require server Stripe, Registrar, and Cloudflare secrets.
              </span>
              <button
                type="button"
                onClick={onOpenInfrastructure}
                className="font-semibold underline whitespace-nowrap shrink-0 text-amber-950"
              >
                Check Provider Status
              </button>
            </div>
          )}

          {(result.publicDnsRecords.length > 0 || result.rdap?.found) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              {result.rdap?.found && (
                <div className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/50">
                  <div className="text-xs font-semibold text-slate-900">
                    Authoritative RDAP Record
                  </div>
                  <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
                    <dt className="text-slate-500">Registrar</dt>
                    <dd className="text-slate-900 font-medium truncate">
                      {result.rdap.registrar ?? 'Disclosed in RDAP'}
                    </dd>
                    <dt className="text-slate-500">Expires</dt>
                    <dd className="font-mono text-slate-900 tabular-nums">
                      {result.rdap.expiresAt ? result.rdap.expiresAt.slice(0, 10) : '—'}
                    </dd>
                    <dt className="text-slate-500">Nameservers</dt>
                    <dd className="font-mono text-slate-900 truncate">
                      {result.rdap.nameservers.slice(0, 2).join(', ') || '—'}
                    </dd>
                  </dl>
                </div>
              )}

              {result.publicDnsRecords.length > 0 && (
                <div className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/50">
                  <div className="text-xs font-semibold text-slate-900">
                    Live Public DNS Answers ({result.publicDnsRecords.length})
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {result.publicDnsRecords.slice(0, 8).map((ans, idx) => (
                      <div
                        key={`${ans.typeName}-${idx}`}
                        className="flex items-center justify-between gap-3 py-0.5 text-xs font-mono"
                      >
                        <span className="text-slate-600 shrink-0">{ans.typeName}</span>
                        <span className="text-slate-900 truncate">{ans.data}</span>
                        <span className="text-slate-400 tabular-nums shrink-0">{ans.TTL}s</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Alternative Suggestions for searched brand */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Suggested Extensions for <code className="font-mono">{brandStem}</code>
              </span>
              <button
                type="button"
                onClick={onOpenCatalog}
                className="text-xs font-semibold text-[#5025D1] hover:underline"
              >
                Compare all {DOMAIN_TLD_CATALOG.length}+ TLDs
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {['com', 'io', 'ai', 'dev', 'shop', 'cloud'].map((tld) => {
                const entry = findTldEntry(tld);
                if (!entry) return null;
                const altFqdn = `${brandStem}.${entry.tld}`;
                const inCart = cart.some((c) => c.fqdn === altFqdn);
                return (
                  <div
                    key={altFqdn}
                    className="p-3 border border-slate-200 rounded-lg flex items-center justify-between gap-2 bg-slate-50/40"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-slate-900 truncate">
                        {altFqdn}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        ${entry.registerUsd.toFixed(2)}/yr
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        inCart
                          ? onOpenCart()
                          : addResultToCart(altFqdn, entry.tld, entry.registerUsd, entry.renewUsd)
                      }
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
                        inCart
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-white text-[#5025D1] border border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {inCart ? 'In Cart' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Three Hostinger-Style Value Pillars: 100+ Extensions, 100-Ad Free Subdomains, Multi-Provider Infra */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                12 Free Subdomain Zones (Earn by Watching Ads)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                No free handouts. Watch {ADS_REQUIRED_FOR_SUBDOMAIN} ads (+10 cr each) to reach{' '}
                {SUBDOMAIN_CREDIT_COST.toLocaleString()} credits.{' '}
                {isAuthenticated && (
                  <span className="font-mono text-slate-700 tabular-nums">
                    Progress: {adsWatched}/{ADS_REQUIRED_FOR_SUBDOMAIN} ads ({credits} cr)
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAds}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D1E20] rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Watch Ads</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y sm:divide-y-0 border-t border-slate-200 pt-2">
            {AXDOMAINS_SUBDOMAIN_ZONES.map((zone) => {
              const activeZone = infra?.cloudflare.activeParentZones.find((z) => z.zone === zone);
              return (
                <div
                  key={zone}
                  className="py-2 flex items-center justify-between gap-3 border-b border-slate-100 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-slate-900">*.{zone}</span>
                    <div className="text-[11px] text-slate-500">
                      {activeZone ? 'Cloudflare Active' : 'Cloudflare DNS'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void runCheck(`${brandStem}.${zone}`)}
                    className="font-semibold text-[#5025D1] hover:underline whitespace-nowrap shrink-0"
                  >
                    Check
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Multi-Provider Real Domain Catalog ({DOMAIN_TLD_CATALOG.length}+ TLDs)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Hostinger &amp; Porkbun real registrar checkout wired into Cloudflare Edge DNS
              </p>
            </div>
            <ShieldCheck className="w-4 h-4 text-[#00B090] shrink-0" aria-hidden="true" />
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-200">
            {featuredTldEntries.slice(0, 6).map((entry) => {
              const fqdn = `${brandStem}.${entry.tld}`;
              const inCart = cart.some((c) => c.fqdn === fqdn);
              return (
                <div key={entry.tld} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-slate-900">.{entry.tld}</span>
                    <span className="text-xs text-slate-500 ml-2.5 truncate">
                      {entry.providers.join(' · ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                      ${entry.registerUsd.toFixed(2)}/yr
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        inCart
                          ? onOpenCart()
                          : addResultToCart(fqdn, entry.tld, entry.registerUsd, entry.renewUsd)
                      }
                      className="text-xs font-semibold text-[#5025D1] hover:underline whitespace-nowrap shrink-0"
                    >
                      {inCart ? 'In Cart' : 'Add to Cart'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 flex items-center justify-between gap-4">
            <span className="text-xs text-slate-500">
              5-step real DNS &amp; registrar verification before Active status.
            </span>
            <button
              type="button"
              onClick={onOpenCatalog}
              className="px-4 py-2 text-xs font-semibold text-[#5025D1] border border-[#5025D1]/30 rounded-lg hover:bg-[#5025D1]/5 whitespace-nowrap shrink-0"
            >
              View All {DOMAIN_TLD_CATALOG.length}+ TLDs
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
