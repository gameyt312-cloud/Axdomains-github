import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Lock, RefreshCcw, ShieldAlert } from 'lucide-react';
import { submitAbuseReport } from '../services/api';

type LegalSectionTab = 'terms' | 'privacy' | 'refunds' | 'abuse';

export function LegalAndAbuseView() {
  const [section, setSection] = useState<LegalSectionTab>('terms');
  const [fqdn, setFqdn] = useState('');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('Phishing or Credential Harvesting');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedReportId, setSubmittedReportId] = useState<string | null>(null);

  async function handleAbuseSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setSubmittedReportId(null);
    try {
      const res = await submitAbuseReport({
        fqdn: fqdn.trim(),
        email: email.trim(),
        reason: reason.trim(),
        details: details.trim(),
      });
      setSubmittedReportId(res.reportId);
      setFqdn('');
      setDetails('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit abuse report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Legal Policies, ICANN Compliance &amp; Abuse Reporting
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Authoritative Terms of Service, Privacy &amp; 100% Cloud Data Policy, Automatic Stripe
              Refund Rules, and Free Subdomain Anti-Abuse Standards.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'terms', label: 'Terms of Service' },
                { id: 'privacy', label: 'Privacy & WHOIS' },
                { id: 'refunds', label: 'Refund Policy' },
                { id: 'abuse', label: 'Abuse Policy & Report' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors text-center whitespace-nowrap ${
                  section === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {section === 'terms' && (
          <article className="border-t border-slate-200 pt-5 space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FileText className="w-4 h-4 text-[#5025D1]" aria-hidden="true" />
              <h2>Terms of Service &amp; Domain Registration Agreement</h2>
            </div>
            <p>
              1. <strong>Real Public Internet Provisioning:</strong> Every paid domain purchased on
              AXDOMAINS is submitted directly to accredited registrars (Hostinger or Porkbun) using
              your verified ICANN registrant contact profile, then wired to Cloudflare Edge DNS and
              Universal SSL. Domains are only marked Active after registrar confirmation, Cloudflare
              nameserver delegation, and public DNS resolution checks succeed.
            </p>
            <p>
              2. <strong>ICANN Accuracy Requirement:</strong> Registrants must provide truthful,
              current contact details (full legal name, email, international phone number, street
              address, city, state/region, postal code, and country). Submitting false WHOIS data can
              result in registrar suspension under ICANN Uniform Domain-Name Dispute-Resolution
              Policies.
            </p>
            <p>
              3. <strong>Ad-Reward Subdomains:</strong> Users earn 10 credits per completed ad
              session (100 ads = 1,000 credits) to register up to 5 free subdomains across owned
              AXDOMAINS parent zones. Subdomains remain subject to active abuse monitoring and annual
              platform renewal rules.
            </p>
          </article>
        )}

        {section === 'privacy' && (
          <article className="border-t border-slate-200 pt-5 space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Lock className="w-4 h-4 text-[#00B090]" aria-hidden="true" />
              <h2>Privacy Policy, ICANN WHOIS &amp; 100% Cloud Architecture</h2>
            </div>
            <p>
              1. <strong>Zero Local Device Storage:</strong> AXDOMAINS operates strictly under cloud
              persistence specifications. Authentication sessions stay in memory, while carts,
              domains, orders, credit ledgers, and AI-hosted sites synchronize to Cloud Firestore and
              our persistent cloud backend without writing domain databases to your phone or PC.
            </p>
            <p>
              2. <strong>ICANN Registrant Contact Handling:</strong> Registrant contact records are
              collected per checkout order exclusively to create or link your registrar WHOIS profile
              at Hostinger or Porkbun with WHOIS privacy protection enabled where supported by the TLD
              registry.
            </p>
            <p>
              3. <strong>Payment Security:</strong> Card numbers and billing credentials are processed
              entirely by Stripe Checkout over TLS; AXDOMAINS stores only Stripe session, payment
              intent, and refund IDs required for fulfillment and automated refunds.
            </p>
          </article>
        )}

        {section === 'refunds' && (
          <article className="border-t border-slate-200 pt-5 space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <RefreshCcw className="w-4 h-4 text-[#5025D1]" aria-hidden="true" />
              <h2>Automated Refund Policy</h2>
            </div>
            <p>
              1. <strong>Automatic Refund on Registrar Failure:</strong> If your Stripe Checkout
              payment succeeds—whether you remain on the return page or close your browser tab while
              our signed Stripe webhook finalizes the order—and the registrar purchase or renewal
              fails (e.g., domain taken milliseconds before charge or registrar error), AXDOMAINS
              automatically initiates a 100% Stripe refund to your original payment method.
            </p>
            <p>
              2. <strong>Successful Registrations Are Final:</strong> Once Hostinger or Porkbun
              completes a real ICANN registration or renewal transaction, registry fees are
              non-refundable in accordance with global domain registry rules.
            </p>
            <p>
              3. <strong>DNS Wiring Recovery:</strong> If a domain is purchased successfully at the
              registrar but Cloudflare zone creation or nameserver update fails temporarily, your
              Cloudflare orphan zone is cleaned up automatically and our operations console supports
              idempotent retry without double-charging or double-buying.
            </p>
          </article>
        )}

        {section === 'abuse' && (
          <article className="border-t border-slate-200 pt-5 space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldAlert className="w-4 h-4 text-red-600" aria-hidden="true" />
              <h2>Acceptable Use &amp; Free Subdomain Anti-Abuse Policy</h2>
            </div>
            <p>
              AXDOMAINS prohibits phishing, credential harvesting, brand impersonation, malware
              distribution, spam relays, or Punycode lookalike prefixes on any registered domain or
              free subdomain. Automated filters block reserved/brand keywords, enforce sliding-window
              rate limits, and cap active free subdomains at 5 per verified Google account.
            </p>
          </article>
        )}
      </section>

      {/* Public Abuse Report Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#F38020]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Report Domain or Subdomain Abuse</h2>
            <p className="text-xs text-slate-500">
              Submit phishing, malware, trademark impersonation, or DNS abuse reports directly to
              AXDOMAINS Trust &amp; Safety.
            </p>
          </div>
        </div>

        <form onSubmit={handleAbuseSubmit} className="space-y-4 border-t border-slate-200 pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="abuse-fqdn" className="block text-xs font-semibold text-slate-700 mb-1">
                Reported Domain / Subdomain *
              </label>
              <input
                id="abuse-fqdn"
                type="text"
                required
                value={fqdn}
                onChange={(e) => setFqdn(e.target.value)}
                placeholder="suspect-site.axdomains.net"
                className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="abuse-email" className="block text-xs font-semibold text-slate-700 mb-1">
                Your Contact Email *
              </label>
              <input
                id="abuse-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="security@company.com"
                className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="abuse-reason" className="block text-xs font-semibold text-slate-700 mb-1">
              Abuse Category *
            </label>
            <select
              id="abuse-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
            >
              <option value="Phishing or Credential Harvesting">
                Phishing or Credential Harvesting
              </option>
              <option value="Malware or Botnet Command & Control">
                Malware or Botnet Command &amp; Control
              </option>
              <option value="Brand Impersonation or Trademark Abuse">
                Brand Impersonation or Trademark Abuse
              </option>
              <option value="Spam or Unsolicited Bulk Mail">Spam or Unsolicited Bulk Mail</option>
              <option value="Other Illegal Content or Policy Violation">
                Other Illegal Content or Policy Violation
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="abuse-details"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Evidence &amp; Technical Details *
            </label>
            <textarea
              id="abuse-details"
              required
              minLength={10}
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Include offending URLs, timestamps, or observed DNS behavior..."
              className="w-full p-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
            />
          </div>

          {submitError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
            >
              {submitError}
            </div>
          )}

          {submittedReportId && (
            <div
              role="status"
              className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>
                Abuse report logged for review. Reference ID:{' '}
                <strong className="font-mono">{submittedReportId}</strong>
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-[#5025D1] text-white text-xs font-semibold rounded-lg hover:bg-[#431EB5] disabled:opacity-60 transition-colors"
          >
            {submitting ? 'Submitting Report...' : 'Submit Abuse Report'}
          </button>
        </form>
      </section>
    </div>
  );
}
