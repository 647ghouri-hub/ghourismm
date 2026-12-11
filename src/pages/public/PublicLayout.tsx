import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Megaphone, Menu, X, Zap } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';
import { CurrencySwitcher } from '../../components/ui/CurrencySwitcher';
import { FloatingWhatsAppButton, WhatsAppIcon } from '../../components/ui/WhatsAppButton';
import { buildWhatsAppHref } from '../../utils/currency';
import { sanitizeHref } from '../../utils/rbac';
import { useAppState } from '../../context/AppStateContext';

export function PublicLayout() {
  const { siteSettings, cmsConfig, isAuthenticated } = useAppState();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleAnchor = (hash: string) => {
    setMobileMenuOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => {
        const el = document.getElementById(hash);
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    } else {
      const el = document.getElementById(hash);
      el?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const bannerText = cmsConfig.announcementEnabled
    ? (cmsConfig.announcementText || siteSettings.announcement).trim()
    : '';

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] theme-transition">
      {bannerText && (
        <div
          className="px-4 py-2 text-center text-xs font-medium flex items-center justify-center gap-2 border-b border-[var(--border)]"
          style={{ background: 'var(--accent-soft)', color: 'var(--primary)' }}
        >
          <Megaphone className="w-3.5 h-3.5 shrink-0" />
          <span>{bannerText}</span>
        </div>
      )}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/92 backdrop-blur-md theme-transition">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className="inline-flex items-center gap-2 sm:gap-2.5 text-base sm:text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded-md"
          >
            {siteSettings.logoUrl ? (
              <img
                src={siteSettings.logoUrl}
                alt={siteSettings.siteName}
                className="w-8 h-8 rounded-[calc(var(--radius)-2px)] object-cover shrink-0 border border-[var(--border)]"
              />
            ) : (
              <span
                className="w-8 h-8 rounded-[calc(var(--radius)-2px)] flex items-center justify-center shrink-0"
                style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
              >
                <Zap className="w-4 h-4" />
              </span>
            )}
            <span className="font-display">{siteSettings.siteName}</span>
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--text-muted)]">
            <Link
              to="/services"
              className={`hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 ${
                location.pathname === '/services' ? 'text-[var(--text)] font-semibold' : ''
              }`}
            >
              Services
            </Link>
            <button
              type="button"
              onClick={() => handleAnchor('features')}
              className="hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => handleAnchor('rates')}
              className="hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => handleAnchor('faq')}
              className="hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              FAQ
            </button>
          </nav>

          {/* Zone 3: Currency + Theme Switcher + Primary CTA */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <CurrencySwitcher compact />
            <ThemeSwitcher compact />
            {!isAuthenticated && (
              <Link
                to="/login"
                className="hidden sm:inline-flex items-center px-3.5 py-2 text-sm font-medium rounded-[var(--radius)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </Link>
            )}
            <Link
              to="/dashboard"
              className="hidden sm:inline-flex items-center px-4 py-2 text-sm font-semibold rounded-[var(--radius)] transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {isAuthenticated ? 'Dashboard' : 'Open Panel'}
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] overflow-hidden"
            >
              <div className="px-4 py-4 flex flex-col gap-2">
                <Link
                  to="/services"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 rounded-lg text-sm font-medium text-[var(--text)] hover:bg-[var(--card-hover)]"
                >
                  Services Catalog
                </Link>
                <button
                  type="button"
                  onClick={() => handleAnchor('features')}
                  className="px-3 py-2.5 text-left rounded-lg text-sm font-medium text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
                >
                  Features
                </button>
                <button
                  type="button"
                  onClick={() => handleAnchor('rates')}
                  className="px-3 py-2.5 text-left rounded-lg text-sm font-medium text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
                >
                  Pricing & Rates
                </button>
                <button
                  type="button"
                  onClick={() => handleAnchor('faq')}
                  className="px-3 py-2.5 text-left rounded-lg text-sm font-medium text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
                >
                  FAQ
                </button>
                <div className="pt-2 mt-2 border-t border-[var(--border)] flex flex-col gap-2">
                  {!isAuthenticated && (
                    <Link
                      to="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="px-4 py-2.5 text-center rounded-[var(--radius)] border border-[var(--border)] text-sm font-medium text-[var(--text)]"
                    >
                      Sign In
                    </Link>
                  )}
                  <Link
                    to={isAuthenticated ? '/dashboard' : '/signup'}
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-4 py-2.5 text-center rounded-[var(--radius)] text-sm font-semibold"
                    style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                  >
                    {isAuthenticated ? 'Open User Dashboard' : 'Create Account'}
                  </Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)] theme-transition">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <Link to="/" className="inline-flex items-center gap-2.5 text-base font-bold text-[var(--text)]">
                {siteSettings.logoUrl ? (
                  <img
                    src={siteSettings.logoUrl}
                    alt={siteSettings.siteName}
                    className="w-7 h-7 rounded-[calc(var(--radius)-4px)] object-cover border border-[var(--border)]"
                  />
                ) : (
                  <span
                    className="w-7 h-7 rounded-[calc(var(--radius)-4px)] flex items-center justify-center"
                    style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
                  >
                    <Zap className="w-3.5 h-3.5" />
                  </span>
                )}
                <span className="font-display">{siteSettings.siteName}</span>
              </Link>
              <p className="mt-3 text-sm text-[var(--text-muted)] leading-relaxed max-w-xs">
                {cmsConfig.footerTagline ||
                  'Automated wholesale social media fulfillment for digital agencies, creator studios, and panel resellers.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <a
                  href={buildWhatsAppHref(siteSettings.whatsappNumber || '+92 341 7444212', 'Assalam-o-Alaikum, I need help with GhouriSmm.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md text-white transition-opacity hover:opacity-95"
                  style={{ backgroundColor: '#25D366' }}
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>{siteSettings.whatsappNumber || '+92 341 7444212'}</span>
                </a>
                {cmsConfig.socialLinks.map((soc) => {
                  const safe = sanitizeHref(soc.url);
                  if (!safe) return null;
                  return (
                    <a
                      key={soc.id}
                      href={safe}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--primary)] transition-colors"
                    >
                      {soc.platform}
                    </a>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[var(--text)] mb-3">Platform</h3>
              <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                <li>
                  <Link to="/services" className="hover:text-[var(--text)] transition-colors">
                    Service Catalog
                  </Link>
                </li>
                <li>
                  <button type="button" onClick={() => handleAnchor('rates')} className="hover:text-[var(--text)] transition-colors cursor-pointer">
                    Rate Preview
                  </button>
                </li>
                <li>
                  <Link to="/dashboard/api" className="hover:text-[var(--text)] transition-colors">
                    Reseller JSON API
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[var(--text)] mb-3">Workspaces</h3>
              <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                <li>
                  <Link to="/dashboard" className="hover:text-[var(--text)] transition-colors">
                    User Dashboard
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard/new-order" className="hover:text-[var(--text)] transition-colors">
                    Place New Order
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard/add-funds" className="hover:text-[var(--text)] transition-colors">
                    Add Wallet Funds
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[var(--text)] mb-3">Account</h3>
              <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                <li>
                  <Link to="/login" className="hover:text-[var(--text)] transition-colors">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/signup" className="hover:text-[var(--text)] transition-colors">
                    Create Account
                  </Link>
                </li>
                <li>
                  <Link to="/forgot-password" className="hover:text-[var(--text)] transition-colors">
                    Reset Password
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-[var(--border)] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
            <p>© 2026 {siteSettings.siteName} Systems. All rights reserved.</p>
            <div className="flex flex-wrap items-center gap-5">
              {(cmsConfig.footerLinks.length > 0
                ? cmsConfig.footerLinks
                : [
                    { id: 'terms', label: 'Terms of Service', href: '/terms' },
                    { id: 'privacy', label: 'Privacy Policy', href: '/privacy' },
                    { id: 'refund', label: 'Refund Policy', href: '/refund-policy' },
                  ]
              ).map((item) => {
                const safe = sanitizeHref(item.href);
                if (!safe) return <span key={item.id}>{item.label}</span>;
                if (safe.startsWith('/')) {
                  return (
                    <Link key={item.id} to={safe} className="hover:text-[var(--text)] transition-colors">
                      {item.label}
                    </Link>
                  );
                }
                return (
                  <a
                    key={item.id}
                    href={safe}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[var(--text)] transition-colors"
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </footer>

      <FloatingWhatsAppButton />
    </div>
  );
}
