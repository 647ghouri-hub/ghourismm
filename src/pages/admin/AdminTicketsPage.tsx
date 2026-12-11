import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import { SupportTicket } from '../../types/smm';

export function AdminTicketsPage() {
  const { tickets, replyToTicket, updateTicketStatus } = useAppState();
  const [selectedId, setSelectedId] = useState<string>(tickets[0]?.id ?? '');
  const [reply, setReply] = useState('');

  useEffect(() => {
    if (tickets.length > 0 && !tickets.some((t) => t.id === selectedId)) {
      setSelectedId(tickets[0].id);
    }
  }, [tickets, selectedId]);

  const active = tickets.find((t) => t.id === selectedId) ?? tickets[0];

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !reply.trim()) return;
    replyToTicket(active.id, reply, 'support');
    setReply('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div
        className="lg:col-span-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] divide-y divide-[var(--border)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        {tickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            No support tickets submitted by customers yet.
          </div>
        ) : (
          tickets.map((t) => {
            const isCurrent = active?.id === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`w-full p-4 text-left cursor-pointer transition-colors ${
                  isCurrent ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--card-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-mono text-xs font-semibold text-[var(--primary)]">{t.id}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="text-sm font-semibold text-[var(--text)] truncate">{t.subject}</div>
                <div className="text-xs text-[var(--text-muted)] mt-1 truncate">
                  {t.userEmail} · {t.priority} Priority
                </div>
              </button>
            );
          })
        )}
      </div>

      <div
        className="lg:col-span-7 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col min-h-[420px]"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        {active ? (
          <>
            <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-[var(--text-muted)]">
                  {active.id} · {active.userEmail}
                </div>
                <h2 className="text-base font-semibold text-[var(--text)]">{active.subject}</h2>
              </div>
              <select
                value={active.status}
                aria-label="Update ticket status"
                onChange={(e) => updateTicketStatus(active.id, e.target.value as SupportTicket['status'])}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="Open">Open</option>
                <option value="Answered">Answered</option>
                <option value="Closed">Closed</option>
              </select>
            </div>

            <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[360px]">
              {active.messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-[var(--radius)] border ${
                    m.sender === 'support'
                      ? 'border-[var(--primary)]/40 bg-[var(--accent-soft)]'
                      : 'border-[var(--border)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-[var(--text)]">{m.senderName}</span>
                    <span className="font-mono text-[var(--text-muted)]">{m.timestamp}</span>
                  </div>
                  <p className="text-sm text-[var(--text)] leading-relaxed">{m.body}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSend} className="p-4 border-t border-[var(--border)] flex gap-2">
              <input
                type="text"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Write support response..."
                aria-label="Admin ticket reply"
                className="flex-1 px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                <Send className="w-4 h-4" />
                <span>Reply</span>
              </button>
            </form>
          </>
        ) : (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">Select a ticket to respond.</div>
        )}
      </div>
    </div>
  );
}
