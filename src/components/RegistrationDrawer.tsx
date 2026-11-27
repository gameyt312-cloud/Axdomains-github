import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert, X, XCircle } from 'lucide-react';
import { registerSubdomain, syncDomainToFirestore } from '../services/api';
import type { DomainRegistrationItem } from '../types/axdomains';
import {
  ADS_REQUIRED_FOR_SUBDOMAIN,
  SUBDOMAIN_CREDIT_COST,
  parseDomainQuery,
} from '../utils/domainValidation';
import { StatusIndicator } from './StatusIndicator';

interface RegistrationDrawerProps {
  fqdn: string;
  credits: number;
  adsWatched: number;
  isAuthenticated: boolean;
  onSignIn: () => void;
  onOpenAds: () => void;
  onClose: () => void;
  onCompleted: (domain: DomainRegistrationItem, newCredits?: number) => void;
}

const VERIFICATION_STEPS = [
  '1. Verify authorized AXDOMAINS parent zone',
  '2. Verify zone is active in Cloudflare DNS',
  '3. Confirm required DNS records (A/CNAME & TXT) created',
  '4. Verify public DNS propagation via DoH (1.1.1.1)',
  '5. Commit verified registration details to database',
];

export function RegistrationDrawer({
  fqdn,
  credits,
  adsWatched,
  isAuthenticated,
  onSignIn,
  onOpenAds,
  onClose,
  onCompleted,
}: RegistrationDrawerProps) {
  const parsed = parseDomainQuery(fqdn);
  const [hostingMode, setHostingMode] = useState<'custom_dns' | 'external_preset' | 'axdomains_hosted'>('custom_dns');
  const [recordType, setRecordType] = useState<'A' | 'CNAME'>('A');
  const [hostingTarget, setHostingTarget] = useState('76.76.21.21');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resultDomain, setResultDomain] = useState<DomainRegistrationItem | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated) {
      onSignIn();
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await registerSubdomain({
        fqdn: parsed.fqdn,
        hostingMode,
        recordType,
        hostingTarget,
      });
      await syncDomainToFirestore(res.domain);
      setResultDomain(res.domain);
      onCompleted(res.domain, res.credits);
    } catch (err) {
      const typed = err as Error & { payload?: { domain?: DomainRegistrationItem } };
      setErrorMessage(typed.message || 'Subdomain provisioning verification failed.');
      if (typed.payload?.domain) {
        await syncDomainToFirestore(typed.payload.domain);
        setResultDomain(typed.payload.domain);
        onCompleted(typed.payload.domain);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reg-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">
              1,000-Credit Subdomain Provisioning (Earned via 100 Ads)
            </p>
            <h2 id="reg-modal-title" className="text-lg font-bold font-mono text-slate-900 mt-0.5">
              {parsed.fqdn}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isAuthenticated ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <p className="text-sm text-slate-700">
              Sign in with Google to verify your ad-earned credit balance and provision a real
              AXDOMAINS subdomain.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 bg-[#5025D1] text-white text-xs font-semibold rounded-lg hover:bg-[#431EB5] transition-colors"
            >
              Sign In with Google
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
              <span className="text-slate-600">Subdomain Credit Requirement</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {SUBDOMAIN_CREDIT_COST.toLocaleString()} credits (Available: {credits.toLocaleString()} cr ·{' '}
                {adsWatched}/{ADS_REQUIRED_FOR_SUBDOMAIN} ads)
              </span>
            </div>

            {credits < SUBDOMAIN_CREDIT_COST && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    You need {(SUBDOMAIN_CREDIT_COST - credits).toLocaleString()} more credits (
                    {Math.max(0, ADS_REQUIRED_FOR_SUBDOMAIN - adsWatched)} more ads to watch).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAds();
                  }}
                  className="font-semibold underline text-amber-950 whitespace-nowrap shrink-0"
                >
                  Watch Ads Now
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="reg-hosting-mode" className="block text-xs font-semibold text-slate-700">
                Website Hosting &amp; DNS Target Mode
              </label>
              <select
                id="reg-hosting-mode"
                value={hostingMode}
                onChange={(e) => {
                  const next = e.target.value as 'custom_dns' | 'external_preset' | 'axdomains_hosted';
                  setHostingMode(next);
                  if (next === 'external_preset') {
                    setRecordType('CNAME');
                    setHostingTarget('cname.vercel-dns.com');
                  } else if (next === 'custom_dns') {
                    setRecordType('A');
                    setHostingTarget('76.76.21.21');
                  }
                }}
                className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
              >
                <option value="custom_dns">Custom Origin IPv4 / CNAME Record</option>
                <option value="external_preset">External Host (Vercel / Cloudflare Pages / GitHub)</option>
                <option value="axdomains_hosted">AXDOMAINS Managed Hosting Edge</option>
              </select>
            </div>

            {hostingMode !== 'axdomains_hosted' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="reg-record-type" className="block text-xs font-semibold text-slate-700 mb-1">
                    DNS Type
                  </label>
                  <select
                    id="reg-record-type"
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value as 'A' | 'CNAME')}
                    className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
                  >
                    <option value="A">A (IPv4)</option>
                    <option value="CNAME">CNAME</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-target" className="block text-xs font-semibold text-slate-700 mb-1">
                    {recordType === 'A' ? 'Public IPv4 Address' : 'Target Hostname'}
                  </label>
                  <input
                    id="reg-target"
                    type="text"
                    required
                    value={hostingTarget}
                    onChange={(e) => setHostingTarget(e.target.value)}
                    placeholder={recordType === 'A' ? 'e.g. 76.76.21.21' : 'e.g. cname.vercel-dns.com'}
                    className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
                  />
                </div>
              </div>
            )}

            {/* 5-Step Registration Verification Checklist */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  5-Step Registration Verification Gate
                </span>
                {resultDomain && <StatusIndicator status={resultDomain.status} />}
              </div>
              <ul className="space-y-1.5">
                {VERIFICATION_STEPS.map((label, idx) => {
                  const passed = resultDomain ? resultDomain.verificationStep > idx : false;
                  const failed = resultDomain?.status === 'Failed' && resultDomain.verificationStep === idx;
                  return (
                    <li key={label} className="flex items-center gap-2 text-xs">
                      {passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                      ) : failed ? (
                        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-300 inline-block shrink-0" />
                      )}
                      <span
                        className={
                          passed
                            ? 'text-slate-900 font-medium'
                            : failed
                              ? 'text-red-700 font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 leading-relaxed"
              >
                {errorMessage}
              </div>
            )}

            {resultDomain?.status === 'Active' && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                Verified Active! Public DNS records have been created and confirmed via DoH.
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting || credits < SUBDOMAIN_CREDIT_COST}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#5025D1] rounded-lg hover:bg-[#431EB5] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {submitting ? 'Executing Live Verification...' : 'Redeem & Register Subdomain'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
