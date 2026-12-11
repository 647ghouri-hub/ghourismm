import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import { ProviderConfig } from '../../types/smm';
import { formatCurrency } from '../../utils/smm';

export function AdminProvidersPage() {
  const {
    providers,
    addProvider,
    updateProvider,
    deleteProvider,
    testProviderConnection,
    testDraftProvider,
    refreshProviders,
    processPendingOrders,
  } = useAppState();
  const navigate = useNavigate();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProviderConfig | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProviderConfig | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [processingPending, setProcessingPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingDraft, setTestingDraft] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [draftResult, setDraftResult] = useState<{
    ok: boolean;
    text: string;
    suggestedApiUrl?: string;
  } | null>(null);
  const [testFeedback, setTestFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});

  const [name, setName] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [note, setNote] = useState('');
  const [lowBalanceThreshold, setLowBalanceThreshold] = useState('10');
  const [enabled, setEnabled] = useState(true);

  const openAddModal = () => {
    setEditing(null);
    setName('');
    setApiUrl('');
    setApiKey('');
    setNote('');
    setLowBalanceThreshold('10');
    setEnabled(true);
    setShowKey(false);
    setDraftResult(null);
    setModalOpen(true);
  };

  const openEditModal = (prov: ProviderConfig) => {
    setEditing(prov);
    setName(prov.name);
    setApiUrl(prov.apiUrl);
    setApiKey('');
    setNote(prov.note || '');
    setLowBalanceThreshold(String(prov.lowBalanceThreshold ?? 10));
    setEnabled(prov.enabled);
    setShowKey(false);
    setDraftResult(null);
    setModalOpen(true);
  };

  const handleTestDraft = async () => {
    if (!apiUrl.trim()) {
      setDraftResult({ ok: false, text: 'Enter the provider API URL first (e.g. https://panel.com/api/v2).' });
      return;
    }
    if (!editing && !apiKey.trim()) {
      setDraftResult({ ok: false, text: 'Paste your provider API secret key to test the connection.' });
      return;
    }
    setTestingDraft(true);
    setDraftResult(null);
    const res = await testDraftProvider({
      providerId: editing?.id,
      name: name.trim() || 'Provider',
      apiUrl: apiUrl.trim(),
      apiKey: apiKey.trim() || undefined,
      lowBalanceThreshold: Math.max(0, Number(lowBalanceThreshold) || 0),
    });
    setTestingDraft(false);

    if (res.ok) {
      const detectedUrl = res.suggestedApiUrl || res.resolvedApiUrl;
      if (detectedUrl && detectedUrl !== apiUrl.trim()) {
        setApiUrl(detectedUrl);
      }
      setDraftResult({
        ok: true,
        text: `Connected! Live balance: ${res.balance?.toFixed(2) ?? '0.00'} ${res.currency || 'USD'} (${res.latencyMs ?? 0}ms)${
          res.suggestedApiUrl ? ` — detected endpoint ${res.suggestedApiUrl}` : ''
        }`,
        suggestedApiUrl: res.suggestedApiUrl,
      });
    } else {
      setDraftResult({
        ok: false,
        text: res.error || 'Could not verify provider API endpoint.',
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !apiUrl.trim()) return;
    setSaving(true);
    setDraftResult(null);
    const threshold = Math.max(0, Number(lowBalanceThreshold) || 0);
    let result: { ok: boolean; error?: string };
    if (editing) {
      result = await updateProvider(editing.id, {
        name: name.trim(),
        apiUrl: apiUrl.trim(),
        note: note.trim(),
        lowBalanceThreshold: threshold,
        enabled,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
    } else {
      if (!apiKey.trim()) {
        setSaving(false);
        setDraftResult({ ok: false, text: 'Paste your provider API secret key before saving.' });
        return;
      }
      result = await addProvider({
        name: name.trim(),
        apiUrl: apiUrl.trim(),
        apiKey: apiKey.trim(),
        note: note.trim(),
        lowBalanceThreshold: threshold,
        enabled,
      });
    }
    setSaving(false);
    if (result.ok) {
      setModalOpen(false);
      setEditing(null);
      setDraftResult(null);
    } else if (result.error) {
      setDraftResult({ ok: false, text: result.error });
    }
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    const res = await testProviderConnection(id);
    setTestingId(null);
    setTestFeedback((prev) => ({
      ...prev,
      [id]: res.ok
        ? {
            ok: true,
            text: `Live balance: ${res.balance?.toFixed(2)} ${res.currency || 'USD'} (${res.latencyMs ?? 0}ms)`,
          }
        : {
            ok: false,
            text: res.error || 'Connection test failed.',
          },
    }));
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteProvider(deleteTarget.id);
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">API Providers (SMM v2)</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Connect any SMM v2 panel API (`key` + `action`). Credentials are encrypted server-side and never exposed to browsers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={processingPending}
            onClick={async () => {
              setProcessingPending(true);
              await processPendingOrders();
              setProcessingPending(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
          >
            {processingPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
            ) : (
              <Play className="w-3.5 h-3.5 text-[var(--primary)]" />
            )}
            <span>Process Pending Orders</span>
          </button>
          <button
            type="button"
            onClick={() => refreshProviders()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            <Plus className="w-4 h-4" />
            <span>Add Provider</span>
          </button>
        </div>
      </div>

      {providers.length === 0 ? (
        <div
          className="p-10 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--card)] text-center space-y-2"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <p className="text-sm font-semibold text-[var(--text)]">No upstream providers configured yet</p>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
            Add any standard SMM API v2 provider (e.g. `https://provider.com/api/v2` + API key) to test live balance and import services.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            <Plus className="w-4 h-4" />
            <span>Add First Provider</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {providers.map((prov) => {
            const isTesting = testingId === prov.id;
            const fb = testFeedback[prov.id];
            const errorText = fb && !fb.ok ? fb.text : prov.status === 'Disconnected' && prov.lastError ? prov.lastError : '';
            return (
              <div
                key={prov.id}
                className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col justify-between gap-4"
                style={{ boxShadow: 'var(--shadow)' }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-[var(--text)] truncate">{prov.name}</h3>
                        {!prov.enabled && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[var(--card-hover)] text-[var(--text-muted)]">
                            Disabled
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-[var(--text-muted)] truncate mt-0.5">
                        {prov.apiUrl}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <StatusBadge status={prov.status} />
                      {prov.lowBalanceAlert && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded"
                          style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Low Balance</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {prov.note && (
                    <p className="mt-2 text-xs text-[var(--text-muted)] line-clamp-2">{prov.note}</p>
                  )}

                  <div className="mt-4 grid grid-cols-2 gap-3 p-3 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] text-xs">
                    <div>
                      <span className="text-[var(--text-muted)] block">
                        Balance (min {formatCurrency(prov.lowBalanceThreshold, 0, prov.currency)})
                      </span>
                      <span
                        className="text-sm font-mono font-bold tabular-nums"
                        style={{ color: prov.lowBalanceAlert ? 'var(--danger-text)' : 'var(--text)' }}
                      >
                        {formatCurrency(prov.balance, 2, prov.currency)} {prov.currency}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Imported</span>
                      <span className="text-sm font-mono font-semibold text-[var(--text)] tabular-nums">
                        {prov.servicesCount} services
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Latency</span>
                      <span className="font-mono text-[var(--text)] tabular-nums">{prov.latencyMs}ms</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Last Synced</span>
                      <span className="text-[var(--text)] truncate block">
                        {prov.lastSynced === 'Never' ? 'Never' : prov.lastSynced.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-[var(--text-muted)] font-mono">
                    <span>Key: {prov.apiKeyMasked}</span>
                    <button
                      type="button"
                      onClick={() => updateProvider(prov.id, { enabled: !prov.enabled })}
                      className="font-sans font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      {prov.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>

                  {fb && fb.ok && (
                    <div
                      className="mt-3 px-3 py-2 rounded text-xs"
                      style={{
                        backgroundColor: 'var(--success-soft)',
                        color: 'var(--success-text)',
                      }}
                    >
                      {fb.text}
                    </div>
                  )}

                  {errorText && (
                    <div
                      className="mt-3 px-3 py-2 rounded text-xs break-words"
                      style={{
                        backgroundColor: 'var(--danger-soft)',
                        color: 'var(--danger-text)',
                      }}
                    >
                      {errorText}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={() => handleTest(prov.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
                  >
                    {isTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-[var(--primary)]" />
                    )}
                    <span>{isTesting ? 'Testing...' : 'Test'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/services?importProvider=${encodeURIComponent(prov.id)}`)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[calc(var(--radius)-2px)] cursor-pointer"
                    style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Import</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(prov)}
                    aria-label={`Edit ${prov.name}`}
                    className="p-2 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(prov)}
                    aria-label={`Delete ${prov.name}`}
                    className="p-2 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer"
                    style={{ color: 'var(--danger-text)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Provider Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Provider · ${editing.name}` : 'Add Upstream Provider'}
        subtitle="Connect any standard SMM API v2 provider (key + action)."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="prov-name" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Provider Name
            </label>
            <input
              id="prov-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. JustAnotherPanel / Peakerr / Custom Panel"
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>
          <div>
            <label htmlFor="prov-url" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              API Endpoint URL
            </label>
            <input
              id="prov-url"
              type="text"
              value={apiUrl}
              onChange={(e) => {
                const rawVal = e.target.value;
                if (rawVal.includes('?') && /key=/i.test(rawVal)) {
                  try {
                    const parsedUrl = new URL(
                      /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawVal.trim())
                        ? rawVal.trim()
                        : `https://${rawVal.trim()}`
                    );
                    const pastedKey = parsedUrl.searchParams.get('key')?.trim();
                    if (pastedKey && !apiKey.trim()) {
                      setApiKey(pastedKey);
                    }
                    parsedUrl.search = '';
                    setApiUrl(parsedUrl.toString());
                    setDraftResult(null);
                    return;
                  } catch {
                    // Fall through to normal input
                  }
                }
                setApiUrl(rawVal);
                setDraftResult(null);
              }}
              placeholder="https://provider.com/api/v2"
              required
              className="w-full px-3 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Usually ends with <code className="font-mono">/api/v2</code>. If you enter a bare domain, we auto-format &amp; probe it.
            </p>
          </div>
          <div>
            <label htmlFor="prov-key" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              API Secret Key{' '}
              {editing && <span className="font-normal text-[var(--text-muted)]">(leave blank to keep current)</span>}
            </label>
            <div className="relative">
              <input
                id="prov-key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setDraftResult(null);
                }}
                placeholder={editing ? editing.apiKeyMasked : 'Paste provider API key'}
                required={!editing}
                className="w-full pl-3 pr-10 py-2 text-sm font-mono rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {draftResult && (
            <div
              className="px-3 py-2.5 rounded-[var(--radius)] text-xs flex items-start gap-2"
              style={{
                backgroundColor: draftResult.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                color: draftResult.ok ? 'var(--success-text)' : 'var(--danger-text)',
              }}
            >
              {draftResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span className="break-words">{draftResult.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prov-threshold" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Low Balance Alert ($)
              </label>
              <input
                id="prov-threshold"
                type="number"
                step="1"
                min="0"
                value={lowBalanceThreshold}
                onChange={(e) => setLowBalanceThreshold(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
            <div>
              <label htmlFor="prov-note" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Internal Note (Optional)
              </label>
              <input
                id="prov-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Primary supplier"
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
            <span>Provider enabled for live order routing &amp; price sync</span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={testingDraft}
              onClick={handleTestDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
            >
              {testingDraft ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
              ) : (
                <Activity className="w-3.5 h-3.5 text-[var(--primary)]" />
              )}
              <span>{testingDraft ? 'Testing...' : 'Test Connection'}</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Provider'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Provider Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Remove ${deleteTarget?.name ?? 'Provider'}?`}
        subtitle="Existing imported services will retain their catalog entries, but future order routing to this provider will fail."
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
            onClick={handleConfirmDelete}
            className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
            style={{ backgroundColor: 'var(--danger)', color: '#ffffff' }}
          >
            Delete Provider
          </button>
        </div>
      </Modal>
    </div>
  );
}
