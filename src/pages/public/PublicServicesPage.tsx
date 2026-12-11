import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Info, RefreshCw, Search } from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PlatformIcon } from '../../components/ui/PlatformIcon';
import { useAppState } from '../../context/AppStateContext';
import { PLATFORMS } from '../../data/mockData';
import { SmmService } from '../../types/smm';
import { filterServices, paginateItems } from '../../utils/smm';

export function PublicServicesPage() {
  const { services, categories, formatPrice } = useAppState();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCat = searchParams.get('category') || 'All';

  const [category, setCategory] = useState<string>(initialCat);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedService, setSelectedService] = useState<SmmService | null>(null);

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

  const handleCategoryChange = (next: string) => {
    setCategory(next);
    setPage(1);
    if (next === 'All') {
      searchParams.delete('category');
    } else {
      searchParams.set('category', next);
    }
    setSearchParams(searchParams, { replace: true });
  };

  const columns: DataTableColumn<SmmService>[] = [
    {
      key: 'id',
      header: 'ID',
      render: (s) => <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">{s.id}</span>,
    },
    {
      key: 'service',
      header: 'Service',
      render: (s) => (
        <div className="min-w-[260px]">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-0.5">
            <PlatformIcon platform={s.category} className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>{s.category}</span>
            {s.refill && <span>· 30–60D Refill</span>}
          </div>
          <div className="font-medium text-[var(--text)]">{s.name}</div>
        </div>
      ),
    },
    {
      key: 'rate',
      header: 'Rate / 1,000',
      align: 'right',
      render: (s) => (
        <span className="font-mono font-semibold text-[var(--primary)] tabular-nums whitespace-nowrap">
          {formatPrice(s.ratePer1000, 2)}
        </span>
      ),
    },
    {
      key: 'min',
      header: 'Min',
      align: 'right',
      render: (s) => <span className="font-mono text-xs tabular-nums">{s.min.toLocaleString()}</span>,
    },
    {
      key: 'max',
      header: 'Max',
      align: 'right',
      render: (s) => <span className="font-mono text-xs tabular-nums">{s.max.toLocaleString()}</span>,
    },
    {
      key: 'avgTime',
      header: 'Avg Time',
      align: 'right',
      render: (s) => <span className="text-xs text-[var(--text-muted)] whitespace-nowrap">{s.avgTime}</span>,
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedService(s)}
            aria-label={`View details for ${s.name}`}
            className="p-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
          </button>
          <Link
            to={`/dashboard/new-order?serviceId=${s.id}`}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            <span>Order</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
            Public Service Directory
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-[var(--text-muted)]">
            Live rates per 1,000 units, order limits, and average fulfillment durations across all networks.
          </p>
        </div>
        <Link
          to="/dashboard/new-order"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-[var(--radius)] whitespace-nowrap shrink-0"
          style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
        >
          <span>Launch Order Console</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div className="flex flex-wrap items-center gap-1.5">
          {['All', ...categoryOptions].map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => handleCategoryChange(cat)}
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

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by service name or ID..."
            aria-label="Search services"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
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
        emptyTitle="No services match your filters"
        emptyDescription="Clear the search query or switch back to All platforms."
        emptyAction={
          <button
            type="button"
            onClick={() => {
              setQuery('');
              handleCategoryChange('All');
            }}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
          >
            Reset Filters
          </button>
        }
      />

      <Modal
        open={Boolean(selectedService)}
        onClose={() => setSelectedService(null)}
        title={selectedService?.name ?? 'Service Specifications'}
        subtitle={selectedService ? `Service ID #${selectedService.id} · ${selectedService.category}` : undefined}
      >
        {selectedService && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              {selectedService.description}
            </p>
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-sm">
              <div>
                <span className="text-xs text-[var(--text-muted)] block">Rate per 1,000</span>
                <span className="font-mono font-bold text-[var(--primary)] tabular-nums">
                  {formatPrice(selectedService.ratePer1000, 2)}
                </span>
              </div>
              <div>
                <span className="text-xs text-[var(--text-muted)] block">Average Time</span>
                <span className="font-medium text-[var(--text)]">{selectedService.avgTime}</span>
              </div>
              <div>
                <span className="text-xs text-[var(--text-muted)] block">Minimum Order</span>
                <span className="font-mono tabular-nums">{selectedService.min.toLocaleString()}</span>
              </div>
              <div>
                <span className="text-xs text-[var(--text-muted)] block">Maximum Order</span>
                <span className="font-mono tabular-nums">{selectedService.max.toLocaleString()}</span>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)]" />
                {selectedService.refill ? 'Refill guarantee included' : 'No refill coverage'}
              </span>
              <span>·</span>
              <span>{selectedService.dripFeed ? 'Drip-feed supported' : 'Single batch delivery'}</span>
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
              >
                Close
              </button>
              <Link
                to={`/dashboard/new-order?serviceId=${selectedService.id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-[var(--radius)]"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                <span>Order This Service</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
