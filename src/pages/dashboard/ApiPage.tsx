import React, { useState } from 'react';
import { Check, Copy, KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';

type LangTab = 'curl' | 'node' | 'python' | 'php';
type ActionDocTab = 'add' | 'services' | 'status' | 'balance' | 'refill' | 'cancel';

const ACTION_EXAMPLES: Record<ActionDocTab, { label: string; payload: string; response: string }> = {
  add: {
    label: 'Add Order',
    payload: `{"key": "YOUR_API_KEY", "action": "add", "service": 1001, "link": "https://instagram.com/handle", "quantity": 2500}`,
    response: `{"order": 48292}`,
  },
  services: {
    label: 'List Services',
    payload: `{"key": "YOUR_API_KEY", "action": "services"}`,
    response: `[{"service": 1001, "name": "...", "type": "Default", "category": "Instagram", "rate": "2.4000", "min": "100", "max": "50000", "refill": true, "cancel": true}]`,
  },
  status: {
    label: 'Order Status',
    payload: `{"key": "YOUR_API_KEY", "action": "status", "order": 48292}`,
    response: `{"charge": "6.0000", "start_count": "12400", "status": "In progress", "remains": "900", "currency": "USD"}`,
  },
  balance: {
    label: 'Check Balance',
    payload: `{"key": "YOUR_API_KEY", "action": "balance"}`,
    response: `{"balance": "248.50", "currency": "USD"}`,
  },
  refill: {
    label: 'Request Refill',
    payload: `{"key": "YOUR_API_KEY", "action": "refill", "order": 48292}`,
    response: `{"refill": "ok"}`,
  },
  cancel: {
    label: 'Cancel Order',
    payload: `{"key": "YOUR_API_KEY", "action": "cancel", "order": 48292}`,
    response: `{"cancel": 1, "refunded": 6}`,
  },
};

export function ApiPage() {
  const { apiKey, apiKeyMasked, regenerateApiKey, showToast } = useAppState();
  const [lang, setLang] = useState<LangTab>('curl');
  const [actionDoc, setActionDoc] = useState<ActionDocTab>('add');
  const [generating, setGenerating] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-panel.example';
  const endpoint = `${origin}/api/v2`;
  const displayKey = apiKey || apiKeyMasked || 'Generate an API key first';
  const snippetKey = apiKey || 'sp_live_YOUR_SECRET_API_KEY';

  const handleGenerate = async () => {
    setGenerating(true);
    await regenerateApiKey();
    setGenerating(false);
  };

  const snippets: Record<LangTab, string> = {
    curl: `curl -X POST "${endpoint}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "key": "${snippetKey}",
    "action": "add",
    "service": 1001,
    "link": "https://instagram.com/northstar.studio",
    "quantity": 2500
  }'`,
    node: `const res = await fetch("${endpoint}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    key: "${snippetKey}",
    action: "add",
    service: 1001,
    link: "https://instagram.com/northstar.studio",
    quantity: 2500
  })
});
const data = await res.json();
console.log(data);`,
    python: `import requests

payload = {
    "key": "${snippetKey}",
    "action": "add",
    "service": 1001,
    "link": "https://instagram.com/northstar.studio",
    "quantity": 2500,
}
response = requests.post("${endpoint}", json=payload)
print(response.json())`,
    php: `<?php
$ch = curl_init("${endpoint}");
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
  "key" => "${snippetKey}",
  "action" => "add",
  "service" => 1001,
  "link" => "https://instagram.com/northstar.studio",
  "quantity" => 2500
]));
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
echo curl_exec($ch);`,
  };

  const copyText = async (text: string, isKey = false) => {
    try {
      await navigator.clipboard.writeText(text);
      if (isKey) {
        setCopiedKey(true);
        setTimeout(() => setCopiedKey(false), 1800);
      }
      showToast('success', 'Copied to clipboard');
    } catch {
      showToast('info', 'Copy ready', text);
    }
  };

  return (
    <div className="space-y-6">
      <div
        className="p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">Reseller API v2 Credentials</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Drop-in standard SMM panel v2 JSON API (rate limited to 60 requests/min). Keys are hashed with SHA-256 on the server; copy your newly generated key immediately.
            </p>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)]" />
            )}
            <span>{apiKeyMasked === 'Not generated yet' ? 'Generate API Key' : 'Rotate API Key'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)]">
            <span className="text-xs text-[var(--text-muted)] block mb-1">API Endpoint URL (POST)</span>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs font-mono text-[var(--text)] truncate">{endpoint}</code>
              <button
                type="button"
                onClick={() => copyText(endpoint)}
                aria-label="Copy API endpoint"
                className="p-1.5 rounded hover:bg-[var(--card-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)]">
            <span className="text-xs text-[var(--text-muted)] block mb-1">
              {apiKey ? 'Your New Secret Key (Shown Once)' : 'Stored Key Fingerprint'}
            </span>
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 min-w-0">
                <KeyRound className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                <code className="text-xs font-mono text-[var(--text)] truncate">{displayKey}</code>
              </div>
              {apiKey && (
                <button
                  type="button"
                  onClick={() => copyText(apiKey, true)}
                  aria-label="Copy API key"
                  className="p-1.5 rounded hover:bg-[var(--card-hover)] text-[var(--text-muted)] cursor-pointer"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5 text-[var(--success-text)]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Supported Actions Reference */}
      <div
        className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="px-5 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(ACTION_EXAMPLES) as ActionDocTab[]).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setActionDoc(act)}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  actionDoc === act
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                action={act}
              </button>
            ))}
          </div>
          <span className="text-xs font-medium text-[var(--text-muted)]">{ACTION_EXAMPLES[actionDoc].label}</span>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs font-mono">
          <div>
            <div className="flex items-center justify-between text-[var(--text-muted)] mb-1.5 font-sans">
              <span className="font-semibold">Request JSON Body</span>
              <button
                type="button"
                onClick={() => copyText(ACTION_EXAMPLES[actionDoc].payload)}
                className="text-[var(--primary)] hover:underline cursor-pointer"
              >
                Copy
              </button>
            </div>
            <pre className="p-3 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] overflow-x-auto">
              <code>{ACTION_EXAMPLES[actionDoc].payload}</code>
            </pre>
          </div>
          <div>
            <div className="text-[var(--text-muted)] mb-1.5 font-sans font-semibold">Example Response</div>
            <pre className="p-3 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] overflow-x-auto">
              <code>{ACTION_EXAMPLES[actionDoc].response}</code>
            </pre>
          </div>
        </div>
      </div>

      {/* Code Examples */}
      <div
        className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="px-5 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)]">
          <div className="flex items-center gap-1.5">
            {(['curl', 'node', 'python', 'php'] as LangTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setLang(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-md uppercase cursor-pointer transition-colors ${
                  lang === tab
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => copyText(snippets[lang])}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Snippet</span>
          </button>
        </div>

        <pre className="p-5 text-xs font-mono text-[var(--text)] overflow-x-auto leading-relaxed">
          <code>{snippets[lang]}</code>
        </pre>
      </div>
    </div>
  );
}
