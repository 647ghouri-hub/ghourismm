import React, { useEffect, useState } from 'react';
import { Check, Clock, Palette, Sparkles, Type } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { useTheme } from '../../context/ThemeContext';
import type { CustomColorOverrides, ManualPaymentInstructions, PaymentMethodsConfig } from '../../types/smm';
import { DEFAULT_CURRENCY_RATES, SUPPORTED_CURRENCIES } from '../../utils/currency';
import { isValidHexColor } from '../../utils/rbac';

const DISPLAY_FONTS = ['Plus Jakarta Sans', 'Inter', 'Outfit', 'Space Grotesk', 'Sora', 'Poppins'];
const BODY_FONTS = ['DM Sans', 'Inter', 'Plus Jakarta Sans', 'Roboto', 'System UI'];

export function AdminSettingsPage() {
  const { themes, adminDefaultTheme, setAdminDefaultTheme } = useTheme();
  const { siteSettings, adminRole, saveSiteSettings, showToast } = useAppState();

  const [siteName, setSiteName] = useState(siteSettings.siteName);
  const [logoUrl, setLogoUrl] = useState(siteSettings.logoUrl);
  const [faviconUrl, setFaviconUrl] = useState(siteSettings.faviconUrl);
  const [seoTitle, setSeoTitle] = useState(siteSettings.seoTitle);
  const [seoDescription, setSeoDescription] = useState(siteSettings.seoDescription);
  const [currency, setCurrency] = useState(siteSettings.currency);
  const [currencySymbol, setCurrencySymbol] = useState(siteSettings.currencySymbol || '$');
  const [currencyRates, setCurrencyRates] = useState<Record<string, number>>(
    siteSettings.currencyRates || DEFAULT_CURRENCY_RATES
  );
  const [displayFont, setDisplayFont] = useState(siteSettings.displayFont);
  const [bodyFont, setBodyFont] = useState(siteSettings.bodyFont);
  const [customColors, setCustomColors] = useState<CustomColorOverrides>(siteSettings.customColors);
  const [announcement, setAnnouncement] = useState(siteSettings.announcement);
  const [globalMarginPercent, setGlobalMarginPercent] = useState(String(siteSettings.globalMarginPercent));
  const [supportEmail, setSupportEmail] = useState(siteSettings.supportEmail);
  const [whatsappNumber, setWhatsappNumber] = useState(siteSettings.whatsappNumber || '+92 341 7444212');
  const [minDeposit, setMinDeposit] = useState(String(siteSettings.minDeposit));
  const [maintenanceMode, setMaintenanceMode] = useState(siteSettings.maintenanceMode);
  const [maintenanceMessage, setMaintenanceMessage] = useState(siteSettings.maintenanceMessage);
  const [adminSessionDuration, setAdminSessionDuration] = useState<'12h' | '7d'>(
    siteSettings.adminSessionDuration || '12h'
  );
  const [autoDisableOnLowBalance, setAutoDisableOnLowBalance] = useState(siteSettings.autoDisableOnLowBalance);
  const [autoDisableLossRisk, setAutoDisableLossRisk] = useState(siteSettings.autoDisableLossRisk);
  const [autoAdjustPriceOnRateIncrease, setAutoAdjustPriceOnRateIncrease] = useState(
    siteSettings.autoAdjustPriceOnRateIncrease
  );
  const [providerBalanceCacheSeconds, setProviderBalanceCacheSeconds] = useState(
    String(siteSettings.providerBalanceCacheSeconds ?? 45)
  );
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodsConfig>(siteSettings.paymentMethods);
  const [manualInstructions, setManualInstructions] = useState<ManualPaymentInstructions>(
    siteSettings.manualPaymentInstructions
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSiteName(siteSettings.siteName);
    setLogoUrl(siteSettings.logoUrl);
    setFaviconUrl(siteSettings.faviconUrl);
    setSeoTitle(siteSettings.seoTitle);
    setSeoDescription(siteSettings.seoDescription);
    setCurrency(siteSettings.currency);
    setCurrencySymbol(siteSettings.currencySymbol || '$');
    setCurrencyRates(siteSettings.currencyRates || DEFAULT_CURRENCY_RATES);
    setDisplayFont(siteSettings.displayFont);
    setBodyFont(siteSettings.bodyFont);
    setCustomColors(siteSettings.customColors);
    setAnnouncement(siteSettings.announcement);
    setGlobalMarginPercent(String(siteSettings.globalMarginPercent));
    setSupportEmail(siteSettings.supportEmail);
    setWhatsappNumber(siteSettings.whatsappNumber || '+92 341 7444212');
    setMinDeposit(String(siteSettings.minDeposit));
    setMaintenanceMode(siteSettings.maintenanceMode);
    setMaintenanceMessage(siteSettings.maintenanceMessage);
    setAdminSessionDuration(siteSettings.adminSessionDuration || '12h');
    setAutoDisableOnLowBalance(siteSettings.autoDisableOnLowBalance);
    setAutoDisableLossRisk(siteSettings.autoDisableLossRisk);
    setAutoAdjustPriceOnRateIncrease(siteSettings.autoAdjustPriceOnRateIncrease);
    setProviderBalanceCacheSeconds(String(siteSettings.providerBalanceCacheSeconds ?? 45));
    setPaymentMethods(siteSettings.paymentMethods);
    setManualInstructions(siteSettings.manualPaymentInstructions);
  }, [siteSettings]);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customColors.enabled) {
      const hexFields: Array<[string, string]> = [
        ['Primary', customColors.primary],
        ['Secondary', customColors.secondary],
        ['Background', customColors.background],
        ['Surface', customColors.surface],
        ['Text', customColors.text],
      ];
      for (const [label, hex] of hexFields) {
        if (!isValidHexColor(hex)) {
          showToast('error', `Invalid ${label} hex color`, 'Use #RGB or #RRGGBB format (e.g. #2563eb).');
          return;
        }
      }
    }

    setSaving(true);
    await saveSiteSettings({
      siteName: siteName.trim() || 'GhouriSmm',
      logoUrl: logoUrl.trim(),
      faviconUrl: faviconUrl.trim(),
      seoTitle: seoTitle.trim() || `${siteName.trim() || 'GhouriSmm'} — SMM Panel`,
      seoDescription: seoDescription.trim(),
      currency: currency.trim() || 'USD',
      currencySymbol: currencySymbol.trim() || '$',
      currencyRates,
      displayFont,
      bodyFont,
      customColors,
      announcement: announcement.trim(),
      globalMarginPercent: Math.max(0, Number(globalMarginPercent) || 0),
      supportEmail: supportEmail.trim(),
      whatsappNumber: whatsappNumber.trim() || '+92 341 7444212',
      minDeposit: Math.max(0, Number(minDeposit) || 0),
      maintenanceMode,
      maintenanceMessage: maintenanceMessage.trim(),
      ...(adminRole === 'owner' ? { adminSessionDuration } : {}),
      autoDisableOnLowBalance,
      autoDisableLossRisk,
      autoAdjustPriceOnRateIncrease,
      providerBalanceCacheSeconds: Math.min(60, Math.max(30, Number(providerBalanceCacheSeconds) || 45)),
      paymentMethods,
      manualPaymentInstructions: manualInstructions,
    });
    setSaving(false);
  };

  const handlePickDefaultTheme = async (id: string) => {
    setAdminDefaultTheme(id);
    const chosen = themes.find((t) => t.id === id);
    const ok = await saveSiteSettings({ defaultTheme: id });
    if (ok) {
      showToast(
        'success',
        'Default site theme updated',
        `New visitors will default to "${chosen?.name ?? id}" via Firestore settings/site.`
      );
    }
  };

  const toggleMethod = (key: keyof PaymentMethodsConfig) => {
    setPaymentMethods((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Theme, Typography & Custom Colors */}
      <div className="lg:col-span-5 space-y-6">
        {/* Default Site Theme Picker */}
        <div
          className="p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--primary)] mb-1">
              <Palette className="w-4 h-4" />
              <span>Site-Wide Theme Governance</span>
            </div>
            <h2 className="text-base font-semibold text-[var(--text)]">Default Site Theme Picker</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
              Default theme applied for first-time visitors across the public website and dashboards. Persists to{' '}
              <code className="font-mono">settings/site</code>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {themes.map((t) => {
              const isDefault = t.id === (siteSettings.defaultTheme || adminDefaultTheme);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handlePickDefaultTheme(t.id)}
                  className={`p-4 rounded-[var(--radius)] border text-left transition-all cursor-pointer ${
                    isDefault
                      ? 'border-[var(--primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1.5">
                      {t.preview.map((hex, i) => (
                        <span
                          key={i}
                          className="w-4 h-4 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    {isDefault && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded"
                        style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                      >
                        <Check className="w-3 h-3" />
                        Site Default
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-[var(--text)]">{t.name}</div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">{t.tagline}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fonts & Custom Color Overrides */}
        <div
          className="p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--primary)]">
            <Type className="w-4 h-4" />
            <span>Typography & Brand Color Overrides</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="adm-disp-font" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Display Font
              </label>
              <select
                id="adm-disp-font"
                value={displayFont}
                onChange={(e) => setDisplayFont(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                {DISPLAY_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adm-body-font" className="block text-xs font-semibold text-[var(--text)] mb-1">
                Body Font
              </label>
              <select
                id="adm-body-font"
                value={bodyFont}
                onChange={(e) => setBodyFont(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                {BODY_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border)] text-xs cursor-pointer">
            <div>
              <div className="font-semibold text-[var(--text)]">Enable Custom Brand Hex Overrides</div>
              <div className="text-[var(--text-muted)]">Override active theme tokens site-wide</div>
            </div>
            <input
              type="checkbox"
              checked={customColors.enabled}
              onChange={(e) => setCustomColors((c) => ({ ...c, enabled: e.target.checked }))}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>

          {customColors.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {(
                [
                  ['primary', 'Primary Color'],
                  ['secondary', 'Secondary Color'],
                  ['background', 'Background'],
                  ['surface', 'Surface / Card'],
                  ['text', 'Body Text'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)]">{label}</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={isValidHexColor(customColors[key]) ? customColors[key] : '#2563eb'}
                      onChange={(e) => setCustomColors((c) => ({ ...c, [key]: e.target.value }))}
                      aria-label={`${label} color picker`}
                      className="w-8 h-8 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={customColors[key]}
                      onChange={(e) => setCustomColors((c) => ({ ...c, [key]: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Owner-only Admin Session Duration */}
          {adminRole === 'owner' && (
            <div className="pt-3 border-t border-[var(--border)] space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
                <Clock className="w-3.5 h-3.5" />
                <span>Admin Session Expiry (Owner Only)</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['12h', '12 Hours (Strict)'],
                    ['7d', '7 Days (Extended)'],
                  ] as const
                ).map(([dur, label]) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => setAdminSessionDuration(dur)}
                    className={`px-3 py-2 text-xs font-semibold rounded-[var(--radius)] border cursor-pointer ${
                      adminSessionDuration === dur
                        ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Column: General Branding, SEO, Currency, Manual Payment Details, Safety */}
      <form
        onSubmit={handleSaveGeneral}
        className="lg:col-span-7 p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>No-Code Storefront & Payment Controls</span>
          </div>
          <h2 className="text-base font-semibold text-[var(--text)]">Branding, SEO & Payment Configuration</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="adm-site-name" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Site Name
            </label>
            <input
              id="adm-site-name"
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
          <div>
            <label htmlFor="adm-currency" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Currency Code
            </label>
            <select
              id="adm-currency"
              value={currency}
              onChange={(e) => {
                const c = e.target.value;
                setCurrency(c);
                if (c === 'USD') setCurrencySymbol('$');
                else if (c === 'EUR') setCurrencySymbol('€');
                else if (c === 'GBP') setCurrencySymbol('£');
                else if (c === 'PKR') setCurrencySymbol('Rs ');
                else if (c === 'INR') setCurrencySymbol('₹');
                else if (c === 'AED') setCurrencySymbol('AED ');
              }}
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="PKR">PKR (Rs)</option>
              <option value="INR">INR (₹)</option>
              <option value="AED">AED</option>
            </select>
          </div>
          <div>
            <label htmlFor="adm-currency-sym" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Currency Symbol
            </label>
            <input
              id="adm-currency-sym"
              type="text"
              value={currencySymbol}
              onChange={(e) => setCurrencySymbol(e.target.value)}
              placeholder="$"
              className="w-full px-3 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="adm-logo-url" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Custom Logo URL
            </label>
            <input
              id="adm-logo-url"
              type="url"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://cdn.example.com/logo.png"
              className="w-full px-3 py-2 text-xs font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
          <div>
            <label htmlFor="adm-fav-url" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Favicon URL
            </label>
            <input
              id="adm-fav-url"
              type="url"
              value={faviconUrl}
              onChange={(e) => setFaviconUrl(e.target.value)}
              placeholder="https://cdn.example.com/favicon.ico"
              className="w-full px-3 py-2 text-xs font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label htmlFor="adm-seo-title" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Browser SEO Title
            </label>
            <input
              id="adm-seo-title"
              type="text"
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
          <div>
            <label htmlFor="adm-seo-desc" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Meta SEO Description
            </label>
            <textarea
              id="adm-seo-desc"
              rows={2}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="adm-announcement" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
            Global Announcement Fallback Banner
          </label>
          <input
            id="adm-announcement"
            type="text"
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            placeholder="e.g. Scheduled API upgrade Sunday 02:00 UTC"
            className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="adm-support-email" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Support Email
            </label>
            <input
              id="adm-support-email"
              type="email"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
          <div>
            <label htmlFor="adm-whatsapp" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              WhatsApp Support Number
            </label>
            <input
              id="adm-whatsapp"
              type="text"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="+92 341 7444212"
              className="w-full px-3 py-2 text-xs font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
          <div>
            <label htmlFor="adm-min-dep" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Min Deposit (USD)
            </label>
            <input
              id="adm-min-dep"
              type="number"
              step="0.50"
              min="0"
              value={minDeposit}
              onChange={(e) => setMinDeposit(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
          <div>
            <label htmlFor="adm-margin" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Default Margin %
            </label>
            <input
              id="adm-margin"
              type="number"
              min="0"
              value={globalMarginPercent}
              onChange={(e) => setGlobalMarginPercent(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
        </div>

        {/* Multi-Currency Exchange Rates */}
        <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
          <div>
            <div className="text-xs font-semibold text-[var(--text)]">
              Multi-Currency Exchange Rates (per 1 USD)
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Controls live rate conversion when visitors switch display currency in the header.
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {SUPPORTED_CURRENCIES.filter((c) => c.code !== 'USD').map((c) => (
              <div key={c.code} className="space-y-1">
                <label htmlFor={`rate-${c.code}`} className="block text-[11px] font-semibold text-[var(--text-muted)]">
                  {c.code} ({c.symbol.trim()})
                </label>
                <input
                  id={`rate-${c.code}`}
                  type="number"
                  step="0.01"
                  min="0.0001"
                  value={currencyRates[c.code] ?? c.defaultRateFromUsd}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    setCurrencyRates((prev) => ({
                      ...prev,
                      [c.code]: Number.isFinite(num) && num > 0 ? num : c.defaultRateFromUsd,
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Payment Methods & Manual Account Instructions */}
        <div className="pt-2 border-t border-[var(--border)] space-y-3">
          <div className="text-xs font-semibold text-[var(--text)]">Payment Methods</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {(
              [
                ['manualJazzCash', 'JazzCash / Raast'],
                ['manualEasyPaisa', 'EasyPaisa / SadaPay'],
                ['manualBinance', 'Binance Pay / USDT'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-[var(--text)] cursor-pointer p-2 rounded border border-[var(--border)] bg-[var(--surface)]">
                <input
                  type="checkbox"
                  checked={paymentMethods[key]}
                  onChange={() => toggleMethod(key)}
                  className="w-4 h-4 accent-[var(--primary)]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="space-y-3 pt-2">
            <div className="text-xs font-semibold text-[var(--text)]">
              Manual Deposit Instructions (Displayed on Add Funds Page)
            </div>

            <div className="p-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] space-y-2">
              <div className="text-xs font-semibold text-[var(--text)]">
                JazzCash / Raast (Separate QR Code & Till ID)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={manualInstructions.jazzCashLabel}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, jazzCashLabel: e.target.value }))}
                  placeholder="Method Label (e.g. JazzCash Business / Raast)"
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.jazzCashAccountTitle}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, jazzCashAccountTitle: e.target.value }))}
                  placeholder="Merchant / Account Title (e.g. National Shop)"
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.jazzCashTillId}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, jazzCashTillId: e.target.value }))}
                  placeholder="Till ID (e.g. 982167803)"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.jazzCashQrUrl}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, jazzCashQrUrl: e.target.value }))}
                  placeholder="QR Image URL (e.g. /assets/jazzcash-qr.png)"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
              </div>
              <textarea
                rows={2}
                value={manualInstructions.jazzCashDetails}
                onChange={(e) => setManualInstructions((m) => ({ ...m, jazzCashDetails: e.target.value }))}
                placeholder="JazzCash payment instructions..."
                className="w-full px-2.5 py-1.5 text-[11px] rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
              />
            </div>

            <div className="p-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] space-y-2">
              <div className="text-xs font-semibold text-[var(--text)]">
                EasyPaisa / Mobile Wallet (Account Number & QR)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={manualInstructions.easyPaisaLabel}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, easyPaisaLabel: e.target.value }))}
                  placeholder="Method Label (e.g. EasyPaisa / Raast)"
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.easyPaisaAccountTitle}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, easyPaisaAccountTitle: e.target.value }))}
                  placeholder="Account Title"
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.easyPaisaAccountNumber}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, easyPaisaAccountNumber: e.target.value }))}
                  placeholder="Account / Mobile Number (e.g. 03450000000)"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.easyPaisaQrUrl}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, easyPaisaQrUrl: e.target.value }))}
                  placeholder="Custom QR URL (optional — auto-generates if empty)"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
              </div>
              <textarea
                rows={2}
                value={manualInstructions.easyPaisaDetails}
                onChange={(e) => setManualInstructions((m) => ({ ...m, easyPaisaDetails: e.target.value }))}
                placeholder="EasyPaisa payment instructions..."
                className="w-full px-2.5 py-1.5 text-[11px] rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
              />
            </div>

            <div className="p-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] space-y-2">
              <div className="text-xs font-semibold text-[var(--text)]">
                Binance Pay / USDT (TRC-20 &amp; QR)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={manualInstructions.binanceLabel}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, binanceLabel: e.target.value }))}
                  placeholder="Method Label (e.g. Binance Pay / USDT)"
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.binancePayId}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, binancePayId: e.target.value }))}
                  placeholder="Binance Pay ID"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.binanceWalletAddress}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, binanceWalletAddress: e.target.value }))}
                  placeholder="USDT TRC-20 Wallet Address"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={manualInstructions.binanceQrUrl}
                  onChange={(e) => setManualInstructions((m) => ({ ...m, binanceQrUrl: e.target.value }))}
                  placeholder="Custom QR URL (optional — auto-generates if empty)"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                />
              </div>
              <textarea
                rows={2}
                value={manualInstructions.binanceDetails}
                onChange={(e) => setManualInstructions((m) => ({ ...m, binanceDetails: e.target.value }))}
                placeholder="Binance Pay / USDT payment instructions..."
                className="w-full px-2.5 py-1.5 text-[11px] rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
              />
            </div>
            <input
              type="text"
              value={manualInstructions.generalNote}
              onChange={(e) => setManualInstructions((m) => ({ ...m, generalNote: e.target.value }))}
              placeholder="General note below treasury details..."
              className="w-full px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
        </div>

        {/* Auto-Purchase Engine Safety */}
        <div className="pt-2 border-t border-[var(--border)] space-y-3">
          <div className="text-xs font-semibold text-[var(--text)]">Auto-Purchase Engine Safety</div>
          <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
            <div>
              <div className="font-medium text-[var(--text)]">Auto-pause services on low provider balance</div>
              <div className="text-[var(--text-muted)]">Temporarily hides mapped services when provider balance falls short</div>
            </div>
            <input
              type="checkbox"
              checked={autoDisableOnLowBalance}
              onChange={(e) => setAutoDisableOnLowBalance(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
            <div>
              <div className="font-medium text-[var(--text)]">Auto-disable Loss Risk services</div>
              <div className="text-[var(--text-muted)]">Disables services if upstream cost rises above our sell rate</div>
            </div>
            <input
              type="checkbox"
              checked={autoDisableLossRisk}
              onChange={(e) => setAutoDisableLossRisk(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
            <div>
              <div className="font-medium text-[var(--text)]">Auto-adjust sell rate on cost increase</div>
              <div className="text-[var(--text-muted)]">Recalculates sell price preserving each service's configured margin %</div>
            </div>
            <input
              type="checkbox"
              checked={autoAdjustPriceOnRateIncrease}
              onChange={(e) => setAutoAdjustPriceOnRateIncrease(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <div className="flex items-center justify-between gap-3 text-xs">
            <label htmlFor="adm-cache-ttl" className="text-[var(--text)] font-medium">
              Provider Balance Cache TTL (30–60s)
            </label>
            <input
              id="adm-cache-ttl"
              type="number"
              min="30"
              max="60"
              value={providerBalanceCacheSeconds}
              onChange={(e) => setProviderBalanceCacheSeconds(e.target.value)}
              className="w-20 px-2.5 py-1.5 text-right font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            />
          </div>
        </div>

        {/* Maintenance Mode + Message */}
        <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
          <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
            <div>
              <div className="font-medium text-[var(--text)]">Maintenance Mode</div>
              <div className="text-xs text-[var(--text-muted)]">
                Display maintenance notice to non-admin visitors across the site & pause orders
              </div>
            </div>
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <textarea
            rows={2}
            value={maintenanceMessage}
            onChange={(e) => setMaintenanceMessage(e.target.value)}
            placeholder="Message shown to visitors while maintenance mode is active..."
            aria-label="Maintenance mode message"
            className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
        >
          {saving ? 'Saving Settings...' : 'Save All Platform Settings'}
        </button>
      </form>
    </div>
  );
}

