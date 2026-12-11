import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  CreditCard,
  Globe,
  Layers,
  RefreshCw,
  Server,
  Shield,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PlatformIcon } from '../../components/ui/PlatformIcon';
import { useAppState } from '../../context/AppStateContext';
import { PLATFORMS } from '../../data/mockData';
import { calculateOrderCharge } from '../../utils/smm';

const FEATURE_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Activity,
  RefreshCw,
  Code2,
  Clock,
  CreditCard,
  Shield,
  Zap,
  TrendingUp,
  Layers,
  CheckCircle2,
  Globe,
  Sparkles,
  Award,
  Server,
};

function AnimatedCounter({
  target,
  suffix = '',
  prefix = '',
  decimals = 0,
}: {
  target: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
}) {
  const [value, setValue] = useState(target);

  useEffect(() => {
    let rafId = 0;
    const duration = 900;
    const start = performance.now();
    const initial = Math.floor(target * 0.45);
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(initial + (target - initial) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setValue(target);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  const formatted =
    decimals > 0
      ? value.toFixed(decimals)
      : Math.round(value).toLocaleString();

  return (
    <span className="tabular-nums font-display">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function LandingPage() {
  const { services, categories, cmsConfig, formatPrice } = useAppState();

  const supportedPlatforms = useMemo(() => {
    const enabledCats = [...categories]
      .filter((c) => c.enabled)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => c.name);
    return enabledCats.length > 0 ? enabledCats : PLATFORMS;
  }, [categories]);

  const [previewPlatform, setPreviewPlatform] = useState<string>(supportedPlatforms[0] || 'Instagram');
  const [previewQty, setPreviewQty] = useState<number>(5000);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    if (supportedPlatforms.length > 0 && !supportedPlatforms.includes(previewPlatform)) {
      setPreviewPlatform(supportedPlatforms[0]);
    }
  }, [supportedPlatforms, previewPlatform]);

  const visibleServices = useMemo(() => {
    return services.filter((s) => {
      if (!s.enabled) return false;
      const cat = categories.find((c) => c.name === s.category);
      return cat ? cat.enabled : true;
    });
  }, [services, categories]);

  const previewService = useMemo(() => {
    return (
      visibleServices.find((s) => s.category === previewPlatform) ??
      visibleServices[0]
    );
  }, [visibleServices, previewPlatform]);

  const popularServices = useMemo(() => visibleServices.slice(0, 4), [visibleServices]);
  const ratePreview = useMemo(() => visibleServices.slice(0, 6), [visibleServices]);

  const estimatedCharge = previewService
    ? calculateOrderCharge(previewService.ratePer1000, previewQty)
    : 0;

  return (
    <div>
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden border-b border-[var(--border)]">
        {/* Animated gradient / mesh background */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div
            className="hero-mesh-orb absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full blur-[110px]"
            style={{ background: 'var(--mesh-a)' }}
          />
          <div
            className="hero-mesh-orb absolute -bottom-36 -right-24 w-[560px] h-[560px] rounded-full blur-[120px]"
            style={{ background: 'var(--mesh-b)', animationDelay: '-5s' }}
          />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Copy */}
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs sm:text-sm font-semibold text-[var(--primary)] tracking-wide mb-4">
                {cmsConfig.heroEyebrow}
              </p>
              <h1
                className="font-display font-extrabold tracking-tight text-balance leading-[1.08] text-[var(--text)]"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.75rem)' }}
              >
                {cmsConfig.heroHeadline}
                {cmsConfig.heroHighlight ? (
                  <span className="text-[var(--primary)]"> {cmsConfig.heroHighlight}</span>
                ) : null}
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[var(--text-muted)] leading-relaxed max-w-2xl">
                {cmsConfig.heroSubtext}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/dashboard/new-order"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-[var(--radius)] transition-transform active:scale-[0.98]"
                  style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)', boxShadow: 'var(--shadow)' }}
                >
                  <span>{cmsConfig.heroPrimaryCta || 'Start Campaign'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/services"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[var(--card-hover)] transition-colors"
                >
                  <span>{cmsConfig.heroSecondaryCta || 'Explore Service Rates'}</span>
                </Link>
              </div>

              <div className="mt-8 pt-6 border-t border-[var(--border)] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[var(--text-muted)]">
                {cmsConfig.heroTrustBadges.map((badge) => (
                  <span key={badge} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--success-text)' }} />
                    {badge}
                  </span>
                ))}
              </div>
            </div>

            {/* Right Interactive Live Rate Estimator Card */}
            <div className="lg:col-span-5 flex">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="w-full flex flex-col justify-between p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] theme-transition"
                style={{ boxShadow: 'var(--shadow-lg)' }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--border)]">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text)]">
                        Live Order Estimator
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Test wholesale pricing across platforms
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[var(--primary)] tabular-nums">
                      #{previewService?.id ?? 1001}
                    </span>
                  </div>

                  {/* Platform segmented tabs */}
                  <div className="mt-4">
                    <span className="block text-xs font-medium text-[var(--text-muted)] mb-2">
                      Select Platform
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {supportedPlatforms.slice(0, 6).map((p) => {
                        const active = p === previewPlatform;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setPreviewPlatform(p)}
                            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-[calc(var(--radius)-4px)] border transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
                            }`}
                          >
                            <PlatformIcon platform={p} className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{p}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {previewService && (
                    <div className="mt-4 space-y-3">
                      <div>
                        <p className="text-xs font-medium text-[var(--text-muted)]">Featured Service</p>
                        <p className="text-sm font-semibold text-[var(--text)] mt-0.5 leading-snug">
                          {previewService.name}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 py-3 border-y border-[var(--border)] text-xs">
                        <div>
                          <span className="text-[var(--text-muted)] block">Rate / 1K</span>
                          <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
                            {formatPrice(previewService.ratePer1000, 2)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)] block">Avg Time</span>
                          <span className="font-medium text-[var(--text)]">{previewService.avgTime}</span>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)] block">Bounds</span>
                          <span className="font-mono text-[var(--text)] tabular-nums">
                            {previewService.min.toLocaleString()}–
                            {previewService.max >= 1000
                              ? `${Math.round(previewService.max / 1000)}K`
                              : previewService.max.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div>
                        {(() => {
                          const sliderMin = Math.max(1, previewService.min);
                          const sliderMax = Math.max(sliderMin, Math.min(50000, previewService.max));
                          const clampedVal = Math.min(Math.max(previewQty, sliderMin), sliderMax);
                          return (
                            <>
                              <div className="flex items-center justify-between text-xs mb-1.5">
                                <label htmlFor="hero-qty" className="font-medium text-[var(--text-muted)]">
                                  Quantity
                                </label>
                                <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
                                  {clampedVal.toLocaleString()}
                                </span>
                              </div>
                              <input
                                id="hero-qty"
                                type="range"
                                min={sliderMin}
                                max={sliderMax}
                                step={sliderMax <= 100 ? 1 : 100}
                                value={clampedVal}
                                onChange={(e) => setPreviewQty(Number(e.target.value))}
                                className="w-full accent-[var(--primary)] cursor-pointer"
                              />
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-[var(--border)] flex items-center justify-between gap-4">
                  <div>
                    <span className="text-xs text-[var(--text-muted)] block">Estimated Charge</span>
                    <span className="text-2xl font-display font-bold text-[var(--text)] tabular-nums">
                      {formatPrice(estimatedCharge, 2)}
                    </span>
                  </div>
                  <Link
                    to={`/dashboard/new-order?serviceId=${previewService?.id ?? 1001}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-[var(--radius)] transition-opacity hover:opacity-95 whitespace-nowrap"
                    style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                  >
                    <span>Order Now</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. ANIMATED STATS COUNTERS */}
      <section className="border-b border-[var(--border)] bg-[var(--surface)] theme-transition">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            {cmsConfig.stats.map((st) => (
              <div key={st.id}>
                <div className="text-3xl sm:text-4xl font-bold text-[var(--text)]">
                  <AnimatedCounter target={st.value} prefix={st.prefix || ''} suffix={st.suffix} />
                </div>
                <p className="mt-1 text-sm text-[var(--text-muted)]">{st.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. PLATFORM ICONS STRIP */}
      <section className="border-b border-[var(--border)] bg-[var(--bg)] theme-transition">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <p className="text-sm font-semibold text-[var(--text-muted)] whitespace-nowrap">
              Supported Networks
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 flex-1 max-w-4xl">
              {supportedPlatforms.map((platform) => (
                <Link
                  key={platform}
                  to={`/services?category=${encodeURIComponent(platform)}`}
                  className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] hover:border-[var(--primary)] text-sm font-medium text-[var(--text)] transition-colors"
                >
                  <PlatformIcon platform={platform} className="w-4 h-4 text-[var(--primary)] shrink-0" />
                  <span className="truncate">{platform}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. FEATURES GRID */}
      <section id="features" className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)] text-balance">
              {cmsConfig.featuresEyebrow}
            </h2>
            <p className="mt-3 text-base text-[var(--text-muted)]">
              {cmsConfig.featuresHeadline}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {cmsConfig.features.map((feat) => {
              const Icon = FEATURE_ICON_MAP[feat.icon] || Activity;
              return (
                <motion.div
                  key={feat.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.16 }}
                  className="p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] theme-transition"
                  style={{ boxShadow: 'var(--shadow)' }}
                >
                  <div className="w-10 h-10 rounded-[calc(var(--radius)-2px)] bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text)]">{feat.title}</h3>
                  <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">{feat.description}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. 3-STEP HOW IT WORKS */}
      <section className="py-16 border-y border-[var(--border)] bg-[var(--surface)] theme-transition">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)] mb-2">
              {cmsConfig.howItWorksEyebrow}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
              {cmsConfig.howItWorksHeadline}
            </h2>
            {cmsConfig.howItWorksSubtext && (
              <p className="mt-2 text-sm text-[var(--text-muted)]">{cmsConfig.howItWorksSubtext}</p>
            )}
          </div>
          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
            {cmsConfig.steps.map((item) => (
              <div
                key={item.id}
                className="p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)]"
              >
                <div className="text-xs font-mono font-semibold text-[var(--primary)] mb-1">{item.step}</div>
                <h3 className="text-lg font-semibold text-[var(--text)]">{item.title}</h3>
                <p className="mt-2.5 text-sm text-[var(--text-muted)] leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. POPULAR SERVICES CARDS */}
      <section className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
                Popular Campaign Services
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[var(--text-muted)]">
                High-reliability packages ordered most frequently by agency teams.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)] hover:underline whitespace-nowrap"
            >
              <span>View all {visibleServices.length} services</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {popularServices.map((svc) => (
              <div
                key={svc.id}
                className="flex flex-col justify-between p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] theme-transition"
                style={{ boxShadow: 'var(--shadow)' }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] mb-2.5">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text)]">
                      <PlatformIcon platform={svc.category} className="w-3.5 h-3.5 text-[var(--primary)]" />
                      {svc.category}
                    </span>
                    <span className="font-mono tabular-nums">#{svc.id}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--text)] leading-snug">
                    {svc.name}
                  </h3>
                  <p className="mt-2 text-xs text-[var(--text-muted)] leading-relaxed line-clamp-2">
                    {svc.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-[var(--border)]">
                  <div className="flex items-baseline justify-between mb-3">
                    <span className="text-xs text-[var(--text-muted)]">Rate per 1,000</span>
                    <span className="text-lg font-display font-bold text-[var(--text)] tabular-nums">
                      {formatPrice(svc.ratePer1000, 2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-4 tabular-nums">
                    <span>Min {svc.min.toLocaleString()}</span>
                    <span>Avg {svc.avgTime}</span>
                  </div>
                  <Link
                    to={`/dashboard/new-order?serviceId=${svc.id}`}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--primary)] hover:text-[var(--primary-fg)] hover:border-[var(--primary)] text-[var(--text)] transition-colors"
                  >
                    <span>Order Service</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. PRICING / RATES PREVIEW TABLE */}
      <section id="rates" className="py-16 border-y border-[var(--border)] bg-[var(--surface)] theme-transition">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
                Transparent Wholesale Rate Card
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[var(--text-muted)]">
                No hidden platform markups. Pay strictly per 1,000 units delivered.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] whitespace-nowrap"
            >
              <Layers className="w-4 h-4 text-[var(--primary)]" />
              <span>Full Rate Directory</span>
            </Link>
          </div>

          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden" style={{ boxShadow: 'var(--shadow)' }}>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-[var(--surface)] border-b border-[var(--border)]">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">ID</th>
                    <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">Platform</th>
                    <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">Service</th>
                    <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)] text-right">Rate / 1,000</th>
                    <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)] text-right">Min / Max</th>
                    <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)] text-right">Avg Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {ratePreview.map((svc) => (
                    <tr key={svc.id} className="hover:bg-[var(--card-hover)] transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        {svc.id}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text)]">
                          <PlatformIcon platform={svc.category} className="w-3.5 h-3.5 text-[var(--primary)]" />
                          {svc.category}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--text)] min-w-[240px]">
                        {svc.name}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[var(--primary)] tabular-nums whitespace-nowrap">
                        {formatPrice(svc.ratePer1000, 2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                        {svc.min.toLocaleString()} / {svc.max.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-[var(--text-muted)] whitespace-nowrap">
                        {svc.avgTime}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 8. TESTIMONIALS */}
      <section className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
              {cmsConfig.testimonialsHeadline}
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            {cmsConfig.testimonials.map((item) => (
              <figure
                key={item.id}
                className="flex flex-col justify-between p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)]"
                style={{ boxShadow: 'var(--shadow)' }}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--primary)] mb-3">
                    <TrendingUp className="w-4 h-4" />
                    <span>{item.metric}</span>
                  </div>
                  <blockquote className="text-sm text-[var(--text)] leading-relaxed">
                    “{item.quote}”
                  </blockquote>
                </div>
                <figcaption className="mt-5 pt-4 border-t border-[var(--border)] flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                    style={{ background: 'var(--accent-soft)', color: 'var(--primary)' }}
                  >
                    {item.name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text)] truncate">{item.name}</div>
                    <div className="text-xs text-[var(--text-muted)] truncate">
                      {item.role} · {item.company}
                    </div>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* 9. FAQ ACCORDION */}
      <section id="faq" className="py-16 border-t border-[var(--border)] bg-[var(--surface)] theme-transition">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)] text-center">
            {cmsConfig.faqsHeadline}
          </h2>
          <p className="mt-2 text-sm sm:text-base text-[var(--text-muted)] text-center">
            Answers on fulfillment speed, partial refunds, manual funding, and reseller API integration.
          </p>

          <div className="mt-8 space-y-3">
            {cmsConfig.faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={faq.id}
                  className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left text-sm sm:text-base font-semibold text-[var(--text)] hover:bg-[var(--card-hover)] transition-colors cursor-pointer"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden"
                      >
                        <div className="px-5 pb-4 text-sm text-[var(--text-muted)] leading-relaxed border-t border-[var(--border)] pt-3">
                          {faq.answer}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
