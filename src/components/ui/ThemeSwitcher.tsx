import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Palette } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTheme } from '../../context/ThemeContext';

interface ThemeSwitcherProps {
  compact?: boolean;
}

export function ThemeSwitcher({ compact = false }: ThemeSwitcherProps) {
  const { themeId, currentTheme, themes, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Switch theme (current: ${currentTheme.name})`}
        className="theme-transition inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[var(--card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <span className={`${compact ? 'hidden sm:flex' : 'flex'} items-center gap-1`} aria-hidden="true">
          {currentTheme.preview.map((hex, i) => (
            <span
              key={i}
              className="w-2.5 h-2.5 rounded-full border border-black/15"
              style={{ backgroundColor: hex }}
            />
          ))}
        </span>
        {!compact && <span className="hidden sm:inline">{currentTheme.name}</span>}
        {compact && <Palette className="w-4 h-4 text-[var(--text-muted)] sm:hidden" />}
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            role="listbox"
            aria-label="Theme options"
            className="absolute right-0 mt-2 w-64 p-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] z-50"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="px-2.5 py-1.5 text-xs font-semibold text-[var(--text-muted)]">
              Interface Theme
            </div>
            <div className="space-y-0.5">
              {themes.map((t) => {
                const active = t.id === themeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      setTheme(t.id);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-left rounded-[calc(var(--radius)-4px)] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--text)]'
                        : 'text-[var(--text)] hover:bg-[var(--card-hover)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex items-center gap-0.5 p-1 rounded-md border border-[var(--border)] bg-[var(--surface)] shrink-0"
                        aria-hidden="true"
                      >
                        {t.preview.map((hex, idx) => (
                          <span
                            key={idx}
                            className="w-2.5 h-2.5 rounded-full border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium leading-tight truncate">{t.name}</div>
                        <div className="text-xs text-[var(--text-muted)] truncate">{t.tagline}</div>
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-[var(--primary)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
