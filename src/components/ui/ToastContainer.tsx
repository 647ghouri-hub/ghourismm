import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAppState } from '../../context/AppStateContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useAppState();

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[min(380px,calc(100vw-2rem))] pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const iconMap = {
            success: <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--success-text)' }} />,
            info: <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--primary)' }} />,
            warning: <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--warning-text)' }} />,
            error: <XCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--danger-text)' }} />,
          };
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto flex items-start gap-3 p-3.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
              style={{ boxShadow: 'var(--shadow-lg)' }}
            >
              <div className="mt-0.5">{iconMap[toast.type]}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold leading-snug">{toast.title}</p>
                {toast.message && (
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">{toast.message}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
