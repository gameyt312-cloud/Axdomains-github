import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Globe, Search, ShoppingCart, XCircle } from 'lucide-react';
import { checkDomainAvailability } from '../services/api';
import type { AvailabilityCheckResult, CartItem } from '../types/axdomains';
import { AXDOMAINS_SUBDOMAIN_ZONES, DOMAIN_TLD_CATALOG, type TldCatalogEntry } from '../utils/domainCatalog';
import { SUBDOMAIN_CREDIT_COST } from '../utils/domainValidation';

interface TldCatalogViewProps {
  cart: CartItem[];
  onAddToCart: (item: CartItem) => void;
  onRedeemSubdomain: (fqdn: string) => void;
  onOpenCart: () => void;
}

const CATEGORIES = [
  'All',
  'Popular',
  'Tech & Dev',
  'Business',
  'E-Commerce',
  'Creative & Media',
  'Country & Geo',
  'Finance & Web3',
  'Free Subdomains',
] as const;

type CatalogCategoryFilter = (typeof CATEGORIES)[number];

export function TldCatalogView({
  cart,
  onAddToCart,
  onRedeemSubdomain,
  onOpenCart,
}: TldCatalogViewProps) {
  const [brandLabel, setBrandLabel] = useState('mybrand');
  const [tldFilter, setTldFilter] = useState('');
  const [category, setCategory] = useState<CatalogCategoryFilter>('All');
  const [providerFilter, setProviderFilter] = useState<string>('All');
  const [checkingFqdn, setCheckingFqdn] = useState<string | null>(null);
  const [liveChecks, setLiveChecks] = useState<Record<string, AvailabilityCheckResult>>({});

  const sanitizedLabel = useMemo(() => {
    const clean = brandLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '');
    return clean.length >= 3 ? clean : 'mybrand';
  }, [brandLabel]);

  const filteredTlds = useMemo(() => {
    if (category === 'Free Subdomains') return [];
    return DOMAIN_TLD_CATALOG.filter((entry) => {
      const catMatch = category === 'All' || entry.category === category;
      const q = tldFilter.trim().toLowerCase().replace(/^\./, '');
      const textMatch = !q || entry.tld.includes(q) || entry.category.toLowerCase().includes(q);
      const provMatch =
        providerFilter === 'All' ||
        entry.providers.some((p) => p.toLowerCase() === providerFilter.toLowerCase());
      return catMatch && textMatch && provMatch;
    });
  }, [category, tldFilter, providerFilter]);

  const filteredSubdomains = useMemo(() => {
    if (category !== 'All' && category !== 'Free Subdomains') return [];
    const q = tldFilter.trim().toLowerCase();
    return AXDOMAINS_SUBDOMAIN_ZONES.filter((zone) => !q || zone.includes(q));
  }, [category, tldFilter]);

  async function handleLiveCheck(fqdn: string) {
    setCheckingFqdn(fqdn);
    try {
      const res = await checkDomainAvailability(fqdn);
      setLiveChecks((prev) => ({ ...prev, [fqdn]: res }));
    } catch {
      // Leave unchecked
    } finally {
      setCheckingFqdn(null);
    }
  }

  function isInCart(fqdn: string) {
    return cart.some((c) => c.fqdn === fqdn);
  }

  function handleAddTld(entry: TldCatalogEntry) {
    const fqdn = `${sanitizedLabel}.${entry.tld}`;
    const defaultProvider = (
      entry.providers.includes('Hostinger')
        ? 'hostinger'
        : entry.providers[0].toLowerCase()
    ) as CartItem['provider'];

    onAddToCart({
      fqdn,
      tld: entry.tld,
      kind: 'premium',
      years: 1,
      registerUsd: entry.registerUsd,
      renewUsd: entry.renewUsd,
      provider: defaultProvider,
      whoisPrivacy: true,
    });
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              112+ Real TLD Extensions &amp; 12 Free Subdomain Zones
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Registered through verified Hostinger &amp; Porkbun registrar APIs and wired to
              Cloudflare Edge DNS &amp; SSL with live RDAP lookup.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenCart}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#5025D1] rounded-lg hover:bg-[#431EB5] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <ShoppingCart className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Cart ({cart.length})</span>
          </button>
        </div>

        {/* Brand Name Preview + Search Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-200">
          <div className="md:col-span-5">
            <label htmlFor="catalog-brand-input" className="block text-xs font-semibold text-slate-700 mb-1">
              Domain Name Prefix
            </label>
            <div className="relative">
              <Globe
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="catalog-brand-input"
                type="text"
                value={brandLabel}
                onChange={(e) => setBrandLabel(e.target.value)}
                placeholder="mybrand"
                className="w-full h-10 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
              />
            </div>
          </div>

          <div className="md:col-span-4">
            <label htmlFor="catalog-tld-filter" className="block text-xs font-semibold text-slate-700 mb-1">
              Filter Extension
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="catalog-tld-filter"
                type="text"
                value={tldFilter}
                onChange={(e) => setTldFilter(e.target.value)}
                placeholder="e.g. com, ai, io, dev, shop..."
                className="w-full h-10 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="catalog-provider-filter" className="block text-xs font-semibold text-slate-700 mb-1">
              Registrar Provider
            </label>
            <select
              id="catalog-provider-filter"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
            >
              <option value="All">All Registrars (Hostinger &amp; Porkbun)</option>
              <option value="Hostinger">Hostinger</option>
              <option value="Porkbun">Porkbun</option>
            </select>
          </div>
        </div>

        {/* Category Segmented Filter */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Free Subdomains Section */}
        {filteredSubdomains.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Free Subdomain Zones ({filteredSubdomains.length}) — Redeem with 1,000 Ad Credits
              </h2>
              <span className="text-xs font-mono text-slate-500">Cloudflare DNS + SSL</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredSubdomains.map((zone) => {
                const fqdn = `${sanitizedLabel}.${zone}`;
                const check = liveChecks[fqdn];
                return (
                  <div
                    key={zone}
                    className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3 bg-slate-50/40"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900 truncate">
                          {fqdn}
                        </span>
                        <span className="text-xs font-mono font-semibold text-[#5025D1] whitespace-nowrap shrink-0">
                          {SUBDOMAIN_CREDIT_COST.toLocaleString()} cr
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Cloudflare Public DNS · Real SSL
                      </div>
                      {check && (
                        <div className="text-xs font-medium flex items-center gap-1 pt-0.5">
                          {check.available ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="text-emerald-700">Available</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                              <span className="text-red-700">Taken</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={checkingFqdn === fqdn}
                        onClick={() => void handleLiveCheck(fqdn)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        {checkingFqdn === fqdn ? 'Checking...' : 'Check'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRedeemSubdomain(fqdn)}
                        className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D1E20] rounded-md hover:bg-slate-800 whitespace-nowrap"
                      >
                        Redeem 1,000 cr
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 112+ Real TLD Catalog Table */}
        {category !== 'Free Subdomains' && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Real ICANN Top-Level Domains ({filteredTlds.length} showing)
              </h2>
              <span className="text-xs text-slate-500">WHOIS privacy included</span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-3 px-4">Domain Preview</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Supported Providers</th>
                    <th className="py-3 px-4">1st Year</th>
                    <th className="py-3 px-4">Renewal</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTlds.map((entry) => {
                    const fqdn = `${sanitizedLabel}.${entry.tld}`;
                    const check = liveChecks[fqdn];
                    const added = isInCart(fqdn);

                    return (
                      <tr key={entry.tld} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-sm text-slate-900">{fqdn}</div>
                          {check && (
                            <div className="mt-0.5 flex items-center gap-1">
                              {check.available === true ? (
                                <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> Available via RDAP/DNS
                                </span>
                              ) : check.available === false ? (
                                <span className="text-red-700 font-medium inline-flex items-center gap-1">
                                  <XCircle className="w-3 h-3" /> Registered
                                </span>
                              ) : (
                                <span className="text-amber-700">Check inconclusive</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{entry.category}</td>
                        <td className="py-3 px-4 text-slate-700 font-mono">
                          {entry.providers.join(' · ')}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          ${entry.registerUsd.toFixed(2)}/yr
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          ${entry.renewUsd.toFixed(2)}/yr
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={checkingFqdn === fqdn}
                              onClick={() => void handleLiveCheck(fqdn)}
                              className="px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                            >
                              {checkingFqdn === fqdn ? '...' : 'Check'}
                            </button>
                            {added ? (
                              <button
                                type="button"
                                onClick={onOpenCart}
                                className="px-3 py-1.5 font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>In Cart</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={check?.available === false}
                                onClick={() => handleAddTld(entry)}
                                className="px-3 py-1.5 font-semibold text-white bg-[#5025D1] rounded-md hover:bg-[#431EB5] disabled:opacity-40 whitespace-nowrap"
                              >
                                Add to Cart
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
