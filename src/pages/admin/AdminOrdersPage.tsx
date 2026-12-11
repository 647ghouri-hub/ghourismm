import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Loader2, Play, RefreshCw, RotateCcw, Search, Undo2 } from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import { OrderStatus, SmmOrder } from '../../types/smm';
import { formatCurrency, paginateItems } from '../../utils/smm';

const ALL_STATUSES: OrderStatus[] = [
  'Pending',
  'Pending - Awaiting Stock',
  'Processing',
  'In Progress',
  'Needs Review',
  'Completed',
  'Partial',
  'Canceled',
  'Failed',
];

export function AdminOrdersPage() {
  const {
    orders,
    providers,
    services,
    siteSettings,
    syncOrdersNow,
    updateOrderStatus,
    resendFailedOrder,
    switchOrderProvider,
    refundOrder,
    processPendingOrders,
  } = useAppState();
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [syncing, setSyncing] = useState(false);
  const [processingPending, setProcessingPending] = useState(false);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);

  const [switchTarget, setSwitchTarget] = useState<SmmOrder | null>(null);
  const [switchProviderId, setSwitchProviderId] = useState('');
  const [switchProviderServiceId, setSwitchProviderServiceId] = useState('');
  const [switching, setSwitching] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id).includes(q) ||
        o.userEmail.toLowerCase().includes(q) ||
        o.providerOrderId.toLowerCase().includes(q) ||
        (o.activeProviderName || o.providerName || '').toLowerCase().includes(q) ||
        o.serviceName.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, query]);

  const paged = useMemo(() => paginateItems(filtered, page, 10), [filtered, page]);

  const handleSync = async () => {
    setSyncing(true);
    await syncOrdersNow();
    setSyncing(false);
  };

  const handleProcessPending = async () => {
    setProcessingPending(true);
    await processPendingOrders();
    setProcessingPending(false);
  };

  const handleResend = async (docKey: string) => {
    setBusyOrder(docKey);
    await resendFailedOrder(docKey);
    setBusyOrder(null);
  };

  const handleRefund = async (docKey: string) => {
    setBusyOrder(docKey);
    await refundOrder(docKey);
    setBusyOrder(null);
  };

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
    if (ok) setSwitchTarget(null);
  };

  const columns: DataTableColumn<SmmOrder>[] = [
    {
      key: 'id',
      header: 'Order & Provider ID',
      render: (o) => (
        <div>
          <div className="font-mono text-xs font-bold tabular-nums">#{o.id}</div>
          <div className="font-mono text-[11px] text-[var(--text-muted)]">
            {o.providerOrderId ? `Prov #${o.providerOrderId}` : '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'provider',
      header: 'Provider',
      render: (o) => (
        <div className="min-w-[110px]">
          <div className="text-xs font-semibold text-[var(--text)] truncate">
            {o.activeProviderName || o.providerName || '—'}
          </div>
          {o.usedBackupProvider && (
            <span className="inline-block mt-0.5 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[var(--accent-soft)] text-[var(--primary)]">
              Backup Failover
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'user',
      header: 'User',
      render: (o) => <span className="text-xs text-[var(--text)]">{o.userEmail}</span>,
    },
    {
      key: 'service',
      header: 'Service & Link',
      render: (o) => (
        <div className="min-w-[200px] max-w-[280px]">
          <div className="font-medium text-xs text-[var(--text)] truncate">{o.serviceName}</div>
          <div className="text-[11px] text-[var(--text-muted)] truncate">{o.link}</div>
          {(o.needsReviewReason || o.errorMessage) && (
            <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--danger-text)' }}>
              {o.needsReviewReason || o.errorMessage}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Qty / Rem',
      align: 'right',
      render: (o) => (
        <div className="font-mono text-xs tabular-nums">
          <div>{o.quantity.toLocaleString()}</div>
          <div className="text-[11px] text-[var(--text-muted)]">rem {o.remains.toLocaleString()}</div>
        </div>
      ),
    },
    {
      key: 'financials',
      header: 'Sell / Cost / Profit',
      align: 'right',
      render: (o) => {
        const netSell = Math.max(0, (o.sellPrice ?? o.charge) - (o.refundedAmount ?? 0));
        const cost =
          o.status === 'Canceled' || o.status === 'Failed'
            ? 0
            : Number(o.providerActualCharge ?? o.providerCost ?? 0);
        const profit = o.profit !== undefined ? o.profit : netSell - cost;
        return (
          <div className="font-mono text-xs tabular-nums whitespace-nowrap">
            <div className="font-bold text-[var(--text)]">
              {formatCurrency(o.charge, 2, siteSettings.currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Cost {formatCurrency(cost, 2, siteSettings.currency)}
            </div>
            <div
              className="text-[11px] font-semibold"
              style={{ color: profit >= 0 ? 'var(--success-text)' : 'var(--danger-text)' }}
            >
              {profit >= 0 ? '+' : ''}
              {formatCurrency(profit, 2, siteSettings.currency)}
            </div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={o.status} />
          {o.refillStatus && o.refillStatus !== 'None' && (
            <span className="text-[10px] font-semibold text-[var(--primary)]">Refill: {o.refillStatus}</span>
          )}
        </div>
      ),
    },
    {
      key: 'override',
      header: 'Controls',
      align: 'right',
      render: (o) => {
        const docKey = o.docId || String(o.id);
        const isBusy = busyOrder === docKey;
        const canRetry = ['Pending', 'Pending - Awaiting Stock', 'Failed', 'Needs Review'].includes(o.status);
        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            <select
              value={o.status}
              disabled={isBusy}
              aria-label={`Change status for order ${o.id}`}
              onChange={(e) => updateOrderStatus(docKey, e.target.value as OrderStatus)}
              className="px-2 py-1 text-xs rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            {canRetry && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleResend(docKey)}
                  title="Retry dispatch to provider"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy || providers.length === 0}
                  onClick={() => openSwitchModal(o)}
                  title="Switch provider"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-50"
                >
                  <ArrowRightLeft className="w-3 h-3 text-[var(--primary)]" />
                </button>
              </>
            )}
            {o.status !== 'Canceled' && o.status !== 'Failed' && !o.refunded && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleRefund(docKey)}
                title="Refund order via ledger"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer disabled:opacity-50"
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', ...ALL_STATUSES] as const).map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setStatusFilter(tab);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius)] border cursor-pointer ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)] font-semibold'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleProcessPending}
            disabled={processingPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
          >
            {processingPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
            ) : (
              <Play className="w-3.5 h-3.5 text-[var(--primary)]" />
            )}
            <span>Process Pending</span>
          </button>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)]" />
            )}
            <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
          </button>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, user, provider..."
              aria-label="Search admin orders"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
            />
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={paged.items}
        rowKey={(o) => o.docId || o.id}
        page={paged.currentPage}
        totalPages={paged.totalPages}
        totalItems={paged.totalItems}
        onPageChange={setPage}
      />

      <Modal
        open={Boolean(switchTarget)}
        onClose={() => setSwitchTarget(null)}
        title={`Switch Provider · Order #${switchTarget?.id ?? ''}`}
        subtitle="Route this order to a different upstream provider and service ID."
      >
        <form onSubmit={handleConfirmSwitch} className="space-y-4">
          <div>
            <label htmlFor="ord-sw-prov" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Target Provider
            </label>
            <select
              id="ord-sw-prov"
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
            <label htmlFor="ord-sw-svc" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Target Provider Service ID
            </label>
            <input
              id="ord-sw-svc"
              type="text"
              value={switchProviderServiceId}
              onChange={(e) => setSwitchProviderServiceId(e.target.value)}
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
