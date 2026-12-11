import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, RefreshCw, Search, XCircle } from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { PlatformIcon } from '../../components/ui/PlatformIcon';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import { OrderStatus, SmmOrder } from '../../types/smm';
import { paginateItems } from '../../utils/smm';

const STATUS_TABS: Array<'All' | OrderStatus> = [
  'All',
  'Pending',
  'Pending - Awaiting Stock',
  'Processing',
  'In Progress',
  'Completed',
  'Partial',
  'Canceled',
  'Failed',
];

export function OrdersPage() {
  const { orders, services, formatPrice, refillOrder, cancelOrder } = useAppState();
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id).includes(q) ||
        o.serviceName.toLowerCase().includes(q) ||
        o.link.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, query]);

  const paged = useMemo(() => paginateItems(filtered, page, 8), [filtered, page]);

  const columns: DataTableColumn<SmmOrder>[] = [
    {
      key: 'id',
      header: 'Order ID',
      render: (o) => <span className="font-mono text-xs font-semibold tabular-nums">#{o.id}</span>,
    },
    {
      key: 'date',
      header: 'Created',
      render: (o) => <span className="font-mono text-xs text-[var(--text-muted)] whitespace-nowrap">{o.createdAt}</span>,
    },
    {
      key: 'service',
      header: 'Service & Target Link',
      render: (o) => (
        <div className="min-w-[230px] max-w-[320px]">
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] mb-0.5">
            <PlatformIcon platform={o.category} className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>{o.category}</span>
            {o.serviceType && o.serviceType !== 'Default' && <span>· {o.serviceType}</span>}
          </div>
          <div className="font-medium text-[var(--text)] truncate">{o.serviceName}</div>
          <div className="text-xs text-[var(--text-muted)] truncate">{o.link}</div>
          {o.errorMessage && (
            <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--danger-text)' }}>
              {o.errorMessage}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Quantity',
      align: 'right',
      render: (o) => <span className="font-mono text-xs tabular-nums">{o.quantity.toLocaleString()}</span>,
    },
    {
      key: 'remains',
      header: 'Remains',
      align: 'right',
      render: (o) => <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">{o.remains.toLocaleString()}</span>,
    },
    {
      key: 'charge',
      header: 'Charge',
      align: 'right',
      render: (o) => (
        <span className="font-mono font-semibold text-xs tabular-nums">
          {formatPrice(o.charge, 2)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={o.status} />
          {o.refillStatus && o.refillStatus !== 'None' && (
            <span className="text-[11px] font-medium text-[var(--primary)]">
              Refill: {o.refillStatus}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (o) => {
        const svc = services.find((s) => s.id === o.serviceId || s.docId === o.serviceDocId);
        const canRefill =
          (o.refillSupported || svc?.refill) &&
          o.status === 'Completed' &&
          (!o.refillStatus || o.refillStatus === 'None' || o.refillStatus === 'Rejected');
        const canCancel =
          (o.cancelSupported || svc?.cancel) &&
          ['Pending', 'Pending - Awaiting Stock', 'Processing', 'In Progress'].includes(o.status);
        const docKey = o.docId || String(o.id);

        if (!canRefill && !canCancel) {
          return <span className="text-xs text-[var(--text-muted)]">—</span>;
        }
        return (
          <div className="inline-flex items-center gap-1.5">
            {canRefill && (
              <button
                type="button"
                onClick={() => refillOrder(docKey)}
                aria-label={`Request refill for order ${o.id}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3 text-[var(--primary)]" />
                <span>Refill</span>
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                onClick={() => cancelOrder(docKey)}
                aria-label={`Cancel order ${o.id}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer whitespace-nowrap"
                style={{ color: 'var(--danger-text)' }}
              >
                <XCircle className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Order status filter">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatusFilter(tab);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius)] border transition-colors cursor-pointer whitespace-nowrap ${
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

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search order ID or link..."
              aria-label="Search orders"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>
          <Link
            to="/dashboard/new-order"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>New Order</span>
          </Link>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={paged.items}
        rowKey={(o) => o.id}
        page={paged.currentPage}
        totalPages={paged.totalPages}
        totalItems={paged.totalItems}
        onPageChange={setPage}
        emptyTitle="No orders found"
        emptyDescription="No orders match the current status tab or search term."
      />
    </div>
  );
}
