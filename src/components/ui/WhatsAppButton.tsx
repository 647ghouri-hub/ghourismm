import React from 'react';
import { useAppState } from '../../context/AppStateContext';
import { buildWhatsAppHref } from '../../utils/currency';

export function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.98.58 3.9 1.67 5.54L2.05 22l4.71-1.69a9.86 9.86 0 0 0 5.28 1.52h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2Zm5.79 14.07c-.24.68-1.42 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.14-.96-.32-1.65-.62-2.9-1.26-4.79-4.18-4.93-4.38-.14-.2-1.18-1.57-1.18-3 0-1.43.75-2.13 1.01-2.42.26-.29.58-.36.77-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.59.82 2.02.9 2.17.07.15.12.33.02.53-.1.2-.15.32-.3.49-.14.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.35 1.46.29.15.46.12.63-.07.17-.2.72-.84.91-1.13.19-.29.39-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.7-.17 1.38Z" />
    </svg>
  );
}

export function FloatingWhatsAppButton() {
  const { siteSettings } = useAppState();
  const phone = siteSettings.whatsappNumber || '+92 341 7444212';
  const href = buildWhatsAppHref(
    phone,
    `Hi ${siteSettings.siteName || 'GhouriSmm'} Support, I need assistance with my account.`
  );

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat on WhatsApp (${phone})`}
      data-testid="floating-whatsapp-btn"
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 inline-flex items-center gap-2.5 px-4 py-3 rounded-[var(--radius)] font-semibold text-sm text-white transition-transform hover:scale-[1.02] active:scale-[0.98] border border-black/10"
      style={{
        backgroundColor: '#16A34A',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      <WhatsAppIcon className="w-4 h-4 shrink-0" />
      <span className="hidden sm:inline">WhatsApp Support</span>
      <span className="sm:hidden">WhatsApp</span>
    </a>
  );
}
