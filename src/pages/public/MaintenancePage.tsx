import React from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Wrench, Zap } from 'lucide-react';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';
import { useAppState } from '../../context/AppStateContext';

export function MaintenancePage() {
  const { siteSettings, isAuthenticated, logoutUser } = useAppState();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] theme-transition">
      <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="inline-flex items-center gap-2.5 text-base font-bold text-[var(--text)]">
          {siteSettings.logoUrl ? (
            <img
              src={siteSettings.logoUrl}
              alt={siteSettings.siteName}
              className="w-8 h-8 rounded-[calc(var(--radius)-2px)] object-cover border border-[var(--border)]"
            />
          ) : (
            <span
              className="w-8 h-8 rounded-[calc(var(--radius)-2px)] flex items-center justify-center"
              style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
            >
              <Zap className="w-4 h-4" />
            </span>
          )}
          <span className="font-display">{siteSettings.siteName}</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitcher compact />
          {isAuthenticated && (
            <button
              type="button"
              onClick={() => logoutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div
          className="max-w-lg w-full p-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-center space-y-5"
          style={{ boxShadow: 'var(--shadow-lg)' }}
        >
          <div
            className="w-14 h-14 rounded-full mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
          >
            <Wrench className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
              Scheduled Maintenance
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">
              {siteSettings.siteName} is upgrading
            </h1>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              {siteSettings.maintenanceMessage ||
                'We are performing scheduled maintenance to improve fulfillment speed and reliability. Please check back shortly.'}
            </p>
          </div>

          <div className="p-4 rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-muted)] space-y-1">
            <div>Need urgent assistance?</div>
            <a
              href={`mailto:${siteSettings.supportEmail}`}
              className="font-semibold text-[var(--primary)] hover:underline"
            >
              {siteSettings.supportEmail}
            </a>
          </div>

          {!isAuthenticated && (
            <div className="pt-1">
              <Link
                to="/login"
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] underline"
              >
                Account Sign In
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
