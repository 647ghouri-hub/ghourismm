import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Coins } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAppState } from '../../context/AppStateContext';
import {
  getCurrencyDefinition,
  getCurrencyRateFromUsd,
  SUPPORTED_CURRENCIES,
} from '../../utils/currency';

interface CurrencySwitcherProps {
  compact?: boolean;
}

export function CurrencySwitcher({ compact = false }: CurrencySwitcherProps) {
  const { displayCurrency, setDisplayCurrency, siteSettings } = useAppState();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeDef = getCurrencyDefinition(displayCurrency);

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
        aria-label={`Switch currency (current: ${activeDef.code})`}
        data-testid="currency-switcher-btn"
        className="theme-transition inline-flex items-center gap-1.5 px-2.5 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[var(--card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Coins className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
        <span className="font-mono text-xs font-semibold">{activeDef.code}</span>
        {!compact && (
          <span className="hidden sm:inline text-xs text-[var(--text-muted)]">
            ({activeDef.symbol.trim()})
          </span>
        )}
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
            aria-label="Currency options"
            className="absolute right-0 mt-2 w-60 p-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] z-50"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="px-2.5 py-1.5 text-xs font-semibold text-[var(--text-muted)]">
              Display Currency
            </div>
            <div className="space-y-0.5">
              {SUPPORTED_CURRENCIES.map((cur) => {
                const active = cur.code === activeDef.code;
                const rate = getCurrencyRateFromUsd(cur.code, siteSettings.currencyRates);
                return (
                  <button
                    key={cur.code}
                    type="button"
                    role="option"
                    aria-selected={active}
                    data-testid={`currency-option-${cur.code}`}
                    onClick={() => {
                      setDisplayCurrency(cur.code);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left rounded-[calc(var(--radius)-4px)] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--text)]'
                        : 'text-[var(--text)] hover:bg-[var(--card-hover)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-8 text-center font-mono text-xs font-bold px-1 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] shrink-0">
                        {cur.symbol.trim()}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight">
                          {cur.code} · {cur.name}
                        </div>
                        <div className="text-[10.5px] font-mono text-[var(--text-muted)]">
                          1 USD = {cur.symbol}
                          {rate}
                        </div>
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
