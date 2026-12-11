import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  XCircle,
} from 'lucide-react';

type StatusVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const STATUS_MAP: Record<string, { variant: StatusVariant; icon: React.ReactNode }> = {
  Completed: { variant: 'success', icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> },
  Approved: { variant: 'success', icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> },
  Connected: { variant: 'success', icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> },
  Active: { variant: 'success', icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> },
  Answered: { variant: 'success', icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> },
  'In Progress': { variant: 'info', icon: <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" /> },
  Processing: { variant: 'info', icon: <Loader2 className="w-3.5 h-3.5 shrink-0" /> },
  Requested: { variant: 'info', icon: <Clock className="w-3.5 h-3.5 shrink-0" /> },
  Open: { variant: 'info', icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" /> },
  Pending: { variant: 'warning', icon: <Clock className="w-3.5 h-3.5 shrink-0" /> },
  'Pending - Awaiting Stock': { variant: 'warning', icon: <PauseCircle className="w-3.5 h-3.5 shrink-0" /> },
  Partial: { variant: 'warning', icon: <PauseCircle className="w-3.5 h-3.5 shrink-0" /> },
  Degraded: { variant: 'warning', icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" /> },
  'Needs Review': { variant: 'danger', icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> },
  'Loss Risk': { variant: 'danger', icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> },
  'Low Balance': { variant: 'danger', icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> },
  High: { variant: 'danger', icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" /> },
  Medium: { variant: 'warning', icon: <Clock className="w-3.5 h-3.5 shrink-0" /> },
  Low: { variant: 'neutral', icon: <Clock className="w-3.5 h-3.5 shrink-0" /> },
  Canceled: { variant: 'danger', icon: <XCircle className="w-3.5 h-3.5 shrink-0" /> },
  Failed: { variant: 'danger', icon: <XCircle className="w-3.5 h-3.5 shrink-0" /> },
  Rejected: { variant: 'danger', icon: <XCircle className="w-3.5 h-3.5 shrink-0" /> },
  Suspended: { variant: 'danger', icon: <XCircle className="w-3.5 h-3.5 shrink-0" /> },
  Disconnected: { variant: 'danger', icon: <XCircle className="w-3.5 h-3.5 shrink-0" /> },
  Closed: { variant: 'neutral', icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_MAP[status] ?? {
    variant: 'neutral' as StatusVariant,
    icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" />,
  };

  const styleByVariant: Record<StatusVariant, React.CSSProperties> = {
    success: { backgroundColor: 'var(--success-soft)', color: 'var(--success-text)' },
    warning: { backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' },
    danger: { backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' },
    info: { backgroundColor: 'var(--accent-soft)', color: 'var(--primary)' },
    neutral: { backgroundColor: 'var(--card-hover)', color: 'var(--text-muted)' },
  };

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0"
      style={styleByVariant[cfg.variant]}
    >
      {cfg.icon}
      <span>{status}</span>
    </span>
  );
}
