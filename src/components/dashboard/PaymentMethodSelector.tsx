import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Hash,
  QrCode,
  Smartphone,
  ZoomIn,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ManualPaymentInstructions, PaymentMethodsConfig } from '../../types/smm';
import { buildWhatsAppHref } from '../../utils/currency';
import { Modal } from '../ui/Modal';
import { WhatsAppIcon } from '../ui/WhatsAppButton';

export type ManualMethodId = 'jazzcash' | 'easypaisa' | 'binance';

export interface ManualMethodOption {
  id: ManualMethodId;
  value: string;
  title: string;
  subtitle: string;
  badge: string;
  brandAccent: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface PaymentMethodSelectorProps {
  paymentMethods: PaymentMethodsConfig;
  instructions: ManualPaymentInstructions;
  selectedMethod: string;
  onSelectMethod: (methodValue: string) => void;
  transferMemo: string;
  whatsappNumber?: string;
  onNotify?: (type: 'success' | 'info' | 'warning' | 'error', title: string, message?: string) => void;
}

export function JazzCashBrandIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#D71920" />
      <path
        d="M11 10.5C15.5 10.5 19 13.8 19 18C19 22.2 15.5 25.5 11 25.5C13.8 23.4 15.2 20.9 15.2 18C15.2 15.1 13.8 12.6 11 10.5Z"
        fill="#FFC72C"
      />
      <path
        d="M25 10.5C21.2 12.1 19 14.9 19 18C19 21.1 21.2 23.9 25 25.5C23 23.3 22 20.8 22 18C22 15.2 23 12.7 25 10.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function EasyPaisaSadaPayBrandIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#00A859" />
      <path
        d="M10.5 18.5C10.5 14.3 13.8 11 18 11C21.5 11 24.4 13.2 25.2 16.3H16.2C14.7 16.3 13.7 17.2 13.7 18.5C13.7 19.9 14.8 20.8 16.5 20.8H24.6C23.5 23.4 21 25 18 25C13.8 25 10.5 22.1 10.5 18.5Z"
        fill="#FFFFFF"
      />
      <circle cx="25" cy="23.5" r="3.5" fill="#FF7A59" stroke="#00A859" strokeWidth="1.2" />
    </svg>
  );
}

export function BinanceBrandIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#181A20" />
      <path d="M18 8L21.9 11.9L14.1 19.7L10.2 15.8L18 8Z" fill="#F3BA2F" />
      <path d="M23.5 13.5L27.4 17.4L18 26.8L8.6 17.4L12.5 13.5L18 19L23.5 13.5Z" fill="#F3BA2F" />
      <path d="M18 13.9L20.4 16.3L18 18.7L15.6 16.3L18 13.9Z" fill="#F3BA2F" />
      <path d="M7.2 18L9.6 15.6L12 18L9.6 20.4L7.2 18Z" fill="#F3BA2F" />
      <path d="M24 18L26.4 15.6L28.8 18L26.4 20.4L24 18Z" fill="#F3BA2F" />
    </svg>
  );
}

/**
 * Deterministic 21x21 QR-style SVG matrix placeholder keyed by payload string.
 * Used when a manual method has no uploaded static QR image asset.
 */
function GeneratedQrPlaceholder({
  payload,
  label,
  size = 148,
}: {
  payload: string;
  label: string;
  size?: number;
}) {
  const cells = useMemo(() => {
    const dim = 21;
    const grid: boolean[][] = Array.from({ length: dim }, () => Array(dim).fill(false));

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, dim - 7);
    drawFinder(dim - 7, 0);

    for (let i = 8; i < dim - 8; i += 1) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    let seed = 2166136261;
    for (let i = 0; i < payload.length; i += 1) {
      seed ^= payload.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const inReserved = (r: number, c: number) =>
      (r < 8 && c < 8) ||
      (r < 8 && c >= dim - 8) ||
      (r >= dim - 8 && c < 8) ||
      r === 6 ||
      c === 6;

    for (let r = 0; r < dim; r += 1) {
      for (let c = 0; c < dim; c += 1) {
        if (inReserved(r, c)) continue;
        seed ^= (r * 31 + c * 17) & 0xff;
        seed = Math.imul(seed, 16777619) >>> 0;
        grid[r][c] = (seed & 1) === 1;
      }
    }

    return grid;
  }, [payload]);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 21 21"
      role="img"
      aria-label={label}
      className="mx-auto block bg-white"
      shapeRendering="crispEdges"
    >
      <rect width="21" height="21" fill="#ffffff" />
      {cells.map((row, r) =>
        row.map((filled, c) =>
          filled ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null
        )
      )}
    </svg>
  );
}

export function buildEnabledManualMethods(
  paymentMethods: PaymentMethodsConfig,
  instructions?: Partial<ManualPaymentInstructions>
): ManualMethodOption[] {
  const list: ManualMethodOption[] = [];
  if (paymentMethods.manualJazzCash) {
    list.push({
      id: 'jazzcash',
      value: 'JazzCash / Raast (QR & Till ID)',
      title: instructions?.jazzCashLabel || 'JazzCash / Raast',
      subtitle: 'QR Code & Till ID',
      badge: 'QR + Till ID',
      brandAccent: '#D71920',
      icon: JazzCashBrandIcon,
    });
  }
  if (paymentMethods.manualEasyPaisa) {
    list.push({
      id: 'easypaisa',
      value: 'EasyPaisa / SadaPay',
      title: instructions?.easyPaisaLabel || 'EasyPaisa / SadaPay',
      subtitle: instructions?.easyPaisaAccountNumber || '03002023214',
      badge: 'Mobile Wallet',
      brandAccent: '#00A859',
      icon: EasyPaisaSadaPayBrandIcon,
    });
  }
  if (paymentMethods.manualBinance) {
    list.push({
      id: 'binance',
      value: 'Binance Pay / USDT',
      title: instructions?.binanceLabel || 'Binance Pay / USDT',
      subtitle: 'Pay ID & TRC-20',
      badge: 'Crypto',
      brandAccent: '#F3BA2F',
      icon: BinanceBrandIcon,
    });
  }
  return list;
}

export function PaymentMethodSelector({
  paymentMethods,
  instructions,
  selectedMethod,
  onSelectMethod,
  transferMemo,
  whatsappNumber = '+92 341 7444212',
  onNotify,
}: PaymentMethodSelectorProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [zoomModal, setZoomModal] = useState<{
    title: string;
    subtitle: string;
    qrUrl?: string;
    qrPayload?: string;
  } | null>(null);

  const options = useMemo(
    () => buildEnabledManualMethods(paymentMethods, instructions),
    [paymentMethods, instructions]
  );

  const activeBox = options.find((o) => o.value === selectedMethod) ?? options[0] ?? null;

  const copyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onNotify?.('success', `${label} copied`, `Copied ${value} to clipboard.`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      onNotify?.('info', label, value);
    }
  };

  if (options.length === 0) {
    return (
      <div className="p-3.5 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-muted)]">
        No manual payment methods are currently enabled by the administrator.
      </div>
    );
  }

  const easyTitle = instructions.easyPaisaAccountTitle || 'Muhammad Iqrash';
  const easyNum = instructions.easyPaisaAccountNumber || '03002023214';
  const binancePayId = instructions.binancePayId || '984215036';
  const binanceWallet = instructions.binanceWalletAddress || 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';

  return (
    <div className="space-y-3" data-testid="payment-method-selector">
      {/* Step 1: Selectable Brand Payment Method Boxes */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[var(--text)]">1. Choose Payment Method</div>
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          role="radiogroup"
          aria-label="Manual payment methods"
        >
          {options.map((box) => {
            const BrandIcon = box.icon;
            const isSelected = activeBox?.id === box.id;
            return (
              <button
                key={box.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                data-testid={`payment-box-${box.id}`}
                onClick={() => onSelectMethod(box.value)}
                className={`p-3 rounded-[var(--radius)] border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] ring-1 ring-[var(--primary)] shadow-sm'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandIcon className="w-9 h-9 shrink-0 rounded-lg shadow-xs" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text)] truncate">{box.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{box.subtitle}</div>
                  </div>
                </div>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                      : 'border-[var(--border)] bg-[var(--card)]'
                  }`}
                >
                  {isSelected && <Check className="w-2.5 h-2.5" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Revealed Payment Details for Selected Box */}
      <AnimatePresence mode="wait">
        {activeBox && (
          <motion.div
            key={activeBox.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            data-testid={`payment-details-${activeBox.id}`}
            className="p-3.5 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] text-xs space-y-3"
          >
            {/* JazzCash / Raast: Separate QR Code + Separate Till ID */}
            {activeBox.id === 'jazzcash' && (
              <div
                data-testid="jazzcash-manual-panel"
                className="p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                  <div className="flex items-center gap-2">
                    <JazzCashBrandIcon className="w-5 h-5 shrink-0" />
                    <span className="font-semibold text-[var(--text)]">
                      {instructions.jazzCashLabel || 'JazzCash / Raast'}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                    Merchant:{' '}
                    <strong className="text-[var(--text)]">
                      {instructions.jazzCashAccountTitle || 'National Shop'}
                    </strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* QR Code Card */}
                  <div
                    data-testid="jazzcash-qr-section"
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] flex flex-col items-center justify-between gap-2.5 text-center"
                  >
                    <div className="w-full flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      <span>1. QR Code</span>
                      <span>Scan to Pay</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomModal({
                          title: instructions.jazzCashLabel || 'JazzCash / Raast QR',
                          subtitle: `Merchant: ${instructions.jazzCashAccountTitle || 'National Shop'} · Till ID: ${instructions.jazzCashTillId || '982167803'}`,
                          qrUrl: instructions.jazzCashQrUrl || '/assets/jazzcash-qr.png',
                        })
                      }
                      className="group relative rounded-lg overflow-hidden border border-[var(--border)] bg-white p-1.5 cursor-pointer"
                      aria-label="Enlarge JazzCash QR code"
                    >
                      <img
                        src={instructions.jazzCashQrUrl || '/assets/jazzcash-qr.png'}
                        alt="JazzCash Business & Raast QR Code"
                        className="w-36 h-44 object-contain mx-auto"
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] opacity-90 group-hover:opacity-100">
                        <ZoomIn className="w-3 h-3" />
                        Zoom
                      </span>
                    </button>
                    <div className="flex items-center gap-2 w-full">
                      <button
                        type="button"
                        onClick={() =>
                          setZoomModal({
                            title: instructions.jazzCashLabel || 'JazzCash / Raast QR',
                            subtitle: `Merchant: ${instructions.jazzCashAccountTitle || 'National Shop'} · Till ID: ${instructions.jazzCashTillId || '982167803'}`,
                            qrUrl: instructions.jazzCashQrUrl || '/assets/jazzcash-qr.png',
                          })
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
                      >
                        <ZoomIn className="w-3 h-3" />
                        <span>View Full QR</span>
                      </button>
                      <a
                        href={instructions.jazzCashQrUrl || '/assets/jazzcash-qr.png'}
                        download="jazzcash-national-shop-qr.png"
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--primary)]"
                      >
                        <Download className="w-3 h-3" />
                        <span>Save QR</span>
                      </a>
                    </div>
                  </div>

                  {/* Separate Till ID Card */}
                  <div
                    data-testid="jazzcash-till-section"
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      <span>2. Till ID</span>
                      <Hash className="w-3.5 h-3.5 text-[var(--primary)]" />
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Enter this Till ID in JazzCash App &rarr; <strong className="text-[var(--text)]">Pay via Till ID</strong>:
                      </div>
                      <div className="flex flex-wrap items-center gap-1" aria-label="JazzCash Till ID digits">
                        {(instructions.jazzCashTillId || '982167803')
                          .trim()
                          .split('')
                          .map((ch, idx) => (
                            <span
                              key={`${ch}-${idx}`}
                              className="w-6 h-8 inline-flex items-center justify-center rounded border border-[var(--border)] bg-[var(--card)] font-mono text-sm font-bold text-[var(--text)] tabular-nums"
                            >
                              {ch}
                            </span>
                          ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-[var(--border)] bg-[var(--card)]">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Till ID Number</div>
                          <div className="font-mono text-sm font-bold text-[var(--text)] select-all">
                            {instructions.jazzCashTillId || '982167803'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            copyText('jazzcash-till', instructions.jazzCashTillId || '982167803', 'Till ID')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded cursor-pointer"
                          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                        >
                          {copiedKey === 'jazzcash-till' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === 'jazzcash-till' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {instructions.jazzCashDetails ||
                        'Pay via either QR Code or Till ID, then enter your TID below.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* EasyPaisa / SadaPay: Account Title (Muhammad Iqrash), Number (03002023214), QR */}
            {activeBox.id === 'easypaisa' && (
              <div
                data-testid="easypaisa-manual-panel"
                className="p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                  <div className="flex items-center gap-2">
                    <EasyPaisaSadaPayBrandIcon className="w-5 h-5 shrink-0" />
                    <span className="font-semibold text-[var(--text)]">
                      {instructions.easyPaisaLabel || 'EasyPaisa / SadaPay'}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                    Account Title: <strong className="text-[var(--text)]">{easyTitle}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Generated QR Placeholder or Uploaded QR */}
                  <div
                    data-testid="easypaisa-qr-section"
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] flex flex-col items-center justify-between gap-2.5 text-center"
                  >
                    <div className="w-full flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      <span>1. QR Code</span>
                      <span>{instructions.easyPaisaQrUrl ? 'Scan to Pay' : 'Wallet QR'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomModal({
                          title: instructions.easyPaisaLabel || 'EasyPaisa / SadaPay QR',
                          subtitle: `Account: ${easyTitle} · ${easyNum}`,
                          qrUrl: instructions.easyPaisaQrUrl || undefined,
                          qrPayload: `easypaisa-sadapay:${easyNum}:${easyTitle}`,
                        })
                      }
                      className="group relative rounded-lg overflow-hidden border border-[var(--border)] bg-white p-2.5 cursor-pointer"
                      aria-label="Enlarge EasyPaisa / SadaPay QR code"
                    >
                      {instructions.easyPaisaQrUrl ? (
                        <img
                          src={instructions.easyPaisaQrUrl}
                          alt="EasyPaisa / SadaPay QR Code"
                          className="w-36 h-36 object-contain mx-auto"
                        />
                      ) : (
                        <GeneratedQrPlaceholder
                          payload={`easypaisa-sadapay:${easyNum}:${easyTitle}`}
                          label="EasyPaisa / SadaPay QR Code"
                          size={140}
                        />
                      )}
                      <span className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-[10px]">
                        <ZoomIn className="w-3 h-3" />
                        Tap to Enlarge
                      </span>
                    </button>
                  </div>

                  {/* Account Details */}
                  <div
                    data-testid="easypaisa-account-section"
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      <span>2. Account Details</span>
                      <Smartphone className="w-3.5 h-3.5 text-[var(--primary)]" />
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Transfer via <strong className="text-[var(--text)]">EasyPaisa</strong> or{' '}
                        <strong className="text-[var(--text)]">SadaPay</strong> to:
                      </div>
                      <div className="px-2.5 py-2 rounded border border-[var(--border)] bg-[var(--card)] space-y-0.5">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Account Title</div>
                        <div className="text-xs font-semibold text-[var(--text)]">{easyTitle}</div>
                      </div>
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-[var(--border)] bg-[var(--card)]">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                            EasyPaisa / SadaPay Number
                          </div>
                          <div className="font-mono text-sm font-bold text-[var(--text)] select-all">
                            {easyNum}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText('easypaisa-num', easyNum, 'Account Number')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded cursor-pointer"
                          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                        >
                          {copiedKey === 'easypaisa-num' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === 'easypaisa-num' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {instructions.easyPaisaDetails}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Binance Pay / USDT (TRC-20) */}
            {activeBox.id === 'binance' && (
              <div
                data-testid="binance-manual-panel"
                className="p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                  <div className="flex items-center gap-2">
                    <BinanceBrandIcon className="w-5 h-5 shrink-0" />
                    <span className="font-semibold text-[var(--text)]">
                      {instructions.binanceLabel || 'Binance Pay / USDT'}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                    Network: <strong className="text-[var(--text)]">Binance Pay / TRC-20</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Binance QR Code */}
                  <div
                    data-testid="binance-qr-section"
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] flex flex-col items-center justify-between gap-2.5 text-center"
                  >
                    <div className="w-full flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      <span>1. Binance QR</span>
                      <span>{instructions.binanceQrUrl ? 'Scan to Pay' : 'Pay QR'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomModal({
                          title: instructions.binanceLabel || 'Binance Pay / USDT QR',
                          subtitle: `Pay ID: ${binancePayId} · TRC-20: ${binanceWallet}`,
                          qrUrl: instructions.binanceQrUrl || undefined,
                          qrPayload: `binance-pay:${binancePayId}:${binanceWallet}`,
                        })
                      }
                      className="group relative rounded-lg overflow-hidden border border-[var(--border)] bg-white p-2.5 cursor-pointer"
                      aria-label="Enlarge Binance Pay QR code"
                    >
                      {instructions.binanceQrUrl ? (
                        <img
                          src={instructions.binanceQrUrl}
                          alt="Binance Pay QR Code"
                          className="w-36 h-36 object-contain mx-auto"
                        />
                      ) : (
                        <GeneratedQrPlaceholder
                          payload={`binance-pay:${binancePayId}:${binanceWallet}`}
                          label="Binance Pay / USDT QR Code"
                          size={140}
                        />
                      )}
                      <span className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-[10px]">
                        <ZoomIn className="w-3 h-3" />
                        Tap to Enlarge
                      </span>
                    </button>
                  </div>

                  {/* Binance Pay ID + TRC20 Wallet */}
                  <div
                    data-testid="binance-details-section"
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      <span>2. Pay ID &amp; Wallet</span>
                      <QrCode className="w-3.5 h-3.5 text-[var(--primary)]" />
                    </div>

                    <div className="space-y-2">
                      {binancePayId && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-[var(--border)] bg-[var(--card)]">
                          <div className="min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              Binance Pay ID
                            </div>
                            <div className="font-mono text-sm font-bold text-[var(--text)] select-all truncate">
                              {binancePayId}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText('binance-pay-id', binancePayId, 'Binance Pay ID')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded cursor-pointer shrink-0"
                            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                          >
                            {copiedKey === 'binance-pay-id' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === 'binance-pay-id' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      )}

                      {binanceWallet && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-[var(--border)] bg-[var(--card)]">
                          <div className="min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              USDT TRC-20 Address
                            </div>
                            <div className="font-mono text-[11px] font-semibold text-[var(--text)] select-all break-all">
                              {binanceWallet}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText('binance-wallet', binanceWallet, 'TRC-20 Address')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer shrink-0"
                          >
                            {copiedKey === 'binance-wallet' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === 'binance-wallet' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {instructions.binanceDetails}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--border)]">
              <div className="flex items-center gap-2">
                <span className="text-[var(--text-muted)]">Transfer Memo:</span>
                <span className="font-mono font-semibold text-[var(--primary)]">{transferMemo}</span>
              </div>
              <a
                href={buildWhatsAppHref(
                  whatsappNumber,
                  `Assalam-o-Alaikum, I am sending a deposit via ${activeBox.title} (${transferMemo}).`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold text-white transition-opacity hover:opacity-95"
                style={{ backgroundColor: '#25D366' }}
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                <span>WhatsApp Billing ({whatsappNumber})</span>
              </a>
            </div>
            {instructions.generalNote && (
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed pt-0.5">
                {instructions.generalNote}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <Modal
        open={Boolean(zoomModal)}
        onClose={() => setZoomModal(null)}
        title={zoomModal?.title ?? ''}
        subtitle={zoomModal?.subtitle}
      >
        {zoomModal && (
          <div className="space-y-4 text-center">
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-white p-3 inline-block mx-auto">
              {zoomModal.qrUrl ? (
                <img
                  src={zoomModal.qrUrl}
                  alt={zoomModal.title}
                  className="w-72 max-w-full h-auto mx-auto"
                />
              ) : (
                <GeneratedQrPlaceholder
                  payload={zoomModal.qrPayload || 'payment'}
                  label={zoomModal.title}
                  size={240}
                />
              )}
            </div>
            <div className="flex items-center justify-center gap-2">
              {zoomModal.qrUrl && (
                <a
                  href={zoomModal.qrUrl}
                  download="payment-qr.png"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius)]"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download QR Image</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setZoomModal(null)}
                className="px-4 py-2 text-xs font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
