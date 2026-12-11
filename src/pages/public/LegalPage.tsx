import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText } from 'lucide-react';
import { SafeRichText } from '../../components/ui/SafeRichText';
import { useAppState } from '../../context/AppStateContext';

export function LegalPage({ type }: { type: 'terms' | 'privacy' | 'refund' }) {
  const { legalPages, siteSettings } = useAppState();

  const title =
    type === 'terms'
      ? legalPages.termsTitle
      : type === 'privacy'
        ? legalPages.privacyTitle
        : legalPages.refundTitle;

  const content =
    type === 'terms'
      ? legalPages.termsContent
      : type === 'privacy'
        ? legalPages.privacyContent
        : legalPages.refundContent;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>
        <div className="flex items-center gap-3 text-xs font-medium text-[var(--text-muted)]">
          <Link to="/terms" className={type === 'terms' ? 'text-[var(--primary)] font-semibold' : 'hover:text-[var(--text)]'}>
            Terms
          </Link>
          <span>·</span>
          <Link to="/privacy" className={type === 'privacy' ? 'text-[var(--primary)] font-semibold' : 'hover:text-[var(--text)]'}>
            Privacy
          </Link>
          <span>·</span>
          <Link to="/refund-policy" className={type === 'refund' ? 'text-[var(--primary)] font-semibold' : 'hover:text-[var(--text)]'}>
            Refund Policy
          </Link>
        </div>
      </div>

      <article
        className="p-6 sm:p-10 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-6"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <header className="pb-5 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] mb-2">
              <FileText className="w-4 h-4" />
              <span>{siteSettings.siteName} Policy Documentation</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">{title}</h1>
            {legalPages.updatedAt && (
              <p className="text-xs text-[var(--text-muted)] mt-1">Last updated: {legalPages.updatedAt}</p>
            )}
          </div>
        </header>

        <SafeRichText content={content} />
      </article>
    </div>
  );
}
