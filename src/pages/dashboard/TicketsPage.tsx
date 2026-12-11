import React, { useEffect, useState } from 'react';
import { MessageSquarePlus, Send } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { WhatsAppIcon } from '../../components/ui/WhatsAppButton';
import { useAppState } from '../../context/AppStateContext';
import { SupportTicket, TicketPriority } from '../../types/smm';
import { buildWhatsAppHref } from '../../utils/currency';

export function TicketsPage() {
  const { tickets, siteSettings, createTicket, replyToTicket } = useAppState();
  const [activeId, setActiveId] = useState<string>(tickets[0]?.id ?? '');
  const [replyText, setReplyText] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('Order Issue');
  const [priority, setPriority] = useState<TicketPriority>('Medium');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (tickets.length > 0 && !tickets.some((t) => t.id === activeId)) {
      setActiveId(tickets[0].id);
    }
  }, [tickets, activeId]);

  const activeTicket = tickets.find((t) => t.id === activeId) ?? tickets[0];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    createTicket(subject, category, priority, message);
    setSubject('');
    setMessage('');
    setModalOpen(false);
  };

  const handleReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    replyToTicket(activeTicket.id, replyText, 'user');
    setReplyText('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Support Tickets</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Direct assistance for order inquiries, payment verifications, and API quotas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={buildWhatsAppHref(siteSettings.whatsappNumber || '+92 341 7444212', 'Assalam-o-Alaikum, I need support with my GhouriSmm account.')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] text-white transition-opacity hover:opacity-95"
            style={{ backgroundColor: '#25D366' }}
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>WhatsApp ({siteSettings.whatsappNumber || '+92 341 7444212'})</span>
          </a>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>New Ticket</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Ticket List */}
        <div
          className="lg:col-span-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] divide-y divide-[var(--border)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          {tickets.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-[var(--text)]">No support tickets yet</p>
              <p className="text-xs text-[var(--text-muted)]">
                Open a ticket above or message us on WhatsApp for quick assistance.
              </p>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Open First Ticket</span>
              </button>
            </div>
          ) : (
            tickets.map((t) => {
              const active = activeTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveId(t.id)}
                  className={`w-full p-4 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--card-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono text-xs font-semibold text-[var(--primary)]">{t.id}</span>
                    <StatusBadge status={t.status} />
                  </div>
                  <div className="text-sm font-semibold text-[var(--text)] truncate">{t.subject}</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)] flex items-center gap-2">
                    <span>{t.category}</span>
                    <span>·</span>
                    <span>{t.priority} Priority</span>
                    <span>·</span>
                    <span className="font-mono">{t.updatedAt}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Thread View */}
        <div
          className="lg:col-span-7 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col min-h-[420px]"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          {activeTicket ? (
            <>
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-mono text-[var(--text-muted)]">
                    {activeTicket.id} · {activeTicket.category}
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text)]">{activeTicket.subject}</h3>
                </div>
                <StatusBadge status={activeTicket.status} />
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[360px]">
                {activeTicket.messages.map((m) => {
                  const isSupport = m.sender === 'support';
                  return (
                    <div
                      key={m.id}
                      className={`p-3.5 rounded-[var(--radius)] border ${
                        isSupport
                          ? 'border-[var(--primary)]/40 bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] bg-[var(--surface)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1">
                        <span className="font-semibold text-[var(--text)]">{m.senderName}</span>
                        <span className="font-mono text-[var(--text-muted)]">{m.timestamp}</span>
                      </div>
                      <p className="text-sm text-[var(--text)] leading-relaxed">{m.body}</p>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleReply} className="p-4 border-t border-[var(--border)] flex gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a reply to support..."
                  aria-label="Ticket reply message"
                  className="flex-1 px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">Select a ticket to view messages.</div>
          )}
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Open Support Ticket"
        subtitle="Provide your order ID or transfer reference for faster resolution."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="tkt-subject" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Subject
            </label>
            <input
              id="tkt-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Refill request for Order #48290"
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tkt-cat" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Category
              </label>
              <select
                id="tkt-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="Order Issue">Order Issue</option>
                <option value="Payment">Payment</option>
                <option value="API">API</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label htmlFor="tkt-priority" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Priority
              </label>
              <select
                id="tkt-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tkt-msg" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Message
            </label>
            <textarea
              id="tkt-msg"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the issue clearly..."
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              Create Ticket
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
