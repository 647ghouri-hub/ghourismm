import React, { useState } from 'react';
import { Check, Eye, FileImage, Loader2, X } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import { PaymentProof } from '../../types/smm';
import { formatCurrency } from '../../utils/smm';

export function AdminPaymentsPage() {
  const { paymentProofs, siteSettings, reviewPaymentProof } = useAppState();
  const [filter, setFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [inspecting, setInspecting] = useState<PaymentProof | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const visible = paymentProofs.filter((p) => (filter === 'All' ? true : p.status === filter));

  const handleReview = async (id: string, decision: 'Approved' | 'Rejected') => {
    setProcessingId(id);
    await reviewPaymentProof(id, decision);
    setProcessingId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Manual Payment Proofs</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Verify transfer receipts and atomically credit user wallets through the server ledger.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius)] border cursor-pointer ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)] font-semibold'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div
          className="p-10 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--card)] text-center text-sm text-[var(--text-muted)]"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          No payment proofs match the &ldquo;{filter}&rdquo; filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visible.map((proof) => {
            const isBusy = processingId === proof.id;
            return (
              <div
                key={proof.id}
                className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col justify-between gap-4"
                style={{ boxShadow: 'var(--shadow)' }}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono text-[var(--text-muted)]">
                        {proof.id} · {proof.submittedAt}
                      </div>
                      <h3 className="text-sm font-semibold text-[var(--text)] mt-0.5">{proof.userEmail}</h3>
                    </div>
                    <StatusBadge status={proof.status} />
                  </div>

                  <div className="grid grid-cols-2 gap-3 p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] text-xs">
                    <div>
                      <span className="text-[var(--text-muted)] block">Amount</span>
                      <span className="text-base font-mono font-bold text-[var(--text)] tabular-nums">
                        {formatCurrency(proof.amount, 2, siteSettings.currency)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Method</span>
                      <span className="font-semibold text-[var(--text)]">{proof.method}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[var(--text-muted)] block">Reference ID</span>
                      <span className="font-mono text-[var(--text)]">{proof.referenceId}</span>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--text-muted)]">{proof.note}</p>

                  <button
                    type="button"
                    onClick={() => setInspecting(proof)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Inspect Receipt ({proof.screenshotLabel})</span>
                  </button>
                </div>

                {proof.status === 'Pending' && (
                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--border)]">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReview(proof.id, 'Approved')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[calc(var(--radius)-2px)] cursor-pointer disabled:opacity-60"
                      style={{ backgroundColor: 'var(--success)', color: '#ffffff' }}
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>Approve & Credit</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReview(proof.id, 'Rejected')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer disabled:opacity-60"
                      style={{ color: 'var(--danger-text)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(inspecting)}
        onClose={() => setInspecting(null)}
        title={`Receipt · ${inspecting?.id ?? ''}`}
        subtitle={
          inspecting
            ? `${inspecting.method} · ${formatCurrency(inspecting.amount, 2, siteSettings.currency)}`
            : undefined
        }
      >
        {inspecting && (
          <div className="space-y-4">
            {inspecting.screenshotPreviewUrl ? (
              <img
                src={inspecting.screenshotPreviewUrl}
                alt={`Payment proof ${inspecting.id}`}
                className="w-full max-h-80 object-contain rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]"
              />
            ) : (
              <div className="p-8 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] text-center space-y-2">
                <FileImage className="w-8 h-8 text-[var(--primary)] mx-auto" />
                <div className="text-sm font-semibold text-[var(--text)]">{inspecting.screenshotLabel}</div>
                <p className="text-xs text-[var(--text-muted)]">
                  Reference: <span className="font-mono">{inspecting.referenceId}</span>
                </p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              {inspecting.status === 'Pending' && (
                <button
                  type="button"
                  disabled={processingId === inspecting.id}
                  onClick={async () => {
                    const targetId = inspecting.id;
                    await handleReview(targetId, 'Approved');
                    setInspecting(null);
                  }}
                  className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--success)', color: '#ffffff' }}
                >
                  Approve Proof
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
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
