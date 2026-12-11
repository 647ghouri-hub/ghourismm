import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { PlatformIcon } from '../../components/ui/PlatformIcon';
import { useAppState } from '../../context/AppStateContext';
import { PLATFORMS } from '../../data/mockData';
import { SmmService } from '../../types/smm';
import { filterServices, paginateItems } from '../../utils/smm';

export function DashboardServicesPage() {
  const { services, categories, formatPrice } = useAppState();
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const visibleServices = useMemo(() => {
    return services.filter((s) => {
      const cat = categories.find((c) => c.name === s.category);
      return cat ? cat.enabled : true;
    });
  }, [services, categories]);

  const categoryOptions = useMemo(() => {
    const ordered = [...categories]
      .filter((c) => c.enabled)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => c.name);
    for (const s of visibleServices) {
      if (s.enabled && !ordered.includes(s.category)) {
        ordered.push(s.category);
      }
    }
    return ordered.length > 0 ? ordered : PLATFORMS;
  }, [categories, visibleServices]);

  const filtered = useMemo(
    () => filterServices(visibleServices, query, category, true),
    [visibleServices, query, category]
  );

  const paged = useMemo(() => paginateItems(filtered, page, 8), [filtered, page]);

  const columns: DataTableColumn<SmmService>[] = [
    {
      key: 'id',
      header: 'ID',
      render: (s) => <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">{s.id}</span>,
    },
    {
      key: 'name',
      header: 'Service',
      render: (s) => (
        <div className="min-w-[240px]">
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <PlatformIcon platform={s.category} className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>{s.category}</span>
            {s.refill && <span>· Refill</span>}
          </div>
          <div className="font-medium text-[var(--text)]">{s.name}</div>
        </div>
      ),
    },
    {
      key: 'rate',
      header: 'Rate / 1K',
      align: 'right',
      render: (s) => (
        <span className="font-mono font-semibold text-[var(--primary)] tabular-nums">
          {formatPrice(s.ratePer1000, 2)}
        </span>
      ),
    },
    {
      key: 'bounds',
      header: 'Min / Max',
      align: 'right',
      render: (s) => (
        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
          {s.min.toLocaleString()} / {s.max.toLocaleString()}
        </span>
      ),
    },
    {
      key: 'avgTime',
      header: 'Avg Time',
      align: 'right',
      render: (s) => <span className="text-xs text-[var(--text-muted)] whitespace-nowrap">{s.avgTime}</span>,
    },
    {
      key: 'order',
      header: 'Order',
      align: 'right',
      render: (s) => (
        <Link
          to={`/dashboard/new-order?serviceId=${s.id}`}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
        >
          <span>Select</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {['All', ...categoryOptions].map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[var(--radius)] border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <PlatformIcon platform={cat} className="w-3.5 h-3.5" />
                <span>{cat}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search services..."
            aria-label="Search dashboard services"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={paged.items}
        rowKey={(s) => s.id}
        page={paged.currentPage}
        totalPages={paged.totalPages}
        totalItems={paged.totalItems}
        onPageChange={setPage}
      />
    </div>
  );
}
