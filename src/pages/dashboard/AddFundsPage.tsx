import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileImage, Loader2, Upload, Wallet } from 'lucide-react';
import {
  buildEnabledManualMethods,
  PaymentMethodSelector,
} from '../../components/dashboard/PaymentMethodSelector';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { WhatsAppIcon } from '../../components/ui/WhatsAppButton';
import { useAppState } from '../../context/AppStateContext';
import {
  buildWhatsAppHref,
  getCurrencyDefinition,
  getCurrencyRateFromUsd,
} from '../../utils/currency';
import { formatCurrency, roundCurrency } from '../../utils/smm';

export function AddFundsPage() {
  const {
    userBalance,
    paymentProofs,
    userEmail,
    siteSettings,
    displayCurrency,
    formatPrice,
    convertToDisplay,
    convertFromDisplayToBase,
    submitManualPayment,
    showToast,
  } = useAppState();

  const manualMethodBoxes = useMemo(
    () => buildEnabledManualMethods(siteSettings.paymentMethods, siteSettings.manualPaymentInstructions),
    [siteSettings.paymentMethods, siteSettings.manualPaymentInstructions]
  );

  const enabledManualMethods = useMemo(
    () => manualMethodBoxes.map((m) => m.value),
    [manualMethodBoxes]
  );

  const [method, setMethod] = useState(enabledManualMethods[0] || 'JazzCash / Raast (QR & Till ID)');
  const [amountStr, setAmountStr] = useState('10');
  const [referenceId, setReferenceId] = useState('');
  const [note, setNote] = useState('');
  const [fileName, setFileName] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (enabledManualMethods.length > 0 && !enabledManualMethods.includes(method)) {
      setMethod(enabledManualMethods[0]);
    }
  }, [enabledManualMethods, method]);

  const baseCode = getCurrencyDefinition(siteSettings.currency || 'USD').code;
  const activeCurrencyDef = getCurrencyDefinition(displayCurrency);
  const isDifferentCurrency = activeCurrencyDef.code !== baseCode;

  const minDepositBase = siteSettings.minDeposit || 5;
  const minDepositDisplay = useMemo(
    () => roundCurrency(convertToDisplay(minDepositBase)),
    [convertToDisplay, minDepositBase]
  );

  // Sync sensible default input when currency changes if untouched
  useEffect(() => {
    const suggested = isDifferentCurrency
      ? Math.max(Math.ceil(convertToDisplay(10)), Math.ceil(minDepositDisplay))
      : 10;
    setAmountStr(String(suggested));
  }, [activeCurrencyDef.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeBox = manualMethodBoxes.find((m) => m.value === method) ?? manualMethodBoxes[0] ?? null;
  const transferMemo = `${(siteSettings.siteName || 'GS').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase()}-${(userEmail || 'USER').split('@')[0].toUpperCase()}`;

  const userProofs = paymentProofs.filter((p) => p.userEmail === userEmail || !p.userEmail);

  const enteredAmount = Number(amountStr);
  const convertedBaseCredit = Number.isFinite(enteredAmount) && enteredAmount > 0
    ? roundCurrency(convertFromDisplayToBase(enteredAmount))
    : 0;

  const activeRatePerUsd = getCurrencyRateFromUsd(activeCurrencyDef.code, siteSettings.currencyRates);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFileName(file.name);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          if (reader.result.length <= 180_000) {
            setPreviewUrl(reader.result);
          } else {
            const img = new Image();
            img.onload = () => {
              const scale = Math.min(1, 900 / Math.max(img.width, img.height));
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(img.width * scale));
              canvas.height = Math.max(1, Math.round(img.height * scale));
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                setPreviewUrl(canvas.toDataURL('image/jpeg', 0.72));
              }
            };
            img.src = reader.result;
          }
        }
      };
      reader.readAsDataURL(file);
    } else {
      setPreviewUrl(undefined);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const entered = Number(amountStr);
    if (enabledManualMethods.length === 0) {
      setError('Manual deposit methods are currently disabled by the administrator.');
      return;
    }
    const baseCredit = roundCurrency(convertFromDisplayToBase(entered));
    if (!Number.isFinite(entered) || entered <= 0 || baseCredit + 0.01 < minDepositBase) {
      setError(`Minimum manual deposit amount is ${formatPrice(minDepositBase, 2)}.`);
      return;
    }
    if (!referenceId.trim()) {
      setError('Please enter your transaction or transfer reference ID.');
      return;
    }
    if (!fileName) {
      setError('Please attach a receipt screenshot or payment confirmation file.');
      return;
    }
    setError('');
    setSubmitting(true);
    const enrichedNote = isDifferentCurrency
      ? `${note.trim() ? `${note.trim()} · ` : ''}[Sent ${activeCurrencyDef.symbol}${entered.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${activeCurrencyDef.code}]`
      : note;
    const res = await submitManualPayment(method, baseCredit, referenceId, enrichedNote, fileName, previewUrl);
    setSubmitting(false);
    if (res.ok) {
      setReferenceId('');
      setNote('');
      setFileName('');
      setPreviewUrl(undefined);
    } else {
      setError(res.error ?? 'Failed to submit payment proof.');
    }
  };

  const whatsappHref = buildWhatsAppHref(
    siteSettings.whatsappNumber || '+92 341 7444212',
    `Assalam-o-Alaikum, I need help with adding funds to ${userEmail || 'my account'}.`
  );

  return (
    <div className="space-y-6">
      {/* Wallet & Instant WhatsApp Support Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)]">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Add Wallet Funds</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Pay via JazzCash / Raast, EasyPaisa / SadaPay, or Binance Pay / USDT and upload your receipt below.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-xs">
            <Wallet className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span className="text-[var(--text-muted)]">Balance:</span>
            <span className="font-mono font-bold text-[var(--text)] tabular-nums">
              {formatPrice(userBalance, 2)}
            </span>
          </div>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="add-funds-whatsapp-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius)] text-xs font-semibold text-white transition-opacity hover:opacity-95"
            style={{ backgroundColor: '#25D366' }}
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>WhatsApp Help ({siteSettings.whatsappNumber || '+92 341 7444212'})</span>
          </a>
        </div>
      </div>

      {/* Manual Payment Form + Submitted Proofs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <h3 className="text-base font-semibold text-[var(--text)]">Manual Deposit &amp; Proof Upload</h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Click any payment method box below to reveal its QR code and account number, then submit your transfer proof.
            </p>
          </div>

          <PaymentMethodSelector
            paymentMethods={siteSettings.paymentMethods}
            instructions={siteSettings.manualPaymentInstructions}
            selectedMethod={method}
            onSelectMethod={setMethod}
            transferMemo={transferMemo}
            whatsappNumber={siteSettings.whatsappNumber}
            onNotify={showToast}
          />

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="manual-amount" className="block text-xs font-semibold text-[var(--text)]">
                2. Amount Sent ({activeCurrencyDef.code}) — via {activeBox?.title || method}
              </label>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                Min: {formatPrice(minDepositBase, 2)}
              </span>
            </div>
            <input
              id="manual-amount"
              type="number"
              min="0.01"
              step="any"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
            {isDifferentCurrency && (
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)] font-mono">
                Wallet credit:{' '}
                <strong className="text-[var(--primary)]">
                  {formatCurrency(convertedBaseCredit, 2, baseCode, siteSettings.currencySymbol)} {baseCode}
                </strong>{' '}
                (1 USD = {activeRatePerUsd} {activeCurrencyDef.code})
              </p>
            )}
          </div>

          <div>
            <label htmlFor="manual-ref" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              3. Transaction Hash / Reference ID (TID)
            </label>
            <input
              id="manual-ref"
              type="text"
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              placeholder="e.g. TID 019283746512, Binance Order ID, or 0x94f8..."
              required
              className="w-full px-3 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          <div>
            <label htmlFor="manual-screenshot" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              4. Payment Screenshot / Receipt
            </label>
            <label
              htmlFor="manual-screenshot"
              className="flex flex-col items-center justify-center gap-2 p-5 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer transition-colors text-center"
            >
              <Upload className="w-5 h-5 text-[var(--primary)]" />
              <div className="text-xs font-medium text-[var(--text)]">
                {fileName ? `Selected: ${fileName}` : 'Click to upload PNG, JPG, or PDF receipt'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">Auto-compressed for fast verification</div>
              <input
                id="manual-screenshot"
                type="file"
                accept="image/*,.pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {previewUrl && (
              <div className="mt-3 flex items-center gap-3 p-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)]">
                <img
                  src={previewUrl}
                  alt="Uploaded payment receipt preview"
                  className="w-12 h-12 rounded object-cover border border-[var(--border)]"
                />
                <div className="text-xs min-w-0">
                  <div className="font-semibold text-[var(--text)] truncate">{fileName}</div>
                  <div className="text-[var(--success-text)] inline-flex items-center gap-1 mt-0.5">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Preview attached</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="manual-note" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Note (Optional)
            </label>
            <textarea
              id="manual-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Sender account name or WhatsApp number..."
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius)] text-xs font-medium"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || enabledManualMethods.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? 'Submitting...' : 'Submit Payment Proof'}</span>
          </button>
        </form>

        {/* Submitted Proofs */}
        <div
          className="lg:col-span-5 p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <h3 className="text-base font-semibold text-[var(--text)]">Your Submitted Proofs</h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Track admin approval status for manual wallet deposits.
            </p>
          </div>

          <div className="space-y-3">
            {userProofs.length === 0 && (
              <div className="p-6 text-center rounded-[calc(var(--radius)-2px)] border border-dashed border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-muted)]">
                No payment proofs submitted yet.
              </div>
            )}
            {userProofs.map((proof) => (
              <div
                key={proof.id}
                className="p-4 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span className="font-mono font-semibold text-[var(--text)]">{proof.id}</span>
                    <span>·</span>
                    <span>{proof.method}</span>
                    <span>·</span>
                    <span className="font-mono">{proof.submittedAt}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-base font-mono font-bold text-[var(--text)] tabular-nums">
                      {formatPrice(proof.amount, 2)}
                    </span>
                    <span className="text-xs font-mono text-[var(--text-muted)] truncate">
                      Ref: {proof.referenceId}
                    </span>
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <FileImage className="w-3.5 h-3.5 text-[var(--primary)]" />
                    <span className="truncate">{proof.screenshotLabel}</span>
                  </div>
                </div>
                <StatusBadge status={proof.status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
