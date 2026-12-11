import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileQuestion } from 'lucide-react';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] theme-transition">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Home</span>
        </Link>
        <ThemeSwitcher compact />
      </div>

      <div className="flex-1 flex items-center justify-center p-6">
        <div
          className="max-w-md w-full p-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-center space-y-4"
          style={{ boxShadow: 'var(--shadow-lg)' }}
        >
          <div className="w-12 h-12 rounded-full mx-auto flex items-center justify-center bg-[var(--accent-soft)] text-[var(--primary)]">
            <FileQuestion className="w-6 h-6" />
          </div>
          <div className="text-xs font-mono uppercase tracking-widest text-[var(--text-muted)]">
            HTTP 404
          </div>
          <h1 className="text-2xl font-display font-bold text-[var(--text)]">Page Not Found</h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            The page you requested does not exist or may have been moved. Check the URL or return to the homepage.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-[var(--radius)]"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Home</span>
            </Link>
            <Link
              to="/services"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--card-hover)]"
            >
              <span>Browse Services</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
