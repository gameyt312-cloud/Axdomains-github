import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Cloud,
  Flame,
  Lock,
  Plus,
  Search,
  Shield,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  createDnsRecord,
  deleteDnsRecord,
  fetchDomainDnsRecords,
  fetchZoneSettings,
  inspectDnsAndTls,
  purgeZoneCache,
  syncZoneSettingsToFirestore,
  updateZoneSettings,
} from '../services/api';
import type {
  DnsInspectResult,
  DnsRecordItem,
  DomainRegistrationItem,
  ZoneSettingsItem,
} from '../types/axdomains';
import {
  CLOUDFLARE_SECURITY_LEVELS,
  CLOUDFLARE_SSL_MODES,
  type CloudflareSecurityLevel,
  type CloudflareSslMode,
} from '../utils/aiSiteUtils';
import { DNS_RECORD_TYPES, type DnsRecordType } from '../utils/domainValidation';

interface DnsSslConsoleViewProps {
  initialDomain: string;
  domains: DomainRegistrationItem[];
  isAuthenticated: boolean;
  onSignIn: () => void;
}

const SSL_MODE_LABELS: Record<CloudflareSslMode, { title: string; desc: string }> = {
  off: { title: 'Off (Not Recommended)', desc: 'Unencrypted HTTP traffic only' },
  flexible: { title: 'Flexible', desc: 'HTTPS to Cloudflare edge, HTTP to origin' },
  full: { title: 'Full', desc: 'Encrypted end-to-end (self-signed origin allowed)' },
  strict: { title: 'Full (Strict)', desc: 'Requires trusted CA / Cloudflare Origin Cert' },
};

const SECURITY_LEVEL_LABELS: Record<CloudflareSecurityLevel, string> = {
  essentially_off: 'Essentially Off',
  low: 'Low',
  medium: 'Medium (Recommended)',
  high: 'High',
  under_attack: "I'm Under Attack!",
};

export function DnsSslConsoleView({
  initialDomain,
  domains,
  isAuthenticated,
  onSignIn,
}: DnsSslConsoleViewProps) {
  const [inspectQuery, setInspectQuery] = useState(initialDomain || 'cloudflare.com');
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectData, setInspectData] = useState<DnsInspectResult | null>(null);

  const [selectedDomainId, setSelectedDomainId] = useState<string>(domains[0]?.id ?? '');
  const [domainRecords, setDomainRecords] = useState<DnsRecordItem[]>([]);
  const [recType, setRecType] = useState<DnsRecordType>('A');
  const [recName, setRecName] = useState('@');
  const [recContent, setRecContent] = useState('');
  const [recTtl, setRecTtl] = useState(300);
  const [recPriority, setRecPriority] = useState(10);
  const [recProxied, setRecProxied] = useState(true);
  const [recSubmitting, setRecSubmitting] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);

  const [zoneSettings, setZoneSettings] = useState<ZoneSettingsItem | null>(null);
  const [zoneUpdating, setZoneUpdating] = useState(false);
  const [zonePurging, setZonePurging] = useState(false);
  const [zoneMessage, setZoneMessage] = useState<string | null>(null);
  const [zoneError, setZoneError] = useState<string | null>(null);

  const selectedDomain = useMemo(
    () => domains.find((d) => d.id === selectedDomainId) ?? null,
    [domains, selectedDomainId],
  );

  useEffect(() => {
    if (initialDomain) {
      setInspectQuery(initialDomain);
      void runInspect(initialDomain);
    }
  }, [initialDomain]);

  useEffect(() => {
    if (!selectedDomainId && domains.length > 0) {
      setSelectedDomainId(domains[0].id);
    }
  }, [domains, selectedDomainId]);

  useEffect(() => {
    if (isAuthenticated && selectedDomainId) {
      void loadDomainRecords(selectedDomainId);
      void loadZoneSettings(selectedDomainId);
    } else {
      setDomainRecords([]);
      setZoneSettings(null);
    }
  }, [isAuthenticated, selectedDomainId]);

  async function runInspect(target: string) {
    const trimmed = target.trim();
    if (!trimmed) return;
    setInspectLoading(true);
    setInspectError(null);
    try {
      const data = await inspectDnsAndTls(trimmed);
      setInspectData(data);
    } catch (err) {
      setInspectData(null);
      setInspectError(err instanceof Error ? err.message : 'Unable to inspect DNS and TLS.');
    } finally {
      setInspectLoading(false);
    }
  }

  async function loadDomainRecords(domainId: string) {
    try {
      const data = await fetchDomainDnsRecords(domainId);
      setDomainRecords(data.records);
    } catch {
      setDomainRecords([]);
    }
  }

  async function loadZoneSettings(domainId: string) {
    setZoneError(null);
    try {
      const data = await fetchZoneSettings(domainId);
      setZoneSettings(data.settings);
    } catch {
      setZoneSettings(null);
    }
  }

  async function handleUpdateZone(
    patch: Partial<
      Pick<
        ZoneSettingsItem,
        'sslMode' | 'alwaysUseHttps' | 'autoHttpsRewrites' | 'securityLevel' | 'browserIntegrityCheck'
      >
    >,
  ) {
    if (!selectedDomainId) return;
    setZoneUpdating(true);
    setZoneError(null);
    setZoneMessage(null);
    try {
      const res = await updateZoneSettings(selectedDomainId, patch);
      setZoneSettings(res.settings);
      await syncZoneSettingsToFirestore(res.settings);
      setZoneMessage(
        res.note ||
          (res.settings.cloudflareSynced
            ? 'Updated live on Cloudflare Edge & saved to Cloud Firestore.'
            : 'Saved to AXDOMAINS Cloud settings.'),
      );
    } catch (err) {
      setZoneError(err instanceof Error ? err.message : 'Failed to update Cloudflare edge settings.');
    } finally {
      setZoneUpdating(false);
    }
  }

  async function handlePurgeCache() {
    if (!selectedDomainId) return;
    setZonePurging(true);
    setZoneError(null);
    setZoneMessage(null);
    try {
      const res = await purgeZoneCache(selectedDomainId);
      setZoneSettings(res.settings);
      setZoneMessage(`Purged all Cloudflare edge cache for ${selectedDomain?.fqdn ?? 'zone'}.`);
    } catch (err) {
      setZoneError(err instanceof Error ? err.message : 'Unable to purge Cloudflare cache.');
    } finally {
      setZonePurging(false);
    }
  }

  async function handleCreateRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDomainId) return;
    setRecSubmitting(true);
    setRecError(null);
    try {
      const res = await createDnsRecord(selectedDomainId, {
        type: recType,
        name: recName,
        content: recContent,
        ttl: recTtl,
        priority: recPriority,
        proxied: recProxied,
      });
      setDomainRecords((prev) => [...prev, res.record]);
      setRecContent('');
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Failed to create DNS record.');
    } finally {
      setRecSubmitting(false);
    }
  }

  async function handleDeleteRecord(recordId: string) {
    if (!selectedDomainId) return;
    setRecError(null);
    try {
      await deleteDnsRecord(selectedDomainId, recordId);
      setDomainRecords((prev) => prev.filter((r) => r.id !== recordId));
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Failed to delete DNS record.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Cloudflare Edge Zone SSL/TLS & Security Console */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
      >
        <div className="bg-[#1D1E20] text-white px-6 py-5 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F38020]">
              <Cloud className="w-4 h-4" aria-hidden="true" />
              <span>Cloudflare Edge Zone Control</span>
            </div>
            <h1 className="text-xl font-bold text-white">
              SSL/TLS Encryption, WAF Security &amp; Cache Purge
            </h1>
            <p className="text-xs text-slate-300">
              Manage Cloudflare SSL encryption mode, HTTPS redirects, DDoS protection level, and
              global edge cache per domain.
            </p>
          </div>

          {isAuthenticated && domains.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div>
                <label htmlFor="dns-domain-select" className="sr-only">
                  Select registered domain
                </label>
                <select
                  id="dns-domain-select"
                  value={selectedDomainId}
                  onChange={(e) => setSelectedDomainId(e.target.value)}
                  className="h-10 px-3 bg-[#26282B] border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-[#F38020]"
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fqdn} ({d.status})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={zonePurging}
                onClick={() => void handlePurgeCache()}
                className="h-10 px-4 bg-[#F38020] text-white text-xs font-semibold rounded-lg hover:bg-[#DC6E12] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{zonePurging ? 'Purging Cache...' : 'Purge Everything'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="p-6">
          {!isAuthenticated ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-4">
              <span className="text-xs text-slate-600">
                Sign in to manage Cloudflare DNS records, SSL modes, and security edge settings.
              </span>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 bg-[#5025D1] text-white text-xs font-semibold rounded-lg hover:bg-[#431EB5] transition-colors shrink-0"
              >
                Sign In with Google
              </button>
            </div>
          ) : domains.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Register a domain or redeem credits for an AXDOMAINS subdomain to configure
              Cloudflare zone edge controls.
            </p>
          ) : zoneSettings ? (
            <div className="space-y-6">
              {/* Zone Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50">
                  <div className="text-slate-500">Selected Zone</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5 truncate">
                    {selectedDomain?.fqdn}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50">
                  <div className="text-slate-500">Cloudflare Nameservers</div>
                  <div className="font-mono text-slate-900 mt-0.5 truncate">
                    {selectedDomain?.nameservers?.length
                      ? selectedDomain.nameservers.join(', ')
                      : 'Awaiting Zone Assignment'}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50">
                  <div className="text-slate-500">Edge API Sync</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {zoneSettings.cloudflareSynced
                      ? 'Synced with Cloudflare API v4'
                      : 'Cloud Config Saved (API Pending)'}
                  </div>
                </div>
              </div>

              {/* SSL/TLS Encryption Mode Grid */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  SSL/TLS Encryption Mode
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {CLOUDFLARE_SSL_MODES.map((mode) => {
                    const selected = zoneSettings.sslMode === mode;
                    const meta = SSL_MODE_LABELS[mode];
                    return (
                      <button
                        key={mode}
                        type="button"
                        disabled={zoneUpdating}
                        onClick={() => void handleUpdateZone({ sslMode: mode })}
                        className={`p-3.5 rounded-xl border text-left transition-all ${
                          selected
                            ? 'border-[#F38020] bg-orange-50/60 ring-1 ring-[#F38020]'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">{meta.title}</span>
                          {selected && (
                            <CheckCircle2
                              className="w-3.5 h-3.5 text-[#F38020] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">{meta.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Security Level & Edge Toggles */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-200">
                <div className="lg:col-span-4 space-y-2">
                  <label
                    htmlFor="cf-security-level"
                    className="block text-xs font-bold text-slate-900 uppercase tracking-wider"
                  >
                    WAF Security Level
                  </label>
                  <select
                    id="cf-security-level"
                    disabled={zoneUpdating}
                    value={zoneSettings.securityLevel}
                    onChange={(e) =>
                      void handleUpdateZone({
                        securityLevel: e.target.value as CloudflareSecurityLevel,
                      })
                    }
                    className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                  >
                    {CLOUDFLARE_SECURITY_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {SECURITY_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500">
                    Controls Cloudflare challenge strictness for visitor IP reputation.
                  </p>
                </div>

                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      key: 'alwaysUseHttps' as const,
                      label: 'Always Use HTTPS',
                      desc: 'Redirect all HTTP requests to HTTPS',
                      value: zoneSettings.alwaysUseHttps,
                    },
                    {
                      key: 'autoHttpsRewrites' as const,
                      label: 'Auto HTTPS Rewrites',
                      desc: 'Upgrade mixed HTTP links safely',
                      value: zoneSettings.autoHttpsRewrites,
                    },
                    {
                      key: 'browserIntegrityCheck' as const,
                      label: 'Browser Integrity',
                      desc: 'Block abusive automated HTTP headers',
                      value: zoneSettings.browserIntegrityCheck,
                    },
                  ].map((toggle) => (
                    <button
                      key={toggle.key}
                      type="button"
                      disabled={zoneUpdating}
                      onClick={() => void handleUpdateZone({ [toggle.key]: !toggle.value })}
                      className="p-3.5 border border-slate-200 rounded-xl text-left hover:bg-slate-50 transition-colors flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-[#F38020]" aria-hidden="true" />
                          <span>{toggle.label}</span>
                        </span>
                        <span
                          className={`text-[11px] font-mono font-bold ${
                            toggle.value ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {toggle.value ? 'ON' : 'OFF'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">{toggle.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {zoneMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                  {zoneMessage}
                </div>
              )}

              {zoneError && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                >
                  {zoneError}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-4">Loading Cloudflare zone settings...</p>
          )}
        </div>
      </motion.section>

      {/* Authoritative Cloudflare DNS Editor */}
      {isAuthenticated && domains.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Authoritative Cloudflare DNS Records</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Create and remove A, AAAA, CNAME, MX, and TXT records with orange-cloud proxy control.
            </p>
          </div>

          <form onSubmit={handleCreateRecord} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2">
              <label htmlFor="rec-type" className="block text-xs font-semibold text-slate-700 mb-1">
                Type
              </label>
              <select
                id="rec-type"
                value={recType}
                onChange={(e) => setRecType(e.target.value as DnsRecordType)}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
              >
                {DNS_RECORD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rec-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Name
              </label>
              <input
                id="rec-name"
                type="text"
                required
                value={recName}
                onChange={(e) => setRecName(e.target.value)}
                placeholder="@ or www"
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
              />
            </div>
            <div className="sm:col-span-4">
              <label
                htmlFor="rec-content"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Target / Value
              </label>
              <input
                id="rec-content"
                type="text"
                required
                value={recContent}
                onChange={(e) => setRecContent(e.target.value)}
                placeholder={
                  recType === 'A'
                    ? '76.76.21.21'
                    : recType === 'MX'
                      ? 'mx1.forwardemail.net'
                      : 'Value'
                }
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rec-ttl" className="block text-xs font-semibold text-slate-700 mb-1">
                {recType === 'MX' ? 'Priority' : 'TTL (sec)'}
              </label>
              {recType === 'MX' ? (
                <input
                  id="rec-ttl"
                  type="number"
                  min={0}
                  max={65535}
                  value={recPriority}
                  onChange={(e) => setRecPriority(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 tabular-nums"
                />
              ) : (
                <input
                  id="rec-ttl"
                  type="number"
                  min={60}
                  max={86400}
                  value={recTtl}
                  onChange={(e) => setRecTtl(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 tabular-nums"
                />
              )}
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={recSubmitting}
                className="w-full h-9 px-3 bg-[#F38020] text-white text-xs font-semibold rounded-lg hover:bg-[#DC6E12] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Record</span>
              </button>
            </div>
            <div className="sm:col-span-12 flex items-center gap-2 text-xs text-slate-600">
              <input
                id="rec-proxied"
                type="checkbox"
                checked={recProxied}
                onChange={(e) => setRecProxied(e.target.checked)}
                className="rounded border-slate-300"
              />
              <label htmlFor="rec-proxied" className="inline-flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-[#F38020]" aria-hidden="true" />
                <span>
                  Proxied through Cloudflare Edge &amp; Universal SSL (for A / AAAA / CNAME)
                </span>
              </label>
            </div>
          </form>

          {recError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
            >
              {recError}
            </div>
          )}

          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3">Type</th>
                  <th className="py-2.5 px-3">Host</th>
                  <th className="py-2.5 px-3">Content</th>
                  <th className="py-2.5 px-3">Proxy</th>
                  <th className="py-2.5 px-3">TTL</th>
                  <th className="py-2.5 px-3">Propagation</th>
                  <th className="py-2.5 pl-3 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {domainRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500 font-sans">
                      No Cloudflare DNS records saved for this domain yet.
                    </td>
                  </tr>
                ) : (
                  domainRecords.map((rec) => (
                    <tr key={rec.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{rec.type}</td>
                      <td className="py-2.5 px-3 text-slate-700">{rec.name}</td>
                      <td className="py-2.5 px-3 text-slate-900 break-all">{rec.content}</td>
                      <td className="py-2.5 px-3 font-sans">
                        <span className={rec.proxied ? 'text-[#F38020] font-semibold' : 'text-slate-500'}>
                          {rec.proxied ? 'Proxied' : 'DNS Only'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-600">{rec.ttl}s</td>
                      <td className="py-2.5 px-3 font-sans">
                        {rec.propagated ? 'Propagated' : 'Pending'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteRecord(rec.id)}
                          aria-label={`Delete ${rec.type} record ${rec.name}`}
                          className="p-1 text-slate-500 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Live Public DNS & SSL/TLS Probe */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Live Public DNS &amp; TLSv1.3 Handshake Inspector
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Queries live public DNS-over-HTTPS (1.1.1.1 / 8.8.8.8) and establishes a real TLSv1.3
            handshake on port 443 to verify certificate validity and HTTP reachability.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runInspect(inspectQuery);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="flex-1">
            <label htmlFor="dns-inspect-input" className="sr-only">
              Domain to inspect
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="dns-inspect-input"
                type="text"
                value={inspectQuery}
                onChange={(e) => setInspectQuery(e.target.value)}
                placeholder="Enter domain e.g. cloudflare.com"
                className="w-full h-10 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={inspectLoading}
            className="h-10 px-5 bg-[#5025D1] text-white text-xs font-semibold rounded-lg hover:bg-[#431EB5] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {inspectLoading ? 'Probing DNS & TLS...' : 'Inspect Public DNS & SSL'}
          </button>
        </form>

        {inspectError && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
          >
            {inspectError}
          </div>
        )}

        {inspectData && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2 border-t border-slate-200">
            <div className="lg:col-span-5 border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>HTTPS &amp; TLS Certificate</span>
                </span>
                {inspectData.tls.tlsValid ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Valid SSL</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                    <XCircle className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                    <span>Unverified</span>
                  </span>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-y-2 text-xs">
                <dt className="text-slate-500">Resolved IPv4</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {inspectData.tls.resolvedIp ?? 'None'}
                </dd>
                <dt className="text-slate-500">HTTPS Status</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {inspectData.tls.httpsStatus ?? 'No response'}
                </dd>
                <dt className="text-slate-500">TLS Protocol</dt>
                <dd className="font-mono text-slate-900">{inspectData.tls.protocol ?? '—'}</dd>
                <dt className="text-slate-500">Certificate Issuer</dt>
                <dd className="text-slate-900 truncate">{inspectData.tls.issuer ?? '—'}</dd>
                <dt className="text-slate-500">Common Name</dt>
                <dd className="font-mono text-slate-900 truncate">
                  {inspectData.tls.subjectCn ?? '—'}
                </dd>
                <dt className="text-slate-500">Days Remaining</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {inspectData.tls.daysRemaining !== null
                    ? `${inspectData.tls.daysRemaining} days`
                    : '—'}
                </dd>
              </dl>

              {inspectData.tls.error && (
                <p className="text-xs text-red-700 pt-1">{inspectData.tls.error}</p>
              )}
            </div>

            <div className="lg:col-span-7 border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  Public DNS Records ({inspectData.dns.records.length})
                </span>
                <span className="text-slate-500">{inspectData.dns.provider}</span>
              </div>

              {inspectData.dns.records.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No A, AAAA, CNAME, MX, TXT, or NS records returned in public DNS.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 pr-3">Type</th>
                        <th className="py-1.5 px-3">Name</th>
                        <th className="py-1.5 px-3">Content</th>
                        <th className="py-1.5 pl-3 text-right">TTL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {inspectData.dns.records.map((rec, idx) => (
                        <tr key={`${rec.typeName}-${rec.name}-${idx}`}>
                          <td className="py-1.5 pr-3 font-semibold text-slate-800">
                            {rec.typeName}
                          </td>
                          <td className="py-1.5 px-3 text-slate-600 max-w-[140px] truncate">
                            {rec.name}
                          </td>
                          <td className="py-1.5 px-3 text-slate-900 break-all">{rec.data}</td>
                          <td className="py-1.5 pl-3 text-right text-slate-500 tabular-nums">
                            {rec.TTL}s
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
