import { useMemo, useState } from 'react';
import { CalendarPlus, Receipt, RefreshCw, Search, Settings2 } from 'lucide-react';
import {
  renewDomain,
  reverifyDomain,
  syncDomainToFirestore,
  syncOrderToFirestore,
} from '../services/api';
import type { DomainOrderItem, DomainRegistrationItem } from '../types/axdomains';
import { DOMAIN_STATUSES, type DomainStatus } from '../utils/domainValidation';
import { StatusIndicator } from './StatusIndicator';

interface DomainsPortfolioViewProps {
  domains: DomainRegistrationItem[];
  orders: DomainOrderItem[];
  isAuthenticated: boolean;
  onSignIn: () => void;
  onDomainUpdated: (domain: DomainRegistrationItem) => void;
  onOrderRecorded?: (order: DomainOrderItem) => void;
  onManageDns: (domain: DomainRegistrationItem) => void;
  onConfigureHosting: (domain: DomainRegistrationItem) => void;
  onGoToSearch: () => void;
}

export function DomainsPortfolioView({
  domains,
  orders,
  isAuthenticated,
  onSignIn,
  onDomainUpdated,
  onOrderRecorded,
  onManageDns,
  onConfigureHosting,
  onGoToSearch,
}: DomainsPortfolioViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | DomainStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [reverifyingId, setReverifyingId] = useState<string | null>(null);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [selectedAudit, setSelectedAudit] = useState<DomainRegistrationItem | null>(null);

  const filtered = useMemo(() => {
    return domains.filter((d) => {
      const matchesStatus = statusFilter === 'All' || d.status === statusFilter;
      const matchesQuery =
        !searchQuery.trim() ||
        d.fqdn.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        d.provider.toLowerCase().includes(searchQuery.trim().toLowerCase());
      return matchesStatus && matchesQuery;
    });
  }, [domains, statusFilter, searchQuery]);

  async function handleReverify(domain: DomainRegistrationItem) {
    setReverifyingId(domain.id);
    setActionMessage(null);
    try {
      const res = await reverifyDomain(domain.id);
      await syncDomainToFirestore(res.domain);
      onDomainUpdated(res.domain);
      setSelectedAudit(res.domain);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to re-verify domain.');
    } finally {
      setReverifyingId(null);
    }
  }

  async function handleRenew(domain: DomainRegistrationItem) {
    setRenewingId(domain.id);
    setActionMessage(null);
    try {
      const res = await renewDomain(domain.id, 1);
      await syncOrderToFirestore(res.order);
      onOrderRecorded?.(res.order);
      if (!res.requiresConfiguration && res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }
      setActionMessage(
        res.message ?? `Renewal order saved as Pending Registration for ${domain.fqdn}.`,
      );
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to create renewal order.');
    } finally {
      setRenewingId(null);
    }
  }

  if (!isAuthenticated) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Sign in to access your domains and purchase orders
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Your registered domains, purchase orders, Cloudflare DNS zones, SSL certificate checks,
          and receipts are stored securely under your Google account in Cloud Firestore.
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

  return (
    <div className="space-y-6">
      {actionMessage && (
        <div
          role="status"
          className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950"
        >
          {actionMessage}
        </div>
      )}

      {/* Domains Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              My Domains &amp; Verification Log
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Domains display Active only after registrar transaction confirmation, Cloudflare DNS
              wiring, real expiry sync, and DoH propagation verification.
            </p>
          </div>
          <div className="relative w-full lg:w-72">
            <label htmlFor="portfolio-search" className="sr-only">
              Filter registered domains
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="portfolio-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by domain or provider..."
              className="w-full h-9 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5025D1]"
            />
          </div>
        </div>

        {/* Status filter segmented tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['All', ...DOMAIN_STATUSES] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-3 border-t border-slate-100">
            <p className="text-sm font-medium text-slate-900">
              {domains.length === 0
                ? 'No domain registrations recorded yet'
                : 'No domains match the selected status filter'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Search 112+ TLD extensions to purchase a domain or watch 100 ads to claim a real
              1,000-credit AXDOMAINS subdomain.
            </p>
            <button
              type="button"
              onClick={onGoToSearch}
              className="px-4 py-2 text-xs font-semibold bg-[#5025D1] text-white rounded-lg hover:bg-[#431EB5] transition-colors"
            >
              Search Domains
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 pr-4">Domain</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4">SSL</th>
                  <th className="py-3 px-4">Expires</th>
                  <th className="py-3 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((domain) => (
                  <tr key={domain.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => setSelectedAudit(domain)}
                        className="font-mono font-semibold text-slate-900 hover:text-[#5025D1] text-left"
                      >
                        {domain.fqdn}
                      </button>
                      <div className="text-xs text-slate-500">
                        {domain.provider} · {domain.hostingTarget || 'No target set'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {domain.kind === 'subdomain'
                        ? 'Subdomain (1,000 cr)'
                        : `Premium ($${domain.priceUsd.toFixed(2)})`}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusIndicator status={domain.status} />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {domain.verificationStep}/5 checks
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {domain.sslStatus}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {domain.expiresAt ? domain.expiresAt.slice(0, 10) : '—'}
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleReverify(domain)}
                          disabled={reverifyingId === domain.id}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-100 transition-colors inline-flex items-center gap-1"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${reverifyingId === domain.id ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Re-verify</span>
                        </button>
                        {domain.kind === 'premium' && (
                          <button
                            type="button"
                            onClick={() => void handleRenew(domain)}
                            disabled={renewingId === domain.id}
                            className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-300 rounded-md hover:bg-emerald-50 transition-colors inline-flex items-center gap-1"
                          >
                            <CalendarPlus className="w-3 h-3" aria-hidden="true" />
                            <span>{renewingId === domain.id ? 'Renewing...' : 'Renew (+1 yr)'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onManageDns(domain)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
                        >
                          DNS
                        </button>
                        <button
                          type="button"
                          onClick={() => onConfigureHosting(domain)}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#5025D1] border border-[#5025D1]/30 rounded-md hover:bg-[#5025D1]/5 transition-colors inline-flex items-center gap-1"
                        >
                          <Settings2 className="w-3 h-3" aria-hidden="true" />
                          <span>Hosting</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Purchase & Renewal Orders History */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-[#5025D1]" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            Domain Purchase &amp; Renewal Orders ({orders.length})
          </h2>
        </div>

        {orders.length === 0 ? (
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
            No checkout orders created yet. Add any TLD from the catalog to your cart to place an
            order.
          </p>
        ) : (
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2.5 pr-3">Domain</th>
                  <th className="py-2.5 px-3">Order Type &amp; Registrar</th>
                  <th className="py-2.5 px-3">Total</th>
                  <th className="py-2.5 px-3">Payment</th>
                  <th className="py-2.5 px-3">Provisioning</th>
                  <th className="py-2.5 pl-3">Details / Refund</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {ord.fqdn}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      {ord.orderType === 'renew' ? 'Renewal' : 'Register'} · {ord.years} yr ·{' '}
                      {ord.provider}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      ${ord.totalUsd.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">
                      <span
                        className={
                          ord.paymentStatus === 'refunded'
                            ? 'text-emerald-700 font-semibold'
                            : ord.paymentStatus === 'refund_failed' || ord.paymentStatus === 'failed'
                              ? 'text-red-700 font-semibold'
                              : 'text-slate-700'
                        }
                      >
                        {ord.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusIndicator status={ord.provisioningStatus} />
                    </td>
                    <td className="py-3 pl-3 text-slate-600 max-w-xs truncate" title={ord.failureReason}>
                      {ord.refundId
                        ? `Refund: ${ord.refundId} — ${ord.failureReason}`
                        : ord.failureReason || ord.stripeSessionId || 'Queued'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Selected Domain Verification Proof Detail */}
      {selectedAudit && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold font-mono text-slate-900">{selectedAudit.fqdn}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verification Audit · Updated {selectedAudit.updatedAt.slice(0, 19).replace('T', ' ')} UTC
              </p>
            </div>
            <StatusIndicator status={selectedAudit.status} />
          </div>

          <dl className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs border-t border-slate-100 pt-4">
            <div>
              <dt className="text-slate-500">Verification Progress</dt>
              <dd className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                {selectedAudit.verificationStep} of 5 checks passed
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Cloudflare Zone ID</dt>
              <dd className="font-mono text-slate-900 mt-1 break-all">
                {selectedAudit.cloudflareZoneId || 'Not provisioned'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Registrar / DNS Tx ID</dt>
              <dd className="font-mono text-slate-900 mt-1 break-all">
                {selectedAudit.registrarTxId || 'None'}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-slate-700">
            <strong>Verification Summary:</strong> {selectedAudit.verificationSummary}
          </p>

          {selectedAudit.failureReason && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              <strong>Failure Reason:</strong> {selectedAudit.failureReason}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
