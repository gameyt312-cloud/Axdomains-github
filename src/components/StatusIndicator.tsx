import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import type { DomainStatus } from '../utils/domainValidation';

export function StatusIndicator({ status }: { status: DomainStatus }) {
  switch (status) {
    case 'Active':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>Active</span>
        </span>
      );
    case 'DNS Configuration':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
          <RefreshCw className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
          <span>DNS Configuration</span>
        </span>
      );
    case 'Registration Processing':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
          <span>Registration Processing</span>
        </span>
      );
    case 'Pending Registration':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
          <span>Pending Registration</span>
        </span>
      );
    case 'Suspended':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap shrink-0">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
          <span>Suspended</span>
        </span>
      );
    case 'Expired':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
          <span>Expired</span>
        </span>
      );
    case 'Failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
          <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
          <span>Failed</span>
        </span>
      );
  }
}
