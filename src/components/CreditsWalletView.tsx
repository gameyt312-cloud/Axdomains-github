import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Play, ShieldCheck, Tv, XCircle } from 'lucide-react';
import {
  completeAdWatch,
  ensureFirestoreUserProfile,
  startAdWatch,
} from '../services/api';
import { auth } from '../firebase';
import type { WalletResponse } from '../types/axdomains';
import {
  ADS_REQUIRED_FOR_SUBDOMAIN,
  AD_CREDITS_PER_WATCH,
  AD_WATCH_DURATION_SECONDS,
  SUBDOMAIN_CREDIT_COST,
} from '../utils/domainValidation';

interface CreditsWalletViewProps {
  wallet: WalletResponse | null;
  isAuthenticated: boolean;
  onSignIn: () => void;
  onWalletUpdated: (next: WalletResponse) => void;
  onRedeemClick: () => void;
}

const SPONSORED_AD_SLOTS = [
  {
    id: 'cloud_edge_slot',
    sponsor: 'Cloudflare Anycast DNS & Zero-Trust Edge',
    headline: 'Global 330+ city DNS resolution with automated TLS 1.3 certificates.',
    ctaLabel: 'Sponsor Segment Verified After Timer',
  },
  {
    id: 'registrar_sync_slot',
    sponsor: 'Hostinger & Multi-Registrar Domain Backbone',
    headline: 'Instant ICANN domain registration, DNSSEC, and WHOIS privacy protection.',
    ctaLabel: 'Sponsor Segment Verified After Timer',
  },
  {
    id: 'ssl_hosting_slot',
    sponsor: 'AXDOMAINS Managed Web & Edge Ingress',
    headline: 'Watch 100 ads at 10 credits each to unlock your 1,000-credit working subdomain.',
    ctaLabel: 'Sponsor Segment Verified After Timer',
  },
];

export function CreditsWalletView({
  wallet,
  isAuthenticated,
  onSignIn,
  onWalletUpdated,
  onRedeemClick,
}: CreditsWalletViewProps) {
  const [adSessionId, setAdSessionId] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [slotIndex, setSlotIndex] = useState(0);
  const [starting, setStarting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const rewardedTagUrl = (import.meta.env.VITE_REWARDED_AD_TAG_URL as string | undefined)?.trim() || '';

  useEffect(() => {
    if (!adSessionId || secondsLeft <= 0) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [adSessionId, secondsLeft > 0]);

  if (!isAuthenticated) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Sign in to watch ads and earn 1,000 subdomain credits
        </h2>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          No credits are given away for free. Watch {ADS_REQUIRED_FOR_SUBDOMAIN} verified ads (10
          credits per 15-second ad) to earn {SUBDOMAIN_CREDIT_COST.toLocaleString()} credits and
          redeem a real AXDOMAINS subdomain.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-5 py-2.5 bg-[#5025D1] text-white text-sm font-semibold rounded-lg hover:bg-[#431EB5] transition-colors"
        >
          Sign In with Google
        </button>
      </section>
    );
  }

  const credits = wallet?.credits ?? 0;
  const adsWatched = wallet?.adsWatched ?? 0;
  const adsRequired = wallet?.adsRequired ?? ADS_REQUIRED_FOR_SUBDOMAIN;
  const creditsPerAd = wallet?.creditsPerAd ?? AD_CREDITS_PER_WATCH;
  const durationSec = wallet?.adDurationSeconds ?? AD_WATCH_DURATION_SECONDS;
  const progressPct = Math.min(100, Math.round((credits / SUBDOMAIN_CREDIT_COST) * 100));
  const adsProgressPct = Math.min(100, Math.round((adsWatched / adsRequired) * 100));
  const currentSlot = SPONSORED_AD_SLOTS[slotIndex % SPONSORED_AD_SLOTS.length];

  async function handleStartAd() {
    setStarting(true);
    setError(null);
    setStatusMessage(null);
    const nextSlot = SPONSORED_AD_SLOTS[(slotIndex + 1) % SPONSORED_AD_SLOTS.length];
    setSlotIndex((idx) => idx + 1);
    try {
      const session = await startAdWatch(nextSlot.id);
      setAdSessionId(session.sessionId);
      setSecondsLeft(session.durationSeconds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start rewarded ad session.');
    } finally {
      setStarting(false);
    }
  }

  async function handleCompleteAd() {
    if (!adSessionId) return;
    setCompleting(true);
    setError(null);
    try {
      const res = await completeAdWatch(adSessionId);
      if (auth.currentUser) {
        await ensureFirestoreUserProfile(auth.currentUser, res.credits, res.adsWatched);
      }
      if (wallet) {
        onWalletUpdated({
          ...wallet,
          credits: res.credits,
          adsWatched: res.adsWatched,
          ledger: [res.entry, ...wallet.ledger],
        });
      }
      setAdSessionId(null);
      setSecondsLeft(0);
      setStatusMessage(
        `+${creditsPerAd} credits added! Progress: ${res.adsWatched} / ${adsRequired} ads watched (${res.credits.toLocaleString()} credits).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Server rejected ad completion.');
    } finally {
      setCompleting(false);
    }
  }

  const adElapsedPct =
    adSessionId && durationSec > 0
      ? Math.min(100, Math.round(((durationSec - secondsLeft) / durationSec) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Credit & Ad Watch Progress Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900">
              Watch Ads to Earn Subdomain Credits
            </h1>
            <p className="text-xs text-slate-600">
              Zero free giveaways. Every {durationSec}-second verified ad grants{' '}
              <strong className="font-mono text-slate-900">+{creditsPerAd} credits</strong>. Watch{' '}
              <strong className="font-mono text-slate-900">{adsRequired} ads</strong> to reach{' '}
              <strong className="font-mono text-slate-900">
                {SUBDOMAIN_CREDIT_COST.toLocaleString()} credits
              </strong>{' '}
              for a real subdomain.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 shrink-0">
            <div>
              <div className="text-xs text-slate-500">Ads Watched</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {adsWatched} / {adsRequired}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Credit Balance</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#5025D1]">
                {credits.toLocaleString()} cr
              </div>
            </div>
            {credits >= SUBDOMAIN_CREDIT_COST && (
              <button
                type="button"
                onClick={onRedeemClick}
                className="px-4 py-2.5 bg-[#5025D1] text-white text-xs font-semibold rounded-lg hover:bg-[#431EB5] transition-colors whitespace-nowrap shrink-0"
              >
                Redeem 1,000-cr Subdomain
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Progress toward 1,000-credit working subdomain</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {progressPct}% ({Math.max(0, adsRequired - adsWatched)} ads remaining)
            </span>
          </div>
          <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#5025D1] transition-all duration-300"
              style={{ width: `${Math.max(progressPct, adsProgressPct)}%` }}
            />
          </div>
        </div>
      </section>

      {/* Server-Verified Rewarded Ad Player */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Rewarded Ad Viewport (+{creditsPerAd} Credits / {durationSec}s Watch)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Server enforces minimum {durationSec}-second playback duration before crediting your
              account.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 whitespace-nowrap shrink-0">
            {rewardedTagUrl ? 'Ad Tag Connected' : 'Built-in Sponsor Slot'}
          </span>
        </div>

        {/* Ad Player Frame */}
        <div className="bg-[#1D1E20] text-white rounded-xl p-6 space-y-5 border border-slate-800">
          {adSessionId ? (
            <div className="space-y-4">
              {rewardedTagUrl ? (
                <div className="aspect-video w-full rounded-lg overflow-hidden bg-black border border-slate-700">
                  <iframe
                    src={rewardedTagUrl}
                    title="Sponsored Rewarded Ad"
                    className="w-full h-full"
                    allow="autoplay; encrypted-media"
                  />
                </div>
              ) : (
                <div className="p-6 rounded-lg bg-[#26282B] border border-slate-700 space-y-3">
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                      <Tv className="w-4 h-4 text-[#00B090]" aria-hidden="true" />
                      <span>{currentSlot.sponsor}</span>
                    </span>
                    <span className="font-mono tabular-nums text-emerald-400">
                      {secondsLeft > 0 ? `${secondsLeft}s remaining` : 'Ready to Claim +10 cr'}
                    </span>
                  </div>
                  <p className="text-base font-semibold text-white leading-snug">
                    {currentSlot.headline}
                  </p>
                  <p className="text-xs text-slate-400">
                    Optional ad network tag: configure <code className="font-mono">VITE_REWARDED_AD_TAG_URL</code>{' '}
                    in environment variables to stream external VAST / IMA video ads into this slot.
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>Server-Verified Ad Timer</span>
                  <span className="font-mono tabular-nums">
                    {secondsLeft > 0
                      ? `${secondsLeft}s remaining before +${creditsPerAd} credits unlock`
                      : `Watch complete — claim +${creditsPerAd} credits`}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#00B090] transition-all duration-500"
                    style={{ width: `${adElapsedPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setAdSessionId(null);
                    setSecondsLeft(0);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-300 border border-slate-600 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  Cancel Ad
                </button>
                <button
                  type="button"
                  disabled={secondsLeft > 0 || completing}
                  onClick={() => void handleCompleteAd()}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#00B090] rounded-lg hover:bg-[#00967A] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {completing
                      ? 'Verifying Server Timestamp...'
                      : secondsLeft > 0
                        ? `Wait ${secondsLeft}s...`
                        : `Claim +${creditsPerAd} Credits`}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Anti-Fraud Server Timestamp Verification Active</span>
                </div>
                <h3 className="text-base font-bold text-white">
                  Start Ad #{adsWatched + 1} of {adsRequired}
                </h3>
                <p className="text-xs text-slate-300">
                  Watch the full {durationSec}-second ad segment to earn +{creditsPerAd} credits. No
                  free credit shortcuts are enabled.
                </p>
              </div>

              <button
                type="button"
                disabled={starting}
                onClick={() => void handleStartAd()}
                className="px-5 py-3 bg-[#5025D1] text-white text-sm font-semibold rounded-lg hover:bg-[#431EB5] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{starting ? 'Starting Session...' : `Watch Ad (+${creditsPerAd} Credits)`}</span>
              </button>
            </div>
          )}
        </div>

        {statusMessage && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2"
          >
            <XCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Credit Ledger History */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Ad-Watch &amp; Redemption Ledger</h2>
        <div className="overflow-x-auto border-t border-slate-200">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3">Date</th>
                <th className="py-2.5 px-3">Description</th>
                <th className="py-2.5 px-3">Domain</th>
                <th className="py-2.5 pl-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!wallet || wallet.ledger.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500">
                    No credits earned yet. Watch your first ad above to earn +{creditsPerAd} credits.
                  </td>
                </tr>
              ) : (
                wallet.ledger.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {row.created_at.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-900">{row.reason}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {row.reference_domain || '—'}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        row.amount >= 0 ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {row.amount >= 0 ? `+${row.amount}` : row.amount} cr
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
