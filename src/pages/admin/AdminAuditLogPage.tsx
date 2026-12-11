import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { useAppState } from '../../context/AppStateContext';
import { AuditLogEntry } from '../../types/smm';
import { paginateItems } from '../../utils/smm';

export function AdminAuditLogPage() {
  const { auditLogs, adminRole } = useAppState();
  const [severity, setSeverity] = useState<'all' | AuditLogEntry['severity']>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (severity !== 'all' && l.severity !== severity) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        (l.oldValue || '').toLowerCase().includes(q) ||
        (l.newValue || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, severity, query]);

  const paged = useMemo(() => paginateItems(filtered, page, 10), [filtered, page]);

  const columns: DataTableColumn<AuditLogEntry>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (l) => (
        <div className="space-y-0.5 whitespace-nowrap">
          <div className="font-mono text-xs text-[var(--text-muted)]">{l.timestamp}</div>
          {l.ip && <div className="font-mono text-[10px] text-[var(--text-muted)]">IP: {l.ip}</div>}
        </div>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (l) => (
        <div className="space-y-0.5">
          <div className="font-mono text-xs text-[var(--text)]">{l.actor}</div>
          <span
            className="inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded capitalize"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--primary)' }}
          >
            {l.actorRole || 'admin'}
          </span>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => <span className="text-xs font-semibold text-[var(--text)] whitespace-nowrap">{l.action}</span>,
    },
    {
      key: 'target',
      header: 'Target',
      render: (l) => <span className="font-mono text-xs text-[var(--primary)] whitespace-nowrap">{l.target}</span>,
    },
    {
      key: 'detail',
      header: 'Details & Change Diff',
      render: (l) => (
        <div className="min-w-[260px] space-y-1">
          <div className="text-xs text-[var(--text-muted)]">{l.detail}</div>
          {(l.oldValue || l.newValue) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
              {l.oldValue && (
                <span
                  className="px-1.5 py-0.5 rounded"
                  style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
                >
                  {l.oldValue}
                </span>
              )}
              {l.oldValue && l.newValue && <span className="text-[var(--text-muted)]">→</span>}
              {l.newValue && (
                <span
                  className="px-1.5 py-0.5 rounded"
                  style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success-text)' }}
                >
                  {l.newValue}
                </span>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'severity',
      header: 'Level',
      render: (l) => {
        const style =
          l.severity === 'critical'
            ? { backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }
            : l.severity === 'warning'
              ? { backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }
              : { backgroundColor: 'var(--accent-soft)', color: 'var(--primary)' };
        return (
          <span className="px-2 py-0.5 text-[11px] font-semibold rounded capitalize" style={style}>
            {l.severity}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div
        className="px-4 py-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-wrap items-center justify-between gap-2 text-xs"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <span className="font-semibold text-[var(--text)]">
          {adminRole === 'owner'
            ? 'Global Audit Trail (Owner View — all administrators & automated events)'
            : 'Personal Audit Trail (showing actions executed by your account)'}
        </span>
        <span className="font-mono text-[var(--text-muted)]">{auditLogs.length} events</span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5">
          {(['all', 'info', 'warning', 'critical'] as const).map((lvl) => {
            const active = severity === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setSeverity(lvl);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius)] border capitalize cursor-pointer ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)] font-semibold'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {lvl}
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
            placeholder="Search actor, diff, target..."
            aria-label="Search audit log"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={paged.items}
        rowKey={(l) => l.id}
        page={paged.currentPage}
        totalPages={paged.totalPages}
        totalItems={paged.totalItems}
        onPageChange={setPage}
      />
    </div>
  );
}
