import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Database,
  Download,
  Edit3,
  FolderKanban,
  GripVertical,
  Loader2,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PlatformIcon } from '../../components/ui/PlatformIcon';
import { useAppState } from '../../context/AppStateContext';
import { PLATFORMS } from '../../data/mockData';
import type { ProviderRawService, ServiceType, SmmService } from '../../types/smm';
import { reorderArrayItems } from '../../utils/rbac';
import { computeResellerPrice, filterServices, formatCurrency, paginateItems } from '../../utils/smm';

const CATEGORY_ICONS = ['Camera', 'Music2', 'Play', 'Share2', 'Send', 'AtSign', 'Layers', 'Globe'] as const;

export function AdminServicesPage() {
  const {
    services,
    categories,
    providers,
    siteSettings,
    fetchProviderRawServices,
    importSelectedServices,
    syncAllServicePrices,
    seedInitialCatalog,
    createManualService,
    deleteService,
    reorderServices,
    createCategory,
    reorderCategories,
    deleteCategory,
    updateServiceDetails,
    bulkServicesAction,
    showToast,
  } = useAppState();
  const [searchParams, setSearchParams] = useSearchParams();
  const cs = siteSettings.currencySymbol;

  // Catalog filters & selection (keyed by Firestore docId)
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [bulkMargin, setBulkMargin] = useState(String(siteSettings.globalMarginPercent || 60));
  const [bulkCategory, setBulkCategory] = useState('Instagram');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [syncingPrices, setSyncingPrices] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SmmService | null>(null);

  // Manual service creation modal
  const [manualOpen, setManualOpen] = useState(false);
  const [creatingManual, setCreatingManual] = useState(false);
  const [manualForm, setManualForm] = useState({
    name: '',
    category: 'Instagram',
    serviceType: 'Default' as ServiceType,
    description: '',
    ratePer1000: '3.50',
    min: '50',
    max: '25000',
    avgTime: '30 mins',
    refill: false,
    dripFeed: false,
    cancel: false,
    enabled: true,
  });

  // Categories manager modal
  const [catOpen, setCatOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState<string>('Layers');
  const [catMargin, setCatMargin] = useState(String(siteSettings.globalMarginPercent || 60));
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [savingCat, setSavingCat] = useState(false);
  const [catDragIndex, setCatDragIndex] = useState<number | null>(null);

  // Edit single service modal
  const [editing, setEditing] = useState<SmmService | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    category: 'Instagram',
    serviceType: 'Default' as ServiceType,
    description: '',
    marginPercent: '60',
    ratePer1000: '1.00',
    min: '10',
    max: '10000',
    refill: true,
    cancel: false,
    enabled: true,
    backupProviderId: '',
    backupProviderServiceId: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Import Services modal
  const [importOpen, setImportOpen] = useState(false);
  const [importProviderId, setImportProviderId] = useState('');
  const [fetchingRaw, setFetchingRaw] = useState(false);
  const [rawServices, setRawServices] = useState<ProviderRawService[]>([]);
  const [rawQuery, setRawQuery] = useState('');
  const [rawCategory, setRawCategory] = useState('All');
  const [rawPage, setRawPage] = useState(1);
  const [pickedRawIds, setPickedRawIds] = useState<string[]>([]);
  const [globalImportMargin, setGlobalImportMargin] = useState(String(siteSettings.globalMarginPercent || 60));
  const [categoryMargins, setCategoryMargins] = useState<Record<string, string>>({});
  const [rowMargins, setRowMargins] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);

  // Open import modal automatically when navigated from Providers -> Import
  useEffect(() => {
    const qp = searchParams.get('importProvider');
    if (qp) {
      setImportProviderId(qp);
      setImportOpen(true);
    } else if (!importProviderId && providers[0]) {
      setImportProviderId(providers[0].id);
    }
  }, [searchParams, providers, importProviderId]);

  const docKeyOf = (s: SmmService) => s.docId || String(s.id);

  const allCategories = useMemo(() => {
    const set = new Set<string>(categories.length > 0 ? categories.map((c) => c.name) : PLATFORMS);
    for (const s of services) {
      if (s.category) set.add(s.category);
    }
    return Array.from(set);
  }, [categories, services]);

  const filtered = useMemo(
    () => filterServices(services, query, category, false),
    [services, query, category]
  );

  const paged = useMemo(() => paginateItems(filtered, page, 10), [filtered, page]);

  const priceChangedDocIds = useMemo(
    () => services.filter((s) => s.priceChanged && s.docId).map((s) => s.docId as string),
    [services]
  );

  const toggleSelectAllPage = () => {
    const pageKeys = paged.items.map(docKeyOf);
    const allSelected = pageKeys.length > 0 && pageKeys.every((id) => selectedDocIds.includes(id));
    if (allSelected) {
      setSelectedDocIds((prev) => prev.filter((id) => !pageKeys.includes(id)));
    } else {
      setSelectedDocIds((prev) => Array.from(new Set([...prev, ...pageKeys])));
    }
  };

  const toggleRow = (docKey: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docKey) ? prev.filter((x) => x !== docKey) : [...prev, docKey]
    );
  };

  const handleSyncPrices = async () => {
    setSyncingPrices(true);
    await syncAllServicePrices();
    setSyncingPrices(false);
  };

  const handleSeedCatalog = async () => {
    setSeeding(true);
    await seedInitialCatalog();
    setSeeding(false);
  };

  const openEditModal = (s: SmmService) => {
    setEditing(s);
    setEditForm({
      name: s.name,
      category: s.category,
      serviceType: s.serviceType,
      description: s.description,
      marginPercent: String(s.marginPercent),
      ratePer1000: String(s.ratePer1000),
      min: String(s.min),
      max: String(s.max),
      refill: s.refill,
      cancel: s.cancel,
      enabled: s.enabled,
      backupProviderId: s.backupProviderId || '',
      backupProviderServiceId: s.backupProviderServiceId || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    const targetDocId = docKeyOf(editing);
    await updateServiceDetails(targetDocId, {
      name: editForm.name.trim(),
      category: editForm.category.trim(),
      serviceType: editForm.serviceType,
      description: editForm.description.trim(),
      marginPercent: Math.max(0, Number(editForm.marginPercent) || 0),
      ratePer1000: Math.max(0, Number(editForm.ratePer1000) || 0),
      min: Math.max(1, Math.floor(Number(editForm.min) || 1)),
      max: Math.max(1, Math.floor(Number(editForm.max) || 1)),
      refill: editForm.refill,
      cancel: editForm.cancel,
      enabled: editForm.enabled,
      backupProviderId: editForm.backupProviderId.trim(),
      backupProviderServiceId: editForm.backupProviderServiceId.trim(),
    });
    setSavingEdit(false);
    setEditing(null);
  };

  const moveSortOrder = async (s: SmmService, direction: -1 | 1) => {
    const fullIdx = services.findIndex((item) => docKeyOf(item) === docKeyOf(s));
    const targetIdx = fullIdx + direction;
    if (fullIdx < 0 || targetIdx < 0 || targetIdx >= services.length) return;
    const reordered = reorderArrayItems(services, fullIdx, targetIdx);
    const orderedDocIds = reordered.map((item) => item.docId).filter((id): id is string => Boolean(id));
    if (orderedDocIds.length > 0) {
      await reorderServices(orderedDocIds);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSavingCat(true);
    const existing = editingCatId ? categories.find((c) => c.id === editingCatId) : undefined;
    const ok = await createCategory({
      id: editingCatId || undefined,
      name: catName.trim(),
      icon: catIcon,
      defaultMarginPercent: Math.max(0, Number(catMargin) || 0),
      enabled: existing ? existing.enabled : true,
      sortOrder: existing ? existing.sortOrder : categories.length + 1,
    });
    setSavingCat(false);
    if (ok) {
      setEditingCatId(null);
      setCatName('');
      setCatIcon('Layers');
      setCatMargin(String(siteSettings.globalMarginPercent || 60));
    }
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm.name.trim()) return;
    setCreatingManual(true);
    const ok = await createManualService({
      name: manualForm.name.trim(),
      category: manualForm.category.trim() || 'Instagram',
      serviceType: manualForm.serviceType,
      description: manualForm.description.trim(),
      ratePer1000: Math.max(0, Number(manualForm.ratePer1000) || 0),
      min: Math.max(1, Math.floor(Number(manualForm.min) || 1)),
      max: Math.max(1, Math.floor(Number(manualForm.max) || 1)),
      avgTime: manualForm.avgTime.trim() || '30 mins',
      refill: manualForm.refill,
      dripFeed: manualForm.dripFeed,
      cancel: manualForm.cancel,
      enabled: manualForm.enabled,
    });
    setCreatingManual(false);
    if (ok) {
      setManualOpen(false);
      setManualForm({
        name: '',
        category: allCategories[0] || 'Instagram',
        serviceType: 'Default',
        description: '',
        ratePer1000: '3.50',
        min: '50',
        max: '25000',
        avgTime: '30 mins',
        refill: false,
        dripFeed: false,
        cancel: false,
        enabled: true,
      });
    }
  };

  // Import modal helpers
  const handleFetchRaw = async () => {
    if (!importProviderId) return;
    setFetchingRaw(true);
    try {
      const list = await fetchProviderRawServices(importProviderId);
      setRawServices(list);
      setPickedRawIds([]);
      setRawCategory('All');
      setRawPage(1);
      showToast('info', 'Upstream catalog loaded', `Fetched ${list.length} services from provider.`);
    } catch (err) {
      showToast('error', 'Failed to fetch services', err instanceof Error ? err.message : 'Error');
    } finally {
      setFetchingRaw(false);
    }
  };

  const rawCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const r of rawServices) {
      if (r.category) cats.add(r.category);
    }
    return Array.from(cats);
  }, [rawServices]);

  const visibleRaw = useMemo(() => {
    const q = rawQuery.trim().toLowerCase();
    return rawServices.filter((r) => {
      if (rawCategory !== 'All' && r.category !== rawCategory) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.providerServiceId.toLowerCase().includes(q)
      );
    });
  }, [rawServices, rawCategory, rawQuery]);

  const pagedRaw = useMemo(() => paginateItems(visibleRaw, rawPage, 50), [visibleRaw, rawPage]);

  const getEffectiveImportMargin = (raw: ProviderRawService): number => {
    const rowVal = rowMargins[raw.providerServiceId];
    if (rowVal !== undefined && rowVal !== '' && Number.isFinite(Number(rowVal))) {
      return Math.max(0, Number(rowVal));
    }
    const catVal = categoryMargins[raw.category];
    if (catVal !== undefined && catVal !== '' && Number.isFinite(Number(catVal))) {
      return Math.max(0, Number(catVal));
    }
    return Math.max(0, Number(globalImportMargin) || 0);
  };

  const handleTogglePickRaw = (provSvcId: string) => {
    setPickedRawIds((prev) =>
      prev.includes(provSvcId) ? prev.filter((id) => id !== provSvcId) : [...prev, provSvcId]
    );
  };

  const handleToggleVisibleRaw = () => {
    const visibleIds = visibleRaw.map((r) => r.providerServiceId);
    const allPicked = visibleIds.length > 0 && visibleIds.every((id) => pickedRawIds.includes(id));
    if (allPicked) {
      setPickedRawIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setPickedRawIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleImportPicked = async () => {
    if (!importProviderId || pickedRawIds.length === 0) return;
    setImporting(true);
    const selectedRaw = rawServices.filter((r) => pickedRawIds.includes(r.providerServiceId));
    const items = selectedRaw.map((r) => ({
      providerServiceId: r.providerServiceId,
      name: r.name,
      category: r.category,
      serviceType: r.serviceType,
      description: r.description,
      providerRatePer1000: r.providerRatePer1000,
      marginPercent: getEffectiveImportMargin(r),
      min: r.min,
      max: r.max,
      refill: r.refill,
      dripFeed: r.dripFeed,
      cancel: r.cancel,
      enabled: true,
    }));
    const ok = await importSelectedServices(importProviderId, items);
    setImporting(false);
    if (ok) {
      setImportOpen(false);
      setPickedRawIds([]);
      if (searchParams.has('importProvider')) {
        searchParams.delete('importProvider');
        setSearchParams(searchParams, { replace: true });
      }
    }
  };

  const columns: DataTableColumn<SmmService>[] = [
    {
      key: 'select',
      header: 'Pick',
      render: (s) => {
        const key = docKeyOf(s);
        return (
          <input
            type="checkbox"
            checked={selectedDocIds.includes(key)}
            onChange={() => toggleRow(key)}
            aria-label={`Select service ${s.id}`}
            className="w-4 h-4 accent-[var(--primary)] cursor-pointer"
          />
        );
      },
    },
    {
      key: 'id',
      header: 'ID',
      render: (s) => (
        <div className="flex items-center gap-1">
          <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">#{s.id}</span>
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => moveSortOrder(s, -1)}
              aria-label={`Move service ${s.id} up`}
              className="text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => moveSortOrder(s, 1)}
              aria-label={`Move service ${s.id} down`}
              className="text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
          </div>
        </div>
      ),
    },
    {
      key: 'service',
      header: 'Catalog Service',
      render: (s) => (
        <div className="min-w-[230px]">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <PlatformIcon platform={s.category} className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>{s.category}</span>
            <span>·</span>
            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[var(--accent-soft)] text-[var(--primary)]">
              {s.serviceType}
            </span>
            {s.isManual && (
              <span
                className="px-1.5 py-0.5 text-[10px] font-semibold rounded"
                style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
              >
                Manual
              </span>
            )}
            <span>·</span>
            <span>{s.isManual ? 'Custom Fulfillment' : s.providerName}</span>
          </div>
          <div className="font-medium text-[var(--text)] mt-0.5">{s.name}</div>
          {s.backupProviderName && (
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Failover backup: {s.backupProviderName} (#{s.backupProviderServiceId})
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            {(s.lossRisk || (s.providerRatePer1000 > 0 && s.ratePer1000 + 0.0001 < s.providerRatePer1000)) && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded"
                style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>Loss Risk</span>
              </span>
            )}
            {s.providerUnavailable && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded"
                style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>Removed Upstream</span>
              </span>
            )}
            {s.priceChanged && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded"
                style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>
                  Cost changed: {formatCurrency(s.previousProviderRate ?? 0, 2, siteSettings.currency, cs)} →{' '}
                  {formatCurrency(s.providerRatePer1000, 2, siteSettings.currency, cs)}
                </span>
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'providerRate',
      header: 'Cost / 1K',
      align: 'right',
      render: (s) => (
        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
          {s.isManual ? 'Manual' : formatCurrency(s.providerRatePer1000, 2, siteSettings.currency, cs)}
        </span>
      ),
    },
    {
      key: 'margin',
      header: 'Margin %',
      align: 'right',
      render: (s) => (
        <span className="font-mono text-xs tabular-nums text-[var(--text)]">
          {s.isManual ? '—' : `${s.marginPercent}%`}
        </span>
      ),
    },
    {
      key: 'rate',
      header: 'Sell Rate',
      align: 'right',
      render: (s) => (
        <span className="font-mono text-xs font-bold text-[var(--primary)] tabular-nums">
          {formatCurrency(s.ratePer1000, 2, siteSettings.currency, cs)}
        </span>
      ),
    },
    {
      key: 'enabled',
      header: 'Status',
      align: 'center',
      render: (s) => (
        <button
          type="button"
          onClick={() => updateServiceDetails(docKeyOf(s), { enabled: !s.enabled })}
          aria-pressed={s.enabled}
          className="px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors"
          style={
            s.enabled
              ? { backgroundColor: 'var(--success-soft)', color: 'var(--success-text)' }
              : { backgroundColor: 'var(--card-hover)', color: 'var(--text-muted)' }
          }
        >
          {s.enabled ? 'Active' : 'Hidden'}
        </button>
      ),
    },
    {
      key: 'edit',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openEditModal(s)}
            aria-label={`Edit service ${s.id}`}
            className="p-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(s)}
            aria-label={`Delete service ${s.id}`}
            className="p-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer"
            style={{ color: 'var(--danger-text)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Services & Margin Control</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Import services from connected providers, configure markups, sync upstream costs, and manage catalog visibility.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCatOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
          >
            <FolderKanban className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>Categories ({categories.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>Manual Service</span>
          </button>
          {services.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedCatalog}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5 text-[var(--primary)]" />}
              <span>Seed Starter Catalog</span>
            </button>
          )}
          <button
            type="button"
            disabled={syncingPrices}
            onClick={handleSyncPrices}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
          >
            {syncingPrices ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)]" />
            )}
            <span>{syncingPrices ? 'Syncing Prices...' : 'Sync Prices'}</span>
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Import Services</span>
          </button>
        </div>
      </div>

      {/* Flagged Price Changes Alert */}
      {priceChangedDocIds.length > 0 && (
        <div
          className="p-3.5 rounded-[var(--radius)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {priceChangedDocIds.length} service(s) had upstream provider cost changes during sync.
            </span>
          </div>
          <button
            type="button"
            onClick={() => bulkServicesAction(priceChangedDocIds, 'applySyncedPrices')}
            className="px-3 py-1.5 font-semibold rounded-md cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            Recalculate Sell Prices Using Current Margins
          </button>
        </div>
      )}

      {/* Margin & Bulk Controls */}
      <div
        className="p-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAllPage}
              className="px-3 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
            >
              Toggle Page ({selectedDocIds.length} selected)
            </button>

            <div className="flex items-center gap-1.5">
              <div className="relative w-24">
                <Percent className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={bulkMargin}
                  onChange={(e) => setBulkMargin(e.target.value)}
                  aria-label="Bulk profit margin percentage"
                  className="w-full pl-2.5 pr-6 py-1.5 text-xs font-mono tabular-nums rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>
              <button
                type="button"
                disabled={selectedDocIds.length === 0}
                onClick={() =>
                  bulkServicesAction(selectedDocIds, 'margin', {
                    marginPercent: Math.max(0, Number(bulkMargin) || 0),
                  })
                }
                className="px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                Apply Margin
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                aria-label="Target bulk category"
                className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={selectedDocIds.length === 0}
                onClick={() =>
                  bulkServicesAction(selectedDocIds, 'category', { category: bulkCategory })
                }
                className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-40"
              >
                Set Category
              </button>
            </div>

            <button
              type="button"
              disabled={selectedDocIds.length === 0}
              onClick={() => bulkServicesAction(selectedDocIds, 'enable')}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-40"
            >
              Enable
            </button>
            <button
              type="button"
              disabled={selectedDocIds.length === 0}
              onClick={() => bulkServicesAction(selectedDocIds, 'disable')}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-40"
            >
              Disable
            </button>
            <button
              type="button"
              disabled={selectedDocIds.length === 0}
              onClick={() => setConfirmBulkDelete(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer disabled:opacity-40"
              style={{ color: 'var(--danger-text)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              aria-label="Filter services by platform"
              className="px-3 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            >
              <option value="All">All Platforms</option>
              {allCategories.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search catalog..."
                aria-label="Search admin services"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={paged.items}
        rowKey={(s) => docKeyOf(s)}
        page={paged.currentPage}
        totalPages={paged.totalPages}
        totalItems={paged.totalItems}
        onPageChange={setPage}
      />

      {/* Edit Service Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit Service #${editing?.id ?? ''}`}
        subtitle={`${editing?.providerName ?? ''} · Cost: ${formatCurrency(editing?.providerRatePer1000 ?? 0, 2, siteSettings.currency)} / 1K`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-3.5">
          <div>
            <label htmlFor="es-name" className="block text-xs font-semibold text-[var(--text)] mb-1">
              Service Name
            </label>
            <input
              id="es-name"
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="es-cat" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Category
              </label>
              <input
                id="es-cat"
                type="text"
                value={editForm.category}
                onChange={(e) => setEditForm((f) => ({ ...f, category: e.target.value }))}
                required
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="es-type" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Service Type
              </label>
              <select
                id="es-type"
                value={editForm.serviceType}
                onChange={(e) => setEditForm((f) => ({ ...f, serviceType: e.target.value as ServiceType }))}
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="Default">Default</option>
                <option value="Package">Package</option>
                <option value="Custom Comments">Custom Comments</option>
                <option value="Drip-feed">Drip-feed</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="es-desc" className="block text-xs font-semibold text-[var(--text)] mb-1">
              Description
            </label>
            <textarea
              id="es-desc"
              rows={2}
              value={editForm.description}
              onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="es-margin" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Margin %
              </label>
              <input
                id="es-margin"
                type="number"
                min="0"
                value={editForm.marginPercent}
                onChange={(e) => {
                  const m = Math.max(0, Number(e.target.value) || 0);
                  const autoRate = computeResellerPrice(editing?.providerRatePer1000 ?? 0, m);
                  setEditForm((f) => ({ ...f, marginPercent: e.target.value, ratePer1000: String(autoRate) }));
                }}
                className="w-full px-2.5 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="es-rate" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Sell Rate / 1K
              </label>
              <input
                id="es-rate"
                type="number"
                step="0.01"
                min="0"
                value={editForm.ratePer1000}
                onChange={(e) => setEditForm((f) => ({ ...f, ratePer1000: e.target.value }))}
                className="w-full px-2.5 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="es-min" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Min Qty
              </label>
              <input
                id="es-min"
                type="number"
                min="1"
                value={editForm.min}
                onChange={(e) => setEditForm((f) => ({ ...f, min: e.target.value }))}
                className="w-full px-2.5 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="es-max" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Max Qty
              </label>
              <input
                id="es-max"
                type="number"
                min="1"
                value={editForm.max}
                onChange={(e) => setEditForm((f) => ({ ...f, max: e.target.value }))}
                className="w-full px-2.5 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[var(--border)]">
            <div>
              <label htmlFor="es-backup-prov" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Backup Failover Provider (Optional)
              </label>
              <select
                id="es-backup-prov"
                value={editForm.backupProviderId}
                onChange={(e) => setEditForm((f) => ({ ...f, backupProviderId: e.target.value }))}
                className="w-full px-2.5 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="">None (No failover)</option>
                {providers
                  .filter((p) => p.id !== editing?.providerId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="es-backup-svc" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Backup Provider Service ID
              </label>
              <input
                id="es-backup-svc"
                type="text"
                disabled={!editForm.backupProviderId}
                value={editForm.backupProviderServiceId}
                onChange={(e) => setEditForm((f) => ({ ...f, backupProviderServiceId: e.target.value }))}
                placeholder="e.g. 512"
                className="w-full px-2.5 py-2 text-xs font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[var(--text)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.enabled}
                onChange={(e) => setEditForm((f) => ({ ...f, enabled: e.target.checked }))}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Published</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.refill}
                onChange={(e) => setEditForm((f) => ({ ...f, refill: e.target.checked }))}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Refill Supported</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.cancel}
                onChange={(e) => setEditForm((f) => ({ ...f, cancel: e.target.checked }))}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Cancel Supported</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {savingEdit ? 'Saving...' : 'Save Service'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Import Provider Services Modal */}
      <Modal
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          if (searchParams.has('importProvider')) {
            searchParams.delete('importProvider');
            setSearchParams(searchParams, { replace: true });
          }
        }}
        title="Import Upstream Provider Services"
        subtitle="Fetch services from a connected SMM v2 provider, preview reseller margins, and publish selected services."
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {/* Provider picker + Global margin */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label htmlFor="imp-prov" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Provider
              </label>
              <select
                id="imp-prov"
                value={importProviderId}
                onChange={(e) => {
                  setImportProviderId(e.target.value);
                  setRawServices([]);
                  setPickedRawIds([]);
                }}
                className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                {providers.length === 0 ? (
                  <option value="">No providers added yet</option>
                ) : (
                  providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.status})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="imp-margin" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Global Margin %
              </label>
              <input
                id="imp-margin"
                type="number"
                min="0"
                value={globalImportMargin}
                onChange={(e) => setGlobalImportMargin(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="button"
                disabled={!importProviderId || fetchingRaw}
                onClick={handleFetchRaw}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                {fetchingRaw ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>{fetchingRaw ? 'Fetching Catalog...' : 'Fetch Provider Services'}</span>
              </button>
            </div>
          </div>

          {rawServices.length > 0 && (
            <>
              {/* Filter + Per-Category Margin Override */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
                <div className="sm:col-span-4">
                  <select
                    value={rawCategory}
                    onChange={(e) => {
                      setRawCategory(e.target.value);
                      setRawPage(1);
                    }}
                    aria-label="Filter fetched services by category"
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                  >
                    <option value="All">All Categories ({rawServices.length})</option>
                    {rawCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <input
                    type="search"
                    value={rawQuery}
                    onChange={(e) => {
                      setRawQuery(e.target.value);
                      setRawPage(1);
                    }}
                    placeholder="Filter upstream services..."
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                  />
                </div>
                {rawCategory !== 'All' && (
                  <div className="sm:col-span-4 flex items-center gap-1.5">
                    <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">Cat Margin %:</span>
                    <input
                      type="number"
                      min="0"
                      placeholder={globalImportMargin}
                      value={categoryMargins[rawCategory] ?? ''}
                      onChange={(e) =>
                        setCategoryMargins((prev) => ({ ...prev, [rawCategory]: e.target.value }))
                      }
                      className="w-20 px-2 py-1 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleToggleVisibleRaw}
                  className="px-3 py-1.5 font-semibold rounded border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
                >
                  Select / Clear Filtered ({visibleRaw.length})
                </button>
                <div className="flex items-center gap-3 font-mono text-[var(--text-muted)]">
                  <span>{pickedRawIds.length} selected for import</span>
                  {pagedRaw.totalPages > 1 && (
                    <span className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={pagedRaw.currentPage <= 1}
                        onClick={() => setRawPage((p) => Math.max(1, p - 1))}
                        className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] disabled:opacity-40 cursor-pointer"
                      >
                        Prev
                      </button>
                      <span>
                        Page {pagedRaw.currentPage}/{pagedRaw.totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={pagedRaw.currentPage >= pagedRaw.totalPages}
                        onClick={() => setRawPage((p) => Math.min(pagedRaw.totalPages, p + 1))}
                        className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
                {pagedRaw.items.map((raw) => {
                  const picked = pickedRawIds.includes(raw.providerServiceId);
                  const effMargin = getEffectiveImportMargin(raw);
                  const previewSell = computeResellerPrice(raw.providerRatePer1000, effMargin);
                  return (
                    <div
                      key={raw.providerServiceId}
                      className="px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-xs bg-[var(--card)]"
                    >
                      <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={picked}
                          onChange={() => handleTogglePickRaw(raw.providerServiceId)}
                          className="w-4 h-4 mt-0.5 accent-[var(--primary)] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text)] truncate">
                            <span className="font-mono text-[var(--text-muted)] mr-1.5">#{raw.providerServiceId}</span>
                            {raw.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {raw.category} · {raw.serviceType} · Min {raw.min} / Max {raw.max.toLocaleString()}
                          </div>
                        </div>
                      </label>

                      <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                        <div className="text-right">
                          <div className="text-[10px] text-[var(--text-muted)]">Cost</div>
                          <div>{formatCurrency(raw.providerRatePer1000, 2, siteSettings.currency)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--text-muted)]">Margin %</div>
                          <input
                            type="number"
                            min="0"
                            placeholder={String(effMargin)}
                            value={rowMargins[raw.providerServiceId] ?? ''}
                            onChange={(e) =>
                              setRowMargins((prev) => ({
                                ...prev,
                                [raw.providerServiceId]: e.target.value,
                              }))
                            }
                            aria-label={`Margin override for ${raw.providerServiceId}`}
                            className="w-16 px-1.5 py-0.5 text-right rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                          />
                        </div>
                        <div className="text-right min-w-[64px]">
                          <div className="text-[10px] text-[var(--text-muted)]">Sell</div>
                          <div className="font-bold text-[var(--primary)]">
                            {formatCurrency(previewSell, 2, siteSettings.currency)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={pickedRawIds.length === 0 || importing}
                  onClick={handleImportPicked}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                >
                  {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>{importing ? 'Importing...' : `Import ${pickedRawIds.length} Selected`}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Bulk Delete Confirmation Modal */}
      <Modal
        open={confirmBulkDelete}
        onClose={() => setConfirmBulkDelete(false)}
        title={`Delete ${selectedDocIds.length} Selected Services?`}
        subtitle="Removed services will disappear from the public storefront immediately."
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setConfirmBulkDelete(false)}
            className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              await bulkServicesAction(selectedDocIds, 'delete');
              setSelectedDocIds([]);
              setConfirmBulkDelete(false);
            }}
            className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
            style={{ backgroundColor: 'var(--danger)', color: '#ffffff' }}
          >
            Delete Services
          </button>
        </div>
      </Modal>

      {/* Single Service Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete Service #${deleteTarget?.id ?? ''}?`}
        subtitle={deleteTarget?.name}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!deleteTarget) return;
              await deleteService(docKeyOf(deleteTarget));
              setDeleteTarget(null);
            }}
            className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
            style={{ backgroundColor: 'var(--danger)', color: '#ffffff' }}
          >
            Delete Service
          </button>
        </div>
      </Modal>

      {/* Create Custom Manual Service Modal */}
      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Add Custom Manual Service"
        subtitle="Create a direct-fulfillment service not tied to any upstream API provider."
      >
        <form onSubmit={handleCreateManual} className="space-y-3.5">
          <div>
            <label htmlFor="ms-name" className="block text-xs font-semibold text-[var(--text)] mb-1">
              Service Name
            </label>
            <input
              id="ms-name"
              type="text"
              value={manualForm.name}
              onChange={(e) => setManualForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Dedicated Account Growth Consulting [Manual]"
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ms-cat" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Category
              </label>
              <select
                id="ms-cat"
                value={manualForm.category}
                onChange={(e) => setManualForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ms-type" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Service Type
              </label>
              <select
                id="ms-type"
                value={manualForm.serviceType}
                onChange={(e) => setManualForm((f) => ({ ...f, serviceType: e.target.value as ServiceType }))}
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="Default">Default</option>
                <option value="Package">Package</option>
                <option value="Custom Comments">Custom Comments</option>
                <option value="Drip-feed">Drip-feed</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ms-desc" className="block text-xs font-semibold text-[var(--text)] mb-1">
              Description
            </label>
            <textarea
              id="ms-desc"
              rows={2}
              value={manualForm.description}
              onChange={(e) => setManualForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Manual delivery SLA and instructions..."
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="ms-rate" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Sell Rate ({cs}/1K)
              </label>
              <input
                id="ms-rate"
                type="number"
                step="0.01"
                min="0"
                value={manualForm.ratePer1000}
                onChange={(e) => setManualForm((f) => ({ ...f, ratePer1000: e.target.value }))}
                required
                className="w-full px-2.5 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="ms-min" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Min Qty
              </label>
              <input
                id="ms-min"
                type="number"
                min="1"
                value={manualForm.min}
                onChange={(e) => setManualForm((f) => ({ ...f, min: e.target.value }))}
                required
                className="w-full px-2.5 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="ms-max" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Max Qty
              </label>
              <input
                id="ms-max"
                type="number"
                min="1"
                value={manualForm.max}
                onChange={(e) => setManualForm((f) => ({ ...f, max: e.target.value }))}
                required
                className="w-full px-2.5 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="ms-time" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Avg Time
              </label>
              <input
                id="ms-time"
                type="text"
                value={manualForm.avgTime}
                onChange={(e) => setManualForm((f) => ({ ...f, avgTime: e.target.value }))}
                className="w-full px-2.5 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={manualForm.enabled}
                onChange={(e) => setManualForm((f) => ({ ...f, enabled: e.target.checked }))}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Published</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={manualForm.refill}
                onChange={(e) => setManualForm((f) => ({ ...f, refill: e.target.checked }))}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Refill</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={manualForm.cancel}
                onChange={(e) => setManualForm((f) => ({ ...f, cancel: e.target.checked }))}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <span>Cancel</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingManual}
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {creatingManual ? 'Creating...' : 'Create Manual Service'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Categories Manager Modal */}
      <Modal
        open={catOpen}
        onClose={() => {
          setCatOpen(false);
          setEditingCatId(null);
          setCatName('');
        }}
        title="Category Manager"
        subtitle="Add, rename, reorder (drag or arrows), hide, or remove storefront service categories."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <form onSubmit={handleSaveCategory} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-5">
              <label htmlFor="cat-name" className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                {editingCatId ? 'Rename Category' : 'New Category Name'}
              </label>
              <input
                id="cat-name"
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Threads or Spotify"
                required
                className="w-full px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="cat-icon" className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                Icon
              </label>
              <select
                id="cat-icon"
                value={catIcon}
                onChange={(e) => setCatIcon(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                {CATEGORY_ICONS.map((ic) => (
                  <option key={ic} value={ic}>
                    {ic}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cat-margin" className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                Margin %
              </label>
              <input
                id="cat-margin"
                type="number"
                min="0"
                value={catMargin}
                onChange={(e) => setCatMargin(e.target.value)}
                className="w-full px-2 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div className="sm:col-span-2 flex gap-1">
              <button
                type="submit"
                disabled={savingCat}
                className="w-full px-3 py-1.5 text-xs font-semibold rounded cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                {savingCat ? '...' : editingCatId ? 'Update' : 'Add'}
              </button>
            </div>
          </form>

          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border)] rounded-[var(--radius)] border border-[var(--border)]">
            {categories.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)]">
                No custom categories stored in Firestore yet. Add one above to initialize ordering.
              </div>
            ) : (
              categories.map((cat, idx) => (
                <div
                  key={cat.id}
                  draggable
                  onDragStart={() => setCatDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={async () => {
                    if (catDragIndex === null || catDragIndex === idx) return;
                    const reordered = reorderArrayItems(categories, catDragIndex, idx);
                    setCatDragIndex(null);
                    await reorderCategories(reordered.map((c) => c.id));
                  }}
                  className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs bg-[var(--card)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GripVertical className="w-4 h-4 text-[var(--text-muted)] cursor-grab shrink-0" />
                    <PlatformIcon platform={cat.name} className="w-4 h-4 text-[var(--primary)] shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text)] truncate">{cat.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Icon: {cat.icon} · Default Margin {cat.defaultMarginPercent}%
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const next = reorderArrayItems(categories, idx, idx - 1);
                        reorderCategories(next.map((c) => c.id));
                      }}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = reorderArrayItems(categories, idx, idx + 1);
                        reorderCategories(next.map((c) => c.id));
                      }}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        createCategory({
                          id: cat.id,
                          name: cat.name,
                          icon: cat.icon,
                          defaultMarginPercent: cat.defaultMarginPercent,
                          enabled: !cat.enabled,
                          sortOrder: cat.sortOrder,
                        })
                      }
                      className="px-2 py-0.5 rounded font-semibold cursor-pointer"
                      style={
                        cat.enabled
                          ? { backgroundColor: 'var(--success-soft)', color: 'var(--success-text)' }
                          : { backgroundColor: 'var(--card-hover)', color: 'var(--text-muted)' }
                      }
                    >
                      {cat.enabled ? 'Visible' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setCatName(cat.name);
                        setCatIcon(cat.icon);
                        setCatMargin(String(cat.defaultMarginPercent));
                      }}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCategory(cat.id)}
                      className="p-1 cursor-pointer"
                      style={{ color: 'var(--danger-text)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
