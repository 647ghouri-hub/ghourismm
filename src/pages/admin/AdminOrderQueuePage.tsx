import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Terminal,
  Undo2,
} from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import type { OrderStatus, ProviderApiLogEntry, SmmOrder } from '../../types/smm';
import { formatCurrency, paginateItems } from '../../utils/smm';

type QueueTab = 'All Queue' | 'Pending' | 'Pending - Awaiting Stock' | 'Needs Review' | 'Failed';

const QUEUE_STATUSES: OrderStatus[] = [
  'Pending',
  'Pending - Awaiting Stock',
  'Needs Review',
  'Failed',
];

export function AdminOrderQueuePage() {
  const {
    orders,
    providers,
    services,
    providerApiLogs,
    siteSettings,
    resendFailedOrder,
    switchOrderProvider,
    refundOrder,
    processPendingOrders,
    refreshProviderLogs,
  } = useAppState();

  const [tab, setTab] = useState<QueueTab>('All Queue');
  const [page, setPage] = useState(1);
  const [logsPage, setLogsPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [processingPending, setProcessingPending] = useState(false);
  const [refreshingLogs, setRefreshingLogs] = useState(false);

  // Switch provider modal
  const [switchTarget, setSwitchTarget] = useState<SmmOrder | null>(null);
  const [switchProviderId, setSwitchProviderId] = useState('');
  const [switchProviderServiceId, setSwitchProviderServiceId] = useState('');
  const [switching, setSwitching] = useState(false);

  const queueOrders = useMemo(
    () => orders.filter((o) => QUEUE_STATUSES.includes(o.status)),
    [orders]
  );

  const filteredQueue = useMemo(() => {
    if (tab === 'All Queue') return queueOrders;
    return queueOrders.filter((o) => o.status === tab);
  }, [queueOrders, tab]);

  const countsByTab = useMemo(() => {
    const counts: Record<QueueTab, number> = {
      'All Queue': queueOrders.length,
      Pending: 0,
      'Pending - Awaiting Stock': 0,
      'Needs Review': 0,
      Failed: 0,
    };
    for (const o of queueOrders) {
      if (o.status in counts) {
        counts[o.status as QueueTab] += 1;
      }
    }
    return counts;
  }, [queueOrders]);

  const pagedQueue = useMemo(() => paginateItems(filteredQueue, page, 8), [filteredQueue, page]);
  const pagedLogs = useMemo(() => paginateItems(providerApiLogs, logsPage, 10), [providerApiLogs, logsPage]);

  const openSwitchModal = (o: SmmOrder) => {
    const svc = services.find((s) => s.id === o.serviceId || s.docId === o.serviceDocId);
    const defaultProvId =
      svc?.backupProviderId ||
      providers.find((p) => p.enabled && p.id !== (o.activeProviderId || o.providerId))?.id ||
      providers[0]?.id ||
      '';
    const defaultSvcId =
      (svc?.backupProviderId === defaultProvId ? svc?.backupProviderServiceId : '') ||
      o.providerServiceId ||
      '';
    setSwitchTarget(o);
    setSwitchProviderId(defaultProvId);
    setSwitchProviderServiceId(defaultSvcId);
  };

  const handleConfirmSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!switchTarget || !switchProviderId || !switchProviderServiceId.trim()) return;
    setSwitching(true);
    const docKey = switchTarget.docId || String(switchTarget.id);
    const ok = await switchOrderProvider(docKey, switchProviderId, switchProviderServiceId.trim());
    setSwitching(false);
    if (ok) {
      setSwitchTarget(null);
    }
  };

  const handleRetry = async (docKey: string) => {
    setBusyId(docKey);
    await resendFailedOrder(docKey);
    setBusyId(null);
  };

  const handleRefund = async (docKey: string) => {
    setBusyId(docKey);
    await refundOrder(docKey);
    setBusyId(null);
  };

  const handleProcessPending = async () => {
    setProcessingPending(true);
    await processPendingOrders();
    setProcessingPending(false);
  };

  const handleRefreshLogs = async () => {
    setRefreshingLogs(true);
    await refreshProviderLogs();
    setRefreshingLogs(false);
  };

  const queueColumns: DataTableColumn<SmmOrder>[] = [
    {
      key: 'id',
      header: 'Order',
      render: (o) => (
        <div>
          <div className="font-mono text-xs font-bold tabular-nums">#{o.id}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{o.createdAt}</div>
        </div>
      ),
    },
    {
      key: 'user',
      header: 'Customer',
      render: (o) => (
        <div className="min-w-[140px]">
          <div className="text-xs font-medium text-[var(--text)] truncate">{o.userEmail}</div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">
            {formatCurrency(o.charge, 2, siteSettings.currency)} · Qty {o.quantity.toLocaleString()}
          </div>
        </div>
      ),
    },
    {
      key: 'provider',
      header: 'Provider & Diagnostic',
      render: (o) => (
        <div className="min-w-[220px] max-w-[340px]">
          <div className="text-xs font-medium text-[var(--text)] truncate">
            {o.activeProviderName || o.providerName || 'Unmapped'} · {o.serviceName}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] truncate">{o.link}</div>
          {(o.needsReviewReason || o.errorMessage) && (
            <div className="text-[11px] mt-0.5 line-clamp-2" style={{ color: 'var(--danger-text)' }}>
              {o.needsReviewReason || o.errorMessage}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => <StatusBadge status={o.status} />,
    },
    {
      key: 'actions',
      header: 'Resolution',
      align: 'right',
      render: (o) => {
        const docKey = o.docId || String(o.id);
        const isBusy = busyId === docKey;
        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleRetry(docKey)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              disabled={isBusy || providers.length === 0}
              onClick={() => openSwitchModal(o)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-50"
            >
              <ArrowRightLeft className="w-3 h-3 text-[var(--primary)]" />
              <span>Switch Provider</span>
            </button>
            {!o.refunded && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleRefund(docKey)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer disabled:opacity-50"
                style={{ color: 'var(--danger-text)' }}
              >
                <Undo2 className="w-3 h-3" />
                <span>Refund</span>
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const logColumns: DataTableColumn<ProviderApiLogEntry>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      render: (l) => (
        <span className="font-mono text-xs text-[var(--text-muted)] whitespace-nowrap">
          {l.createdAt ? l.createdAt.slice(0, 19).replace('T', ' ') : '—'}
        </span>
      ),
    },
    {
      key: 'provider',
      header: 'Provider',
      render: (l) => <span className="text-xs font-semibold text-[var(--text)]">{l.providerName || l.providerId}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => (
        <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]">
          {l.action}
          {l.orderNumber ? ` · #${l.orderNumber}` : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Result',
      render: (l) => (
        <span
          className="px-2 py-0.5 text-[11px] font-semibold rounded capitalize"
          style={{
            backgroundColor: l.status === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)',
            color: l.status === 'success' ? 'var(--success-text)' : 'var(--danger-text)',
          }}
        >
          {l.status.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'latency',
      header: 'Latency',
      align: 'right',
      render: (l) => <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">{l.latencyMs}ms</span>,
    },
    {
      key: 'error',
      header: 'Sanitized Output / Error',
      render: (l) => (
        <span className="text-xs text-[var(--text-muted)] font-mono truncate max-w-[260px] block">
          {l.error || 'OK'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Process Pending Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Auto-Purchase Order Queue</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Resolve stalled, awaiting-stock, failed, and timeout-ambiguous orders. Switch providers or trigger manual retries safely.
          </p>
        </div>

        <button
          type="button"
          onClick={handleProcessPending}
          disabled={processingPending}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
        >
          {processingPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          <span>{processingPending ? 'Processing...' : 'Process Pending Orders'}</span>
        </button>
      </div>

      {/* Needs Review Warning */}
      {countsByTab['Needs Review'] > 0 && (
        <div
          role="alert"
          className="p-4 rounded-[var(--radius)] border border-[var(--border)] flex items-start gap-3 text-xs"
          style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>{countsByTab['Needs Review']} order(s) require manual review:</strong> Upstream timed out before
            confirming receipt. Check the provider panel before clicking Retry or Refund so funds are not double-spent.
          </div>
        </div>
      )}

      {/* Queue Tabs */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Order queue status filter">
        {(['All Queue', 'Pending', 'Pending - Awaiting Stock', 'Needs Review', 'Failed'] as const).map((t) => {
          const active = tab === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(t);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[var(--radius)] border cursor-pointer ${
                active
                  ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)] font-semibold'
                  : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <span>{t}</span>
              <span className="font-mono text-[11px] opacity-80">({countsByTab[t]})</span>
            </button>
          );
        })}
      </div>

      <DataTable
        columns={queueColumns}
        data={pagedQueue.items}
        rowKey={(o) => o.docId || o.id}
        page={pagedQueue.currentPage}
        totalPages={pagedQueue.totalPages}
        totalItems={pagedQueue.totalItems}
        onPageChange={setPage}
        emptyTitle="Queue is clear"
        emptyDescription="No orders currently waiting in this queue state."
      />

      {/* Provider API Call Logs */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[var(--primary)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text)]">Provider API Call Logs</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Timestamped upstream requests, latency, and sanitized errors (API keys always redacted).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefreshLogs}
            disabled={refreshingLogs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
          >
            {refreshingLogs ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)]" />
            )}
            <span>Refresh Logs</span>
          </button>
        </div>

        <DataTable
          columns={logColumns}
          data={pagedLogs.items}
          rowKey={(l) => l.id}
          page={pagedLogs.currentPage}
          totalPages={pagedLogs.totalPages}
          totalItems={pagedLogs.totalItems}
          onPageChange={setLogsPage}
          emptyTitle="No provider API calls logged yet"
          emptyDescription="Upstream balance checks, order forwards, and status syncs will appear here."
        />
      </div>

      {/* Switch Provider Modal */}
      <Modal
        open={Boolean(switchTarget)}
        onClose={() => setSwitchTarget(null)}
        title={`Switch Provider · Order #${switchTarget?.id ?? ''}`}
        subtitle="Route this order to a different upstream provider and service ID."
      >
        <form onSubmit={handleConfirmSwitch} className="space-y-4">
          <div>
            <label htmlFor="sw-prov" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Target Provider
            </label>
            <select
              id="sw-prov"
              value={switchProviderId}
              onChange={(e) => setSwitchProviderId(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            >
              <option value="">Select provider...</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Bal: {formatCurrency(p.balance, 2, p.currency)} {p.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sw-svc-id" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Target Provider Service ID
            </label>
            <input
              id="sw-svc-id"
              type="text"
              value={switchProviderServiceId}
              onChange={(e) => setSwitchProviderServiceId(e.target.value)}
              placeholder="e.g. 421"
              required
              className="w-full px-3 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSwitchTarget(null)}
              className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={switching}
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {switching ? 'Dispatching...' : 'Switch & Dispatch'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
