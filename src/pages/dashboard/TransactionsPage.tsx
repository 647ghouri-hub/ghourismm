import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { useAppState } from '../../context/AppStateContext';
import { Transaction, TransactionType } from '../../types/smm';
import { paginateItems } from '../../utils/smm';

export function TransactionsPage() {
  const { transactions, formatPrice } = useAppState();
  const [typeFilter, setTypeFilter] = useState<'All' | TransactionType>('All');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'All' && t.type !== typeFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.reason || '').toLowerCase().includes(q) ||
        t.method.toLowerCase().includes(q)
      );
    });
  }, [transactions, typeFilter, query]);

  const paged = useMemo(() => paginateItems(filtered, page, 8), [filtered, page]);

  const columns: DataTableColumn<Transaction>[] = [
    {
      key: 'id',
      header: 'Ledger ID',
      render: (t) => <span className="font-mono text-xs font-semibold tabular-nums">{t.id.slice(0, 10)}</span>,
    },
    {
      key: 'date',
      header: 'Timestamp',
      render: (t) => <span className="font-mono text-xs text-[var(--text-muted)] whitespace-nowrap">{t.date}</span>,
    },
    {
      key: 'type',
      header: 'Type',
      render: (t) => <span className="text-xs font-semibold text-[var(--text)]">{t.type}</span>,
    },
    {
      key: 'description',
      header: 'Description & Reason',
      render: (t) => (
        <div className="min-w-[240px]">
          <div className="text-sm text-[var(--text)]">{t.description}</div>
          {(t.reason || t.actorEmail) && (
            <div className="text-[11px] text-[var(--text-muted)]">
              {t.reason}
              {t.actorEmail ? ` · By ${t.actorEmail}` : ''}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Method',
      render: (t) => <span className="text-xs text-[var(--text-muted)] whitespace-nowrap">{t.method}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (t) => (
        <span
          className="font-mono text-xs font-bold tabular-nums whitespace-nowrap"
          style={{ color: t.amount >= 0 ? 'var(--success-text)' : 'var(--text)' }}
        >
          {t.amount >= 0
            ? `+${formatPrice(t.amount, 2)}`
            : `-${formatPrice(Math.abs(t.amount), 2)}`}
        </span>
      ),
    },
    {
      key: 'balanceAfter',
      header: 'Before → After',
      align: 'right',
      render: (t) => (
        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
          {t.balanceBefore !== undefined ? `${formatPrice(t.balanceBefore, 2)} → ` : ''}
          <strong className="text-[var(--text)]">{formatPrice(t.balanceAfter, 2)}</strong>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', 'Deposit', 'Order', 'Refund', 'Adjustment'] as const).map((tp) => {
            const active = typeFilter === tp;
            return (
              <button
                key={tp}
                type="button"
                onClick={() => {
                  setTypeFilter(tp);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius)] border transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)] font-semibold'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tp}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search transactions..."
            aria-label="Search transactions"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={paged.items}
        rowKey={(t) => t.id}
        page={paged.currentPage}
        totalPages={paged.totalPages}
        totalItems={paged.totalItems}
        onPageChange={setPage}
      />
    </div>
  );
}
