import { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  Database,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { adminRefundOrder, adminRetryOrder, fetchAdminOverview } from '../services/api';
import type { AdminOverviewResponse } from '../types/axdomains';
import { StatusIndicator } from './StatusIndicator';

export function AdminOrdersView() {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin operations overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRetry(orderId: string) {
    setBusyOrderId(orderId);
    setActionBanner(null);
    try {
      const res = await adminRetryOrder(orderId);
      setActionBanner({
        type: res.ok ? 'success' : 'error',
        message: res.ok
          ? `Order ${orderId} provisioned successfully.`
          : res.error ?? `Retry failed for ${orderId}.`,
      });
      await load();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Retry request failed.',
      });
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleRefund(orderId: string) {
    setBusyOrderId(orderId);
    setActionBanner(null);
    try {
      const res = await adminRefundOrder(orderId);
      setActionBanner({
        type: 'success',
        message: `Manual Stripe refund issued (${res.refundId}) for order ${orderId}.`,
      });
      await load();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Refund request failed.',
      });
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Persistence Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#5025D1] shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Admin Fulfillment &amp; Webhook Operations
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect failed or pending domain orders, trigger idempotent fulfillment retries,
                issue manual Stripe refunds, and review abuse reports.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh Logs</span>
          </button>
        </div>

        {overview && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-2 text-xs text-slate-700">
            <Database className="w-4 h-4 text-[#00B090] shrink-0" aria-hidden="true" />
            <span>
              Active SQLite Data Directory:{' '}
              <code className="font-mono font-semibold text-slate-900">{overview.dataDir}</code>
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
          >
            {error}
          </div>
        )}

        {actionBanner && (
          <div
            role="status"
            className={`p-3.5 rounded-lg text-xs border ${
              actionBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {actionBanner.message}
          </div>
        )}
      </section>

      {/* Failed / Pending Orders */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <AlertOctagon className="w-4 h-4 text-[#F38020]" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            Failed &amp; Pending Orders ({overview?.failedOrders.length ?? 0})
          </h2>
        </div>

        {!overview || overview.failedOrders.length === 0 ? (
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
            No failed or stuck orders found.
          </p>
        ) : (
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2.5 pr-3">Order / Domain</th>
                  <th className="py-2.5 px-3">Type &amp; Provider</th>
                  <th className="py-2.5 px-3">Payment</th>
                  <th className="py-2.5 px-3">Provisioning</th>
                  <th className="py-2.5 px-3">Failure Reason</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.failedOrders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3 pr-3">
                      <div className="font-mono font-semibold text-slate-900">{ord.fqdn}</div>
                      <div className="font-mono text-[11px] text-slate-500">{ord.id}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      {ord.orderType === 'renew' ? 'Renewal' : 'Register'} · {ord.provider} · $
                      {ord.totalUsd.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">{ord.paymentStatus}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusIndicator status={ord.provisioningStatus} />
                    </td>
                    <td
                      className="py-3 px-3 text-slate-600 max-w-xs truncate"
                      title={ord.failureReason}
                    >
                      {ord.failureReason || '—'}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {ord.paymentStatus !== 'refunded' && (
                          <button
                            type="button"
                            onClick={() => void handleRetry(ord.id)}
                            disabled={busyOrderId === ord.id}
                            className="px-2.5 py-1 text-xs font-medium text-[#5025D1] border border-[#5025D1]/30 rounded-md hover:bg-[#5025D1]/5 disabled:opacity-50"
                          >
                            Retry
                          </button>
                        )}
                        {ord.paymentStatus !== 'refunded' && (
                          <button
                            type="button"
                            onClick={() => void handleRefund(ord.id)}
                            disabled={busyOrderId === ord.id}
                            className="px-2.5 py-1 text-xs font-medium text-red-700 border border-red-300 rounded-md hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>Refund</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Structured Order Event Stream */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-[#5025D1]" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            Recent Order &amp; Webhook Events ({overview?.events.length ?? 0})
          </h2>
        </div>

        {!overview || overview.events.length === 0 ? (
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
            No order fulfillment events recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 px-3">Domain</th>
                  <th className="py-2 px-3">Event</th>
                  <th className="py-2 px-3">Level</th>
                  <th className="py-2 pl-3">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {ev.created_at.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {ev.fqdn || ev.order_id}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {ev.event_type}
                    </td>
                    <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                      <span
                        className={
                          ev.level === 'error'
                            ? 'text-red-700 font-semibold'
                            : ev.level === 'warn'
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700'
                        }
                      >
                        {ev.level}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-slate-700">{ev.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Abuse Reports */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          Submitted Abuse Reports ({overview?.abuseReports.length ?? 0})
        </h2>

        {!overview || overview.abuseReports.length === 0 ? (
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
            No abuse reports submitted.
          </p>
        ) : (
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2 pr-3">Target FQDN</th>
                  <th className="py-2 px-3">Reporter</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.abuseReports.map((rep) => (
                  <tr key={rep.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {rep.fqdn}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {rep.reporter_email}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{rep.reason}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {rep.status}
                    </td>
                    <td className="py-2.5 pl-3 text-slate-600 max-w-md">{rep.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
