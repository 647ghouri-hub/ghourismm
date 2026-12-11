import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Info, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { PlatformIcon } from '../../components/ui/PlatformIcon';
import { useAppState } from '../../context/AppStateContext';
import { PLATFORMS } from '../../data/mockData';
import { PlatformId } from '../../types/smm';
import {
  calculateOrderCharge,
  parseCustomComments,
  resolveEffectiveRate,
  validateOrderInput,
} from '../../utils/smm';

export function NewOrderPage() {
  const { services, categories, userBalance, customRates, siteSettings, formatPrice, placeOrder } = useAppState();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const enabledServices = useMemo(() => {
    return services.filter((s) => {
      if (!s.enabled) return false;
      const cat = categories.find((c) => c.name === s.category);
      return cat ? cat.enabled : true;
    });
  }, [services, categories]);

  const dynamicCategories = useMemo(() => {
    const orderedCats = [...categories]
      .filter((c) => c.enabled)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => c.name);
    const serviceCats = new Set(enabledServices.map((s) => s.category));
    const cats = orderedCats.filter((c) => serviceCats.has(c));
    for (const s of enabledServices) {
      if (!cats.includes(s.category)) cats.push(s.category);
    }
    return cats.length > 0 ? cats : PLATFORMS;
  }, [categories, enabledServices]);

  const requestedId = Number(searchParams.get('serviceId'));
  const preselected = enabledServices.find((s) => s.id === requestedId);

  const [category, setCategory] = useState<PlatformId>(preselected?.category ?? dynamicCategories[0] ?? 'Instagram');
  const categoryServices = useMemo(
    () => enabledServices.filter((s) => s.category === category),
    [enabledServices, category]
  );

  const [serviceId, setServiceId] = useState<number>(
    preselected?.id ?? categoryServices[0]?.id ?? 1001
  );
  const [link, setLink] = useState('');
  const [quantityStr, setQuantityStr] = useState('1000');
  const [comments, setComments] = useState('');
  const [runsStr, setRunsStr] = useState('4');
  const [intervalStr, setIntervalStr] = useState('60');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const idempotencyKeyRef = useRef<string>('');

  const genKey = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `ord-${crypto.randomUUID()}`
      : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  useEffect(() => {
    idempotencyKeyRef.current = genKey();
  }, [serviceId, link, quantityStr, comments, runsStr, intervalStr]);

  useEffect(() => {
    if (preselected) {
      setCategory(preselected.category);
      setServiceId(preselected.id);
    }
  }, [preselected]);

  useEffect(() => {
    if (enabledServices.length === 0) return;
    if (!dynamicCategories.includes(category)) {
      const nextCat = dynamicCategories[0];
      setCategory(nextCat);
      const first = enabledServices.find((s) => s.category === nextCat) ?? enabledServices[0];
      if (first) setServiceId(first.id);
      return;
    }
    const matching = enabledServices.filter((s) => s.category === category);
    if (matching.length > 0 && !matching.some((s) => s.id === serviceId)) {
      setServiceId(matching[0].id);
    }
  }, [enabledServices, dynamicCategories, category, serviceId]);

  const handleCategorySelect = (nextCat: PlatformId) => {
    setCategory(nextCat);
    const first = enabledServices.find((s) => s.category === nextCat);
    if (first) {
      setServiceId(first.id);
      setQuantityStr(first.serviceType === 'Package' ? '1' : String(Math.max(first.min, 1000)));
    }
    setError('');
  };

  const selectedService = useMemo(
    () => enabledServices.find((s) => s.id === serviceId) ?? categoryServices[0],
    [enabledServices, serviceId, categoryServices]
  );

  const serviceType = selectedService?.serviceType || 'Default';
  const parsedCommentLines = useMemo(() => parseCustomComments(comments), [comments]);
  const effectiveQuantityInput =
    serviceType === 'Package'
      ? 1
      : serviceType === 'Custom Comments'
        ? parsedCommentLines.length
        : Number(quantityStr) || 0;

  const runs = serviceType === 'Drip-feed' ? Math.max(1, Number(runsStr) || 1) : 1;
  const interval = serviceType === 'Drip-feed' ? Number(intervalStr) || 0 : undefined;

  const effectiveRate = selectedService
    ? resolveEffectiveRate(selectedService.ratePer1000, selectedService.id, customRates)
    : 0;

  const hasCustomRate = Boolean(selectedService && customRates[String(selectedService.id)] !== undefined);

  const charge = selectedService
    ? calculateOrderCharge(effectiveRate, effectiveQuantityInput, serviceType, runs)
    : 0;

  const validation = validateOrderInput(selectedService, link, effectiveQuantityInput, userBalance, {
    comments,
    runs,
    interval,
    customRates,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService || submitting) return;
    if (siteSettings.maintenanceMode) {
      setError('New order submissions are temporarily paused during maintenance.');
      return;
    }
    if (!validation.valid) {
      setError(validation.error ?? 'Invalid order input.');
      return;
    }
    setError('');
    setSubmitting(true);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = genKey();
    }
    const res = await placeOrder(selectedService.docId || selectedService.id, link, effectiveQuantityInput, {
      comments: serviceType === 'Custom Comments' ? comments : undefined,
      runs: serviceType === 'Drip-feed' ? runs : undefined,
      interval: serviceType === 'Drip-feed' ? interval : undefined,
      idempotencyKey: idempotencyKeyRef.current,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Unable to place order.');
      return;
    }
    idempotencyKeyRef.current = genKey();
    navigate('/dashboard/orders');
  };

  return (
    <div className="space-y-5">
      {siteSettings.maintenanceMode && (
        <div
          role="alert"
          className="p-4 rounded-[var(--radius)] border border-[var(--border)] flex items-center gap-3 text-xs font-medium"
          style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Maintenance mode is currently active. New order submissions are temporarily paused.</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Order Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-5"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <h2 className="text-lg font-display font-bold text-[var(--text)]">Configure New Order</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Select a platform category, choose your package, and verify the server-calculated charge before submitting.
            </p>
          </div>

          {/* Category Buttons */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-2">
              1. Platform Category
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {dynamicCategories.map((p) => {
                const active = p === category;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleCategorySelect(p)}
                    className={`flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-[calc(var(--radius)-2px)] border transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <PlatformIcon platform={p} className="w-4 h-4 shrink-0" />
                    <span className="truncate">{p}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Service Select */}
          <div>
            <label htmlFor="order-service" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              2. Service Package
            </label>
            <select
              id="order-service"
              value={selectedService?.id ?? ''}
              onChange={(e) => {
                const id = Number(e.target.value);
                setServiceId(id);
                const nextSvc = enabledServices.find((s) => s.id === id);
                if (nextSvc) {
                  if (nextSvc.serviceType === 'Package') {
                    setQuantityStr('1');
                  } else if (Number(quantityStr) < nextSvc.min) {
                    setQuantityStr(String(nextSvc.min));
                  }
                }
                setError('');
              }}
              className="w-full px-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            >
              {categoryServices.length === 0 ? (
                <option value="">No enabled services in this category</option>
              ) : (
                categoryServices.map((s) => {
                  const userRate = resolveEffectiveRate(s.ratePer1000, s.id, customRates);
                  return (
                    <option key={s.id} value={s.id}>
                      #{s.id} · {s.name} ({s.serviceType || 'Default'}) — {formatPrice(userRate, 2)} / {s.serviceType === 'Package' ? 'pkg' : '1K'}
                    </option>
                  );
                })
              )}
            </select>
          </div>

          {/* Target Link */}
          <div>
            <label htmlFor="order-link" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              3. Target URL or Username
            </label>
            <input
              id="order-link"
              type="text"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setError('');
              }}
              placeholder="https://instagram.com/yourhandle"
              required
              className="w-full px-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Account or post must be set to public while the campaign delivers.
            </p>
          </div>

          {/* Dynamic Service-Type Inputs */}
          {serviceType === 'Custom Comments' ? (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="order-comments" className="text-xs font-semibold text-[var(--text)]">
                  4. Custom Comments (1 comment per line)
                </label>
                <span className="text-xs font-mono text-[var(--primary)] tabular-nums">
                  {parsedCommentLines.length} lines · Min {selectedService?.min.toLocaleString()}
                </span>
              </div>
              <textarea
                id="order-comments"
                rows={5}
                value={comments}
                onChange={(e) => {
                  setComments(e.target.value);
                  setError('');
                }}
                placeholder={'Great post!\nLove the editing here.\nFollowing for more updates!'}
                required
                className="w-full px-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          ) : serviceType === 'Package' ? (
            <div className="p-3.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-muted)]">
              <strong className="text-[var(--text)]">Fixed Package Service:</strong> Billed once per submission at{' '}
              <span className="font-mono font-semibold text-[var(--primary)]">
                {formatPrice(effectiveRate, 2)}
              </span>{' '}
              (Quantity locked to 1 package).
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="order-qty" className="text-xs font-semibold text-[var(--text)]">
                  4. Quantity {serviceType === 'Drip-feed' ? '(per run)' : ''}
                </label>
                {selectedService && (
                  <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                    Min: {selectedService.min.toLocaleString()} · Max: {selectedService.max.toLocaleString()}
                  </span>
                )}
              </div>
              <input
                id="order-qty"
                type="number"
                min={selectedService?.min ?? 1}
                max={selectedService?.max ?? 1000000}
                value={quantityStr}
                onChange={(e) => {
                  setQuantityStr(e.target.value);
                  setError('');
                }}
                required
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          )}

          {serviceType === 'Drip-feed' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
              <div>
                <label htmlFor="order-runs" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                  Drip-Feed Runs (2–200)
                </label>
                <input
                  id="order-runs"
                  type="number"
                  min={2}
                  max={200}
                  value={runsStr}
                  onChange={(e) => setRunsStr(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
              </div>
              <div>
                <label htmlFor="order-interval" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                  Interval (minutes, 5–10080)
                </label>
                <input
                  id="order-interval"
                  type="number"
                  min={5}
                  max={10080}
                  value={intervalStr}
                  onChange={(e) => setIntervalStr(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
              </div>
              <div className="sm:col-span-2 text-xs text-[var(--text-muted)]">
                Total delivered quantity:{' '}
                <strong className="font-mono text-[var(--text)]">
                  {(effectiveQuantityInput * runs).toLocaleString()}
                </strong>{' '}
                across {runs} runs every {interval} minutes.
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius)] text-xs font-medium"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              {error}
            </div>
          )}

          {/* Live Charge Summary Bar */}
          <div className="p-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs text-[var(--text-muted)] block">Total Order Charge</span>
              <span className="text-2xl font-display font-bold text-[var(--text)] tabular-nums">
                {formatPrice(charge, 2)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-xs text-[var(--text-muted)] block">Wallet Balance</span>
              <span className="text-sm font-mono font-semibold text-[var(--text)] tabular-nums">
                {formatPrice(userBalance, 2)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Link
              to="/dashboard/add-funds"
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Need more balance? Add Funds →
            </Link>
            <button
              type="submit"
              disabled={submitting || siteSettings.maintenanceMode}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-[var(--radius)] transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-50"
              style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Submitting...' : 'Submit Order'}</span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </form>

        {/* Right Service Details Panel */}
        <div className="lg:col-span-5 space-y-4">
          {selectedService && (
            <div
              className="p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
                    <PlatformIcon platform={selectedService.category} className="w-3.5 h-3.5" />
                    <span>{selectedService.category} · #{selectedService.id} · {serviceType}</span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text)] mt-1 leading-snug">
                    {selectedService.name}
                  </h3>
                </div>
              </div>

              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                {selectedService.description}
              </p>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)]">
                  <span className="text-xs text-[var(--text-muted)] block">
                    {hasCustomRate ? 'Your Custom Rate' : 'Rate per 1,000'}
                  </span>
                  <span className="text-lg font-mono font-bold text-[var(--primary)] tabular-nums">
                    {formatPrice(effectiveRate, 2)}
                  </span>
                </div>
                <div className="p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)]">
                  <span className="text-xs text-[var(--text-muted)] block">Avg Completion</span>
                  <span className="text-sm font-semibold text-[var(--text)] inline-flex items-center gap-1.5 mt-1">
                    <Clock className="w-3.5 h-3.5 text-[var(--primary)]" />
                    {selectedService.avgTime}
                  </span>
                </div>
                <div className="p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)]">
                  <span className="text-xs text-[var(--text-muted)] block">Minimum Order</span>
                  <span className="text-sm font-mono font-semibold text-[var(--text)] tabular-nums">
                    {selectedService.min.toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)]">
                  <span className="text-xs text-[var(--text-muted)] block">Maximum Order</span>
                  <span className="text-sm font-mono font-semibold text-[var(--text)] tabular-nums">
                    {selectedService.max.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border)] space-y-2 text-xs text-[var(--text-muted)]">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                  <span>
                    {selectedService.refill
                      ? '30–60 day automatic refill button enabled'
                      : 'No refill coverage on this package'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--success-text)' }} />
                  <span>Automatic refund if target becomes unreachable</span>
                </div>
                <div className="flex items-center gap-2">
                  {validation.valid ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--success-text)' }} />
                  ) : (
                    <Info className="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" />
                  )}
                  <span>
                    {validation.valid
                      ? `Ready to submit (${formatPrice(charge, 2)})`
                      : validation.error || 'Enter target link and valid quantity to submit'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
