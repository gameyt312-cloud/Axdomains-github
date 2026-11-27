import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Code2,
  ExternalLink,
  Globe,
  Laptop,
  RefreshCw,
  Smartphone,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  aiGenerateWebsite,
  fetchUserHostedSites,
  saveHostingSiteConfig,
  syncHostedSiteToFirestore,
} from '../services/api';
import type { DomainRegistrationItem, HostedSiteItem } from '../types/axdomains';
import {
  AI_SITE_STYLE_PRESETS,
  sanitizeGeneratedSiteHtml,
  type AiSiteStylePresetId,
} from '../utils/aiSiteUtils';

interface HostingSetupViewProps {
  initialDomainId?: string;
  domains: DomainRegistrationItem[];
  isAuthenticated: boolean;
  userUid?: string;
  onSignIn: () => void;
}

const HOSTING_GUIDES = [
  {
    name: 'Cloudflare Pages',
    recordType: 'CNAME',
    host: '@ or www',
    target: '<project>.pages.dev',
    notes: 'Automatic Universal SSL and edge caching included once DNS points to Pages.',
  },
  {
    name: 'Vercel Hosting',
    recordType: 'A / CNAME',
    host: '@ / www',
    target: '76.76.21.21 / cname.vercel-dns.com',
    notes: 'Add your domain in Vercel Project Settings -> Domains after DNS creation.',
  },
  {
    name: 'GitHub Pages',
    recordType: 'A + CNAME',
    host: '@ + www',
    target: '185.199.108.153 / <username>.github.io',
    notes: 'Enable Enforce HTTPS in your repository Pages settings once DNS resolves.',
  },
  {
    name: 'Custom VPS / Nginx / Caddy',
    recordType: 'A',
    host: '@',
    target: '<your-public-server-ipv4>',
    notes: 'Ensure ports 80 and 443 are open and terminate TLS with Let’s Encrypt or Cloudflare Origin Cert.',
  },
];

const QUICK_PLAYER_PROMPTS: Array<{
  label: string;
  preset: AiSiteStylePresetId;
  prompt: string;
}> = [
  {
    label: 'Gaming Clan & SMP Hub',
    preset: 'gaming_clan',
    prompt:
      'Build an esports & Minecraft SMP clan portal named Vanguard SMP with server IP play.vanguard.axdomains.net, live season standings, rank perks, rules FAQ, and tournament schedule.',
  },
  {
    label: 'SaaS Product Launch',
    preset: 'saas_product',
    prompt:
      'Build a modern cloud developer analytics SaaS landing page with transparent monthly pricing tiers, API latency highlights, and architecture overview.',
  },
  {
    label: 'Creator Merch Storefront',
    preset: 'online_store',
    prompt:
      'Build a sleek digital gaming peripherals storefront with featured mechanical keyboards, studio headsets, global shipping specs, and warranty FAQ.',
  },
];

const DEFAULT_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AXDOMAINS Cloud Hosting</title><style>body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:48px 24px;background:#f8fafc;color:#0f172a;line-height:1.6}main{max-width:720px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:36px}h1{margin:0 0 12px;font-size:28px;letter-spacing:-0.02em}p{color:#475569;margin:0 0 16px}.meta{font-family:ui-monospace,monospace;font-size:13px;background:#f1f5f9;padding:12px 16px;border-radius:8px;color:#334155}</style></head><body><main><h1>Ready for AI Site Generation</h1><p>Describe your game server, clan, storefront, or app above and generate a complete responsive website saved directly to AXDOMAINS Cloud.</p><div class="meta">Storage Mode: 100% Cloud · Zero Local Device Files</div></main></body></html>';

export function HostingSetupView({
  initialDomainId,
  domains,
  isAuthenticated,
  userUid,
  onSignIn,
}: HostingSetupViewProps) {
  const [selectedDomainId, setSelectedDomainId] = useState(
    initialDomainId || domains[0]?.id || 'cloud_staging',
  );
  const [prompt, setPrompt] = useState(QUICK_PLAYER_PROMPTS[0].prompt);
  const [stylePreset, setStylePreset] = useState<AiSiteStylePresetId>('gaming_clan');
  const [siteTitle, setSiteTitle] = useState('Vanguard SMP — Official Cloud Portal');
  const [customOriginUrl, setCustomOriginUrl] = useState('');
  const [htmlContent, setHtmlContent] = useState(DEFAULT_HTML);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [showCodeEditor, setShowCodeEditor] = useState(false);

  const [savedSites, setSavedSites] = useState<HostedSiteItem[]>([]);
  const [aiConfigured, setAiConfigured] = useState<boolean>(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [savedFqdn, setSavedFqdn] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stagingFqdn = useMemo(
    () => `player-${(userUid ?? 'cloud').slice(0, 8).toLowerCase()}.axdomains.net`,
    [userUid],
  );

  const activeFqdn = useMemo(() => {
    if (selectedDomainId === 'cloud_staging') return stagingFqdn;
    return domains.find((d) => d.id === selectedDomainId)?.fqdn ?? stagingFqdn;
  }, [domains, selectedDomainId, stagingFqdn]);

  useEffect(() => {
    if (initialDomainId) {
      setSelectedDomainId(initialDomainId);
    } else if (selectedDomainId !== 'cloud_staging' && !domains.some((d) => d.id === selectedDomainId)) {
      setSelectedDomainId(domains[0]?.id ?? 'cloud_staging');
    }
  }, [initialDomainId, domains, selectedDomainId]);

  useEffect(() => {
    if (!isAuthenticated) {
      setSavedSites([]);
      return;
    }
    void loadHostedSites();
  }, [isAuthenticated]);

  async function loadHostedSites() {
    try {
      const res = await fetchUserHostedSites();
      setSavedSites(res.sites);
      setAiConfigured(res.aiConfigured);
      const match = res.sites.find((s) => s.fqdn === activeFqdn) ?? res.sites[0];
      if (match) {
        setSiteTitle(match.title);
        setHtmlContent(match.htmlContent || DEFAULT_HTML);
        setCustomOriginUrl(match.customOriginUrl || '');
        if (match.prompt) setPrompt(match.prompt);
      }
    } catch {
      // Handled gracefully
    }
  }

  function handleSelectSiteFromCloud(site: HostedSiteItem) {
    const matchedDomain = domains.find((d) => d.fqdn === site.fqdn);
    setSelectedDomainId(matchedDomain ? matchedDomain.id : 'cloud_staging');
    setSiteTitle(site.title);
    setHtmlContent(site.htmlContent || DEFAULT_HTML);
    setCustomOriginUrl(site.customOriginUrl || '');
    if (site.prompt) setPrompt(site.prompt);
    setAiSummary(`Loaded cloud site bundle for ${site.fqdn}.`);
    setSavedFqdn(site.fqdn);
  }

  async function handleGenerateAiSite(refineExisting: boolean) {
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    setGenerating(true);
    setError(null);
    setAiSummary(null);
    setSavedFqdn(null);
    try {
      const res = await aiGenerateWebsite({
        domainId: selectedDomainId || 'cloud_staging',
        prompt,
        stylePreset,
        existingHtml: refineExisting ? htmlContent : undefined,
      });
      setSiteTitle(res.site.title);
      setHtmlContent(res.site.htmlContent);
      setSavedFqdn(res.site.fqdn);
      setAiSummary(res.summary);
      setSavedSites((prev) => [res.site, ...prev.filter((s) => s.fqdn !== res.site.fqdn)]);
      await syncHostedSiteToFirestore(res.site);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate website with AI.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveHosting(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    setSaving(true);
    setError(null);
    setSavedFqdn(null);
    try {
      const res = await saveHostingSiteConfig(selectedDomainId || 'cloud_staging', {
        title: siteTitle,
        htmlContent,
        customOriginUrl,
        prompt,
        stylePreset,
      });
      setSavedFqdn(res.fqdn);
      setSavedSites((prev) => [res.site, ...prev.filter((s) => s.fqdn !== res.site.fqdn)]);
      await syncHostedSiteToFirestore(res.site);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save cloud hosting configuration.');
    } finally {
      setSaving(false);
    }
  }

  const sanitizedPreviewHtml = useMemo(
    () => sanitizeGeneratedSiteHtml(htmlContent),
    [htmlContent],
  );

  return (
    <div className="space-y-6">
      {/* AI Website Builder Studio (Cloud Hosting) */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
      >
        <div className="bg-[#1D1E20] text-white p-6 sm:p-7 border-b border-slate-800">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-300">
                <span className="inline-flex items-center gap-1.5 text-[#F38020] font-semibold">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>AI Website Builder &amp; Cloud Hosting</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">100% Cloud Specs (Zero Local Storage)</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Build &amp; Host Your Website with AI
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
                Describe any game server portal, player clan hub, store, or SaaS page. Gemini AI
                builds a responsive site saved strictly in Google Cloud Firestore &amp; AXDOMAINS
                Cloud — never stored on your phone or PC.
              </p>
            </div>

            {isAuthenticated && (
              <div className="shrink-0">
                <label
                  htmlFor="hosting-domain-select"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  Deploy Target Domain
                </label>
                <select
                  id="hosting-domain-select"
                  value={selectedDomainId}
                  onChange={(e) => setSelectedDomainId(e.target.value)}
                  className="h-10 px-3 bg-[#26282B] border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
                >
                  <option value="cloud_staging">
                    {stagingFqdn} (Cloud Hosting Slot)
                  </option>
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fqdn} ({d.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        <div className="p-6 space-y-6">
          {!isAuthenticated ? (
            <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900">
                  Sign in to launch the Cloud AI Website Builder
                </div>
                <p className="text-xs text-slate-600">
                  All generated HTML bundles, prompts, and hosted pages are synced exclusively to
                  your Cloud Firestore workspace with zero phone/PC storage.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="px-5 py-2.5 bg-[#5025D1] text-white text-xs font-semibold rounded-lg hover:bg-[#431EB5] transition-colors whitespace-nowrap shrink-0"
              >
                Sign In with Google
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Left Column: AI Prompt & Controls */}
              <div className="xl:col-span-5 space-y-4">
                {!aiConfigured && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                    Server <code className="font-mono">GEMINI_API_KEY</code> is not configured in
                    Settings &gt; Secrets. Configure it to generate sites via Gemini AI, or edit HTML
                    manually below.
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Quick Player &amp; App Prompts
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_PLAYER_PROMPTS.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => {
                          setPrompt(tpl.prompt);
                          setStylePreset(tpl.preset);
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-800 transition-colors"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ai-style-preset"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Website Style Preset
                  </label>
                  <select
                    id="ai-style-preset"
                    value={stylePreset}
                    onChange={(e) => setStylePreset(e.target.value as AiSiteStylePresetId)}
                    className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                  >
                    {AI_SITE_STYLE_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ai-site-prompt"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Describe Your Website or Refinement
                  </label>
                  <textarea
                    id="ai-site-prompt"
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g. Build a competitive Valorant clan site with tournament roster, Discord join info, and dark orange highlights..."
                    className="w-full p-3 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
                  />
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerateAiSite(false)}
                    className="flex-1 h-10 px-4 bg-[#5025D1] text-white text-xs font-semibold rounded-lg hover:bg-[#431EB5] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{generating ? 'Building with AI...' : 'Build Website with AI'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerateAiSite(true)}
                    className="h-10 px-3.5 bg-white text-slate-800 border border-slate-300 text-xs font-semibold rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Refine Current</span>
                  </button>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                  >
                    {error}
                  </div>
                )}

                {aiSummary && (
                  <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-lg text-xs text-indigo-950 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#5025D1]" aria-hidden="true" />
                      <span>AI Build Deployed to Cloud</span>
                    </div>
                    <p>{aiSummary}</p>
                  </div>
                )}

                {/* Manual Title / Origin / Save Form */}
                <form onSubmit={handleSaveHosting} className="pt-4 border-t border-slate-200 space-y-3">
                  <div>
                    <label
                      htmlFor="site-title"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Site Title
                    </label>
                    <input
                      id="site-title"
                      type="text"
                      value={siteTitle}
                      onChange={(e) => setSiteTitle(e.target.value)}
                      className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="site-origin"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Optional External Origin URL
                    </label>
                    <input
                      id="site-origin"
                      type="url"
                      value={customOriginUrl}
                      onChange={(e) => setCustomOriginUrl(e.target.value)}
                      placeholder="https://my-app.pages.dev"
                      className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowCodeEditor((v) => !v)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                      <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{showCodeEditor ? 'Hide HTML Source' : 'Edit HTML Source'}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 bg-[#1D1E20] text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 inline-flex items-center gap-1.5"
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{saving ? 'Saving to Cloud...' : 'Save to Cloud'}</span>
                    </button>
                  </div>

                  {showCodeEditor && (
                    <div>
                      <label htmlFor="site-html" className="sr-only">
                        Hosted HTML Document
                      </label>
                      <textarea
                        id="site-html"
                        rows={7}
                        value={htmlContent}
                        onChange={(e) => setHtmlContent(e.target.value)}
                        className="w-full p-3 bg-slate-900 text-slate-100 border border-slate-700 rounded-lg text-[11px] font-mono"
                      />
                    </div>
                  )}
                </form>

                {savedSites.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Cloud-Hosted Sites ({savedSites.length})
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {savedSites.map((site) => (
                        <div
                          key={site.fqdn}
                          className="p-2.5 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs bg-slate-50/50"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-slate-900 truncate">
                              {site.fqdn}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{site.title}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSelectSiteFromCloud(site)}
                              className="text-xs font-semibold text-[#5025D1] hover:underline"
                            >
                              Load
                            </button>
                            <a
                              href={`/site/${encodeURIComponent(site.fqdn)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-500 hover:text-slate-900"
                              aria-label={`Open ${site.fqdn} preview`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Live Sandboxed Desktop/Mobile Preview */}
              <div className="xl:col-span-7 flex flex-col border border-slate-200 rounded-xl overflow-hidden bg-slate-100">
                <div className="bg-white px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-mono text-slate-700 truncate">
                      https://{activeFqdn}
                    </span>
                    {savedFqdn && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                        <span>Synced</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50"
                      role="group"
                      aria-label="Preview viewport size"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('desktop')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 transition-colors ${
                          previewDevice === 'desktop'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <Laptop className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Desktop</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('mobile')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 transition-colors ${
                          previewDevice === 'mobile'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Mobile</span>
                      </button>
                    </div>

                    <a
                      href={`/site/${encodeURIComponent(activeFqdn)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 text-xs font-semibold text-[#5025D1] border border-[#5025D1]/30 rounded-lg hover:bg-[#5025D1]/5 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Open Live Route</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>

                <div className="flex-1 p-3 sm:p-4 flex justify-center items-stretch min-h-[480px]">
                  <motion.div
                    layout
                    transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                    className={`bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm ${
                      previewDevice === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
                    }`}
                  >
                    <iframe
                      title={`Sandboxed preview of ${activeFqdn}`}
                      sandbox=""
                      srcDoc={sanitizedPreviewHtml}
                      className="w-full h-[480px] border-0 bg-white"
                    />
                  </motion.div>
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.section>

      {/* External Hosting DNS Connection Guides */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            External Hosting Infrastructure Connection Guides
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Point your active domain or subdomain to Cloudflare Pages, Vercel, GitHub Pages, or your
            own server IPv4 via DNS records.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {HOSTING_GUIDES.map((guide) => (
            <div key={guide.name} className="border border-slate-200 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">{guide.name}</h3>
                <span className="text-xs font-mono text-slate-600">{guide.recordType}</span>
              </div>
              <div className="text-xs font-mono bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-800 break-all">
                {guide.host} → {guide.target}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{guide.notes}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
