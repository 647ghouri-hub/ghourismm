import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Clock,
  Code2,
  Eye,
  FileText,
  Globe2,
  GripVertical,
  History,
  LayoutTemplate,
  Loader2,
  Mail,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import { RichTextEditor } from '../../components/ui/RichTextEditor';
import { SafeRichText } from '../../components/ui/SafeRichText';
import { useAppState } from '../../context/AppStateContext';
import type {
  EmailTemplateItem,
  EmailTemplatesConfig,
  LandingCmsConfig,
  LegalPagesConfig,
} from '../../types/smm';
import { reorderArrayItems } from '../../utils/rbac';
import { interpolateEmailTemplate } from '../../utils/richTextParser';

const FEATURE_ICONS = ['Zap', 'ShieldCheck', 'Code2', 'BarChart3', 'Clock', 'Globe2', 'Activity'] as const;

function FeaturePreviewIcon({ name }: { name: string }) {
  switch (name) {
    case 'ShieldCheck':
      return <ShieldCheck className="w-4 h-4" />;
    case 'Code2':
      return <Code2 className="w-4 h-4" />;
    case 'BarChart3':
      return <BarChart3 className="w-4 h-4" />;
    case 'Clock':
      return <Clock className="w-4 h-4" />;
    case 'Globe2':
      return <Globe2 className="w-4 h-4" />;
    case 'Activity':
      return <Activity className="w-4 h-4" />;
    default:
      return <Zap className="w-4 h-4" />;
  }
}

type CmsTab = 'landing' | 'history' | 'legal' | 'emails';

export function AdminCmsPage() {
  const {
    siteSettings,
    cmsConfig,
    cmsRevisions,
    legalPages,
    emailTemplates,
    saveCmsConfig,
    revertCmsRevision,
    saveLegalPages,
    saveEmailTemplates,
  } = useAppState();

  const [tab, setTab] = useState<CmsTab>('landing');
  const [showMobilePreview, setShowMobilePreview] = useState(false);

  // Draft CMS state
  const [draftCms, setDraftCms] = useState<LandingCmsConfig>(cmsConfig);
  const [saveSummary, setSaveSummary] = useState('');
  const [savingCms, setSavingCms] = useState(false);
  const [dragState, setDragState] = useState<{ section: 'features' | 'testimonials' | 'faqs'; index: number } | null>(null);

  // Legal state
  const [draftLegal, setDraftLegal] = useState<LegalPagesConfig>(legalPages);
  const [savingLegal, setSavingLegal] = useState(false);

  // Email templates state
  const [draftEmails, setDraftEmails] = useState<EmailTemplatesConfig>(emailTemplates);
  const [activeEmailKey, setActiveEmailKey] = useState<EmailTemplateItem['id']>('welcome');
  const [savingEmails, setSavingEmails] = useState(false);

  const [revertingId, setRevertingId] = useState<string | null>(null);

  useEffect(() => {
    setDraftCms(cmsConfig);
  }, [cmsConfig]);

  useEffect(() => {
    setDraftLegal(legalPages);
  }, [legalPages]);

  useEffect(() => {
    setDraftEmails(emailTemplates);
  }, [emailTemplates]);

  const handlePublishCms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCms(true);
    const ok = await saveCmsConfig(draftCms, saveSummary.trim() || 'Landing page CMS update');
    setSavingCms(false);
    if (ok) setSaveSummary('');
  };

  const handleSaveLegal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLegal(true);
    await saveLegalPages(draftLegal);
    setSavingLegal(false);
  };

  const handleSaveEmails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmails(true);
    await saveEmailTemplates(draftEmails);
    setSavingEmails(false);
  };

  const handleRevert = async (revId: string) => {
    setRevertingId(revId);
    await revertCmsRevision(revId);
    setRevertingId(null);
  };

  const handleDropReorder = (section: 'features' | 'testimonials' | 'faqs', targetIdx: number) => {
    if (!dragState || dragState.section !== section) return;
    setDraftCms((prev) => ({
      ...prev,
      [section]: reorderArrayItems(prev[section] as unknown[], dragState.index, targetIdx),
    }));
    setDragState(null);
  };

  const activeTemplate = draftEmails[activeEmailKey];
  const sampleEmailVars: Record<string, string | number> = {
    siteName: siteSettings.siteName,
    name: 'Alex Morgan',
    email: 'alex@agency.co',
    orderId: '48291',
    serviceName: 'Instagram High-Retention Followers [30D Refill]',
    quantity: '5,000',
    charge: `${siteSettings.currencySymbol || '$'}12.00`,
    link: 'https://instagram.com/northstar.studio',
    referenceId: 'WISE-8819204',
    amount: `${siteSettings.currencySymbol || '$'}100.00`,
    balanceAfter: `${siteSettings.currencySymbol || '$'}242.80`,
    invitedBy: '647ghouri@gmail.com',
  };

  return (
    <div className="space-y-5">
      {/* Top Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'landing', label: 'Landing Page CMS', icon: LayoutTemplate },
              { id: 'history', label: `Version History (${cmsRevisions.length})`, icon: History },
              { id: 'legal', label: 'Legal Pages', icon: FileText },
              { id: 'emails', label: 'Email Templates', icon: Mail },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'landing' && (
          <button
            type="button"
            onClick={() => setShowMobilePreview((v) => !v)}
            className="xl:hidden inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>{showMobilePreview ? 'Show Editor' : 'Show Live Preview'}</span>
          </button>
        )}
      </div>

      {/* TAB 1: LANDING CMS + SPLIT-SCREEN LIVE PREVIEW */}
      {tab === 'landing' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Editor Column */}
          <form
            onSubmit={handlePublishCms}
            className={`xl:col-span-7 space-y-5 ${showMobilePreview ? 'hidden xl:block' : 'block'}`}
          >
            {/* Publish Sticky Bar */}
            <div
              className="p-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col sm:flex-row sm:items-center gap-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <input
                type="text"
                value={saveSummary}
                onChange={(e) => setSaveSummary(e.target.value)}
                placeholder="Revision note (e.g. Updated hero CTA & Q4 stats)"
                aria-label="CMS revision note"
                className="flex-1 px-3 py-2 text-xs rounded-[calc(var(--radius)-2px)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
              <button
                type="submit"
                disabled={savingCms}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[calc(var(--radius)-2px)] cursor-pointer disabled:opacity-60 shrink-0"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
              >
                {savingCms ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{savingCms ? 'Publishing...' : 'Publish Live CMS'}</span>
              </button>
            </div>

            {/* Announcement & Hero */}
            <section
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3.5"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <h3 className="text-sm font-semibold text-[var(--text)]">Announcement & Hero Section</h3>

              <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftCms.announcementEnabled}
                  onChange={(e) => setDraftCms((p) => ({ ...p, announcementEnabled: e.target.checked }))}
                  className="w-4 h-4 accent-[var(--primary)]"
                />
                <span>Show top announcement banner</span>
              </label>

              <input
                type="text"
                value={draftCms.announcementText}
                onChange={(e) => setDraftCms((p) => ({ ...p, announcementText: e.target.value }))}
                placeholder="Top announcement text..."
                aria-label="Announcement text"
                className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">Hero Eyebrow</label>
                  <input
                    type="text"
                    value={draftCms.heroEyebrow}
                    onChange={(e) => setDraftCms((p) => ({ ...p, heroEyebrow: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">Hero Highlight Phrase</label>
                  <input
                    type="text"
                    value={draftCms.heroHighlight}
                    onChange={(e) => setDraftCms((p) => ({ ...p, heroHighlight: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">Hero Headline</label>
                <input
                  type="text"
                  value={draftCms.heroHeadline}
                  onChange={(e) => setDraftCms((p) => ({ ...p, heroHeadline: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">Hero Subheadline</label>
                <textarea
                  rows={2}
                  value={draftCms.heroSubtext}
                  onChange={(e) => setDraftCms((p) => ({ ...p, heroSubtext: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">Primary CTA</label>
                  <input
                    type="text"
                    value={draftCms.heroPrimaryCta}
                    onChange={(e) => setDraftCms((p) => ({ ...p, heroPrimaryCta: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">Secondary CTA</label>
                  <input
                    type="text"
                    value={draftCms.heroSecondaryCta}
                    onChange={(e) => setDraftCms((p) => ({ ...p, heroSecondaryCta: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Trust Badges (comma-separated)
                </label>
                <input
                  type="text"
                  value={draftCms.heroTrustBadges.join(', ')}
                  onChange={(e) =>
                    setDraftCms((p) => ({
                      ...p,
                      heroTrustBadges: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>
            </section>

            {/* Stats Counters */}
            <section
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <h3 className="text-sm font-semibold text-[var(--text)]">Animated Stats Counters</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {draftCms.stats.map((stat, idx) => (
                  <div
                    key={stat.id}
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] space-y-2"
                  >
                    <input
                      type="text"
                      value={stat.label}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          stats: p.stats.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s)),
                        }))
                      }
                      placeholder="Label"
                      className="w-full px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        value={stat.prefix || ''}
                        onChange={(e) =>
                          setDraftCms((p) => ({
                            ...p,
                            stats: p.stats.map((s, i) => (i === idx ? { ...s, prefix: e.target.value } : s)),
                          }))
                        }
                        placeholder="Prefix"
                        className="px-2 py-1 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                      />
                      <input
                        type="number"
                        value={stat.value}
                        onChange={(e) =>
                          setDraftCms((p) => ({
                            ...p,
                            stats: p.stats.map((s, i) =>
                              i === idx ? { ...s, value: Number(e.target.value) || 0 } : s
                            ),
                          }))
                        }
                        placeholder="Value"
                        className="px-2 py-1 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                      />
                      <input
                        type="text"
                        value={stat.suffix}
                        onChange={(e) =>
                          setDraftCms((p) => ({
                            ...p,
                            stats: p.stats.map((s, i) => (i === idx ? { ...s, suffix: e.target.value } : s)),
                          }))
                        }
                        placeholder="Suffix"
                        className="px-2 py-1 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Features (Drag & Drop Reorder) */}
            <section
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text)]">Features Grid (Drag to Reorder)</h3>
                  <p className="text-[11px] text-[var(--text-muted)]">Drag rows or use arrows to change display order.</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDraftCms((p) => ({
                      ...p,
                      features: [
                        ...p.features,
                        {
                          id: `feat_${Date.now()}`,
                          title: 'New Platform Capability',
                          description: 'Describe why resellers rely on this workflow.',
                          icon: 'Zap',
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>Add Feature</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={draftCms.featuresEyebrow}
                  onChange={(e) => setDraftCms((p) => ({ ...p, featuresEyebrow: e.target.value }))}
                  placeholder="Section Eyebrow"
                  className="px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={draftCms.featuresHeadline}
                  onChange={(e) => setDraftCms((p) => ({ ...p, featuresHeadline: e.target.value }))}
                  placeholder="Section Headline"
                  className="px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>

              <div className="space-y-2">
                {draftCms.features.map((feat, idx) => (
                  <div
                    key={feat.id}
                    draggable
                    onDragStart={() => setDragState({ section: 'features', index: idx })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropReorder('features', idx)}
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <GripVertical className="w-4 h-4 text-[var(--text-muted)] cursor-grab shrink-0" />
                        <select
                          value={feat.icon}
                          onChange={(e) =>
                            setDraftCms((p) => ({
                              ...p,
                              features: p.features.map((f, i) =>
                                i === idx ? { ...f, icon: e.target.value } : f
                              ),
                            }))
                          }
                          aria-label={`Icon for feature ${idx + 1}`}
                          className="px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                        >
                          {FEATURE_ICONS.map((ic) => (
                            <option key={ic} value={ic}>
                              {ic}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              features: reorderArrayItems(p.features, idx, idx - 1),
                            }))
                          }
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              features: reorderArrayItems(p.features, idx, idx + 1),
                            }))
                          }
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              features: p.features.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1 text-[var(--danger-text)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={feat.title}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          features: p.features.map((f, i) =>
                            i === idx ? { ...f, title: e.target.value } : f
                          ),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-semibold rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                    <textarea
                      rows={2}
                      value={feat.description}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          features: p.features.map((f, i) =>
                            i === idx ? { ...f, description: e.target.value } : f
                          ),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* 3-Step How It Works */}
            <section
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <h3 className="text-sm font-semibold text-[var(--text)]">How It Works Steps</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={draftCms.howItWorksHeadline}
                  onChange={(e) => setDraftCms((p) => ({ ...p, howItWorksHeadline: e.target.value }))}
                  placeholder="Section Headline"
                  className="px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
                <input
                  type="text"
                  value={draftCms.howItWorksSubtext}
                  onChange={(e) => setDraftCms((p) => ({ ...p, howItWorksSubtext: e.target.value }))}
                  placeholder="Section Subtext"
                  className="px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>
              <div className="space-y-2">
                {draftCms.steps.map((st, idx) => (
                  <div
                    key={st.id}
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] grid grid-cols-1 sm:grid-cols-12 gap-2"
                  >
                    <input
                      type="text"
                      value={st.step}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          steps: p.steps.map((x, i) => (i === idx ? { ...x, step: e.target.value } : x)),
                        }))
                      }
                      className="sm:col-span-2 px-2 py-1 text-xs font-mono rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={st.title}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          steps: p.steps.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                        }))
                      }
                      className="sm:col-span-10 px-2.5 py-1 text-xs font-semibold rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                    <textarea
                      rows={2}
                      value={st.description}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          steps: p.steps.map((x, i) =>
                            i === idx ? { ...x, description: e.target.value } : x
                          ),
                        }))
                      }
                      className="sm:col-span-12 px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Testimonials (Drag & Drop Reorder) */}
            <section
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">Testimonials (Drag to Reorder)</h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftCms((p) => ({
                      ...p,
                      testimonials: [
                        ...p.testimonials,
                        {
                          id: `test_${Date.now()}`,
                          name: 'Jordan Lee',
                          role: 'Agency Partner',
                          company: 'ScaleMedia',
                          metric: '99.4% delivery rate',
                          quote: 'Consistent fulfillment velocity and instant ledger refunds.',
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>Add Testimonial</span>
                </button>
              </div>
              <div className="space-y-2">
                {draftCms.testimonials.map((t, idx) => (
                  <div
                    key={t.id}
                    draggable
                    onDragStart={() => setDragState({ section: 'testimonials', index: idx })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropReorder('testimonials', idx)}
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                        <GripVertical className="w-4 h-4 text-[var(--text-muted)] cursor-grab" />
                        <span>{t.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              testimonials: reorderArrayItems(p.testimonials, idx, idx - 1),
                            }))
                          }
                          className="p-1 text-[var(--text-muted)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              testimonials: reorderArrayItems(p.testimonials, idx, idx + 1),
                            }))
                          }
                          className="p-1 text-[var(--text-muted)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              testimonials: p.testimonials.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1 text-[var(--danger-text)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={t.name}
                        onChange={(e) =>
                          setDraftCms((p) => ({
                            ...p,
                            testimonials: p.testimonials.map((x, i) =>
                              i === idx ? { ...x, name: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Name"
                        className="px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                      />
                      <input
                        type="text"
                        value={t.role}
                        onChange={(e) =>
                          setDraftCms((p) => ({
                            ...p,
                            testimonials: p.testimonials.map((x, i) =>
                              i === idx ? { ...x, role: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Role"
                        className="px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                      />
                      <input
                        type="text"
                        value={t.company}
                        onChange={(e) =>
                          setDraftCms((p) => ({
                            ...p,
                            testimonials: p.testimonials.map((x, i) =>
                              i === idx ? { ...x, company: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Company"
                        className="px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                      />
                      <input
                        type="text"
                        value={t.metric}
                        onChange={(e) =>
                          setDraftCms((p) => ({
                            ...p,
                            testimonials: p.testimonials.map((x, i) =>
                              i === idx ? { ...x, metric: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Metric"
                        className="px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={t.quote}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          testimonials: p.testimonials.map((x, i) =>
                            i === idx ? { ...x, quote: e.target.value } : x
                          ),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* FAQs (Drag & Drop Reorder) */}
            <section
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">FAQ Accordion (Drag to Reorder)</h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftCms((p) => ({
                      ...p,
                      faqs: [
                        ...p.faqs,
                        {
                          id: `faq_${Date.now()}`,
                          question: 'New frequently asked question?',
                          answer: 'Clear explanation for agency and reseller users.',
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>Add FAQ</span>
                </button>
              </div>
              <div className="space-y-2">
                {draftCms.faqs.map((faq, idx) => (
                  <div
                    key={faq.id}
                    draggable
                    onDragStart={() => setDragState({ section: 'faqs', index: idx })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropReorder('faqs', idx)}
                    className="p-3 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1">
                        <GripVertical className="w-4 h-4 text-[var(--text-muted)] cursor-grab shrink-0" />
                        <input
                          type="text"
                          value={faq.question}
                          onChange={(e) =>
                            setDraftCms((p) => ({
                              ...p,
                              faqs: p.faqs.map((f, i) =>
                                i === idx ? { ...f, question: e.target.value } : f
                              ),
                            }))
                          }
                          className="w-full px-2.5 py-1 text-xs font-semibold rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                        />
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              faqs: reorderArrayItems(p.faqs, idx, idx - 1),
                            }))
                          }
                          className="p-1 text-[var(--text-muted)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              faqs: reorderArrayItems(p.faqs, idx, idx + 1),
                            }))
                          }
                          className="p-1 text-[var(--text-muted)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCms((p) => ({
                              ...p,
                              faqs: p.faqs.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1 text-[var(--danger-text)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={faq.answer}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          faqs: p.faqs.map((f, i) => (i === idx ? { ...f, answer: e.target.value } : f)),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Footer & Social Links */}
            <section
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <h3 className="text-sm font-semibold text-[var(--text)]">Footer & Social Links</h3>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">Footer Tagline</label>
                <input
                  type="text"
                  value={draftCms.footerTagline}
                  onChange={(e) => setDraftCms((p) => ({ ...p, footerTagline: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text)]">Footer Links</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftCms((p) => ({
                        ...p,
                        footerLinks: [...p.footerLinks, { id: `fl_${Date.now()}`, label: 'Link', href: '/services' }],
                      }))
                    }
                    className="text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    + Add Link
                  </button>
                </div>
                {draftCms.footerLinks.map((fl, idx) => (
                  <div key={fl.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={fl.label}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          footerLinks: p.footerLinks.map((x, i) =>
                            i === idx ? { ...x, label: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="Label"
                      className="col-span-5 px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={fl.href}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          footerLinks: p.footerLinks.map((x, i) =>
                            i === idx ? { ...x, href: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="/terms or https://..."
                      className="col-span-6 px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraftCms((p) => ({
                          ...p,
                          footerLinks: p.footerLinks.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 p-1 text-[var(--danger-text)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--border)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text)]">Social Links</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftCms((p) => ({
                        ...p,
                        socialLinks: [
                          ...p.socialLinks,
                          { id: `soc_${Date.now()}`, platform: 'Instagram', url: 'https://instagram.com' },
                        ],
                      }))
                    }
                    className="text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    + Add Social
                  </button>
                </div>
                {draftCms.socialLinks.map((soc, idx) => (
                  <div key={soc.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={soc.platform}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          socialLinks: p.socialLinks.map((x, i) =>
                            i === idx ? { ...x, platform: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="Platform"
                      className="col-span-4 px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                    />
                    <input
                      type="url"
                      value={soc.url}
                      onChange={(e) =>
                        setDraftCms((p) => ({
                          ...p,
                          socialLinks: p.socialLinks.map((x, i) =>
                            i === idx ? { ...x, url: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="https://..."
                      className="col-span-7 px-2.5 py-1.5 text-xs font-mono rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraftCms((p) => ({
                          ...p,
                          socialLinks: p.socialLinks.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 p-1 text-[var(--danger-text)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </form>

          {/* Right Live Split-Screen Preview */}
          <div
            className={`xl:col-span-5 xl:sticky xl:top-20 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden ${
              showMobilePreview ? 'block' : 'hidden xl:block'
            }`}
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="px-4 py-2.5 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text)] inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>Live Storefront Preview</span>
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">{siteSettings.siteName}</span>
            </div>

            <div className="max-h-[78vh] overflow-y-auto bg-[var(--bg)] text-[var(--text)] text-xs">
              {draftCms.announcementEnabled && draftCms.announcementText && (
                <div
                  className="px-3 py-1.5 text-center text-[11px] font-medium border-b border-[var(--border)]"
                  style={{ background: 'var(--accent-soft)', color: 'var(--primary)' }}
                >
                  {draftCms.announcementText}
                </div>
              )}

              {/* Preview Hero */}
              <div className="p-5 border-b border-[var(--border)] space-y-3">
                <div className="text-[11px] font-semibold text-[var(--primary)]">{draftCms.heroEyebrow}</div>
                <div className="text-xl font-display font-extrabold leading-tight text-[var(--text)]">
                  {draftCms.heroHeadline}{' '}
                  <span className="text-[var(--primary)]">{draftCms.heroHighlight}</span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{draftCms.heroSubtext}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <span
                    className="px-3 py-1.5 rounded-[var(--radius)] text-[11px] font-semibold"
                    style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
                  >
                    {draftCms.heroPrimaryCta}
                  </span>
                  <span className="px-3 py-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[11px] font-semibold">
                    {draftCms.heroSecondaryCta}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 pt-2 text-[11px] text-[var(--text-muted)]">
                  {draftCms.heroTrustBadges.map((b) => (
                    <span key={b}>✓ {b}</span>
                  ))}
                </div>
              </div>

              {/* Preview Stats */}
              <div className="p-4 border-b border-[var(--border)] bg-[var(--surface)] grid grid-cols-2 gap-3">
                {draftCms.stats.map((s) => (
                  <div key={s.id}>
                    <div className="text-base font-display font-bold text-[var(--text)]">
                      {s.prefix || ''}
                      {s.value.toLocaleString()}
                      {s.suffix}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{s.label}</div>
                  </div>
                ))}
              </div>

              {/* Preview Features */}
              <div className="p-4 border-b border-[var(--border)] space-y-2.5">
                <div className="text-[11px] font-semibold text-[var(--primary)]">{draftCms.featuresEyebrow}</div>
                <div className="text-sm font-bold text-[var(--text)]">{draftCms.featuresHeadline}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {draftCms.features.map((f) => (
                    <div key={f.id} className="p-2.5 rounded border border-[var(--border)] bg-[var(--card)]">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                        <span className="text-[var(--primary)]">
                          <FeaturePreviewIcon name={f.icon} />
                        </span>
                        <span className="truncate">{f.title}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-1 line-clamp-2">{f.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Preview Steps & Footer */}
              <div className="p-4 bg-[var(--surface)] space-y-3">
                <div className="text-xs font-bold text-[var(--text)]">{draftCms.howItWorksHeadline}</div>
                <div className="grid grid-cols-3 gap-2">
                  {draftCms.steps.map((st) => (
                    <div key={st.id} className="p-2 rounded border border-[var(--border)] bg-[var(--card)]">
                      <div className="font-mono text-[10px] font-bold text-[var(--primary)]">{st.step}</div>
                      <div className="font-semibold text-[11px] truncate">{st.title}</div>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-[var(--border)] text-[11px] text-[var(--text-muted)]">
                  <div>{draftCms.footerTagline}</div>
                  <div className="flex flex-wrap gap-2 mt-1 text-[var(--primary)]">
                    {draftCms.footerLinks.map((fl) => (
                      <span key={fl.id}>{fl.label}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VERSION HISTORY (UNDO / REVERT) */}
      {tab === 'history' && (
        <div
          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div className="px-5 py-4 border-b border-[var(--border)]">
            <h3 className="text-base font-semibold text-[var(--text)]">CMS Revision History (One-Click Undo)</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Every time you publish Landing CMS edits, the previous snapshot is automatically saved so you can revert safely.
            </p>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {cmsRevisions.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[var(--text-muted)]">
                No prior CMS snapshots saved yet. Publish changes from the Landing Page CMS tab to create your first checkpoint.
              </div>
            ) : (
              cmsRevisions.map((rev) => (
                <div key={rev.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-semibold text-[var(--text)]">{rev.summary}</div>
                    <div className="text-xs font-mono text-[var(--text-muted)]">
                      Saved {rev.createdAt || '—'} by {rev.actorEmail || 'admin'}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] truncate">
                      Hero: “{rev.snapshot.heroHeadline} {rev.snapshot.heroHighlight}”
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={revertingId === rev.id}
                    onClick={() => handleRevert(rev.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-50"
                  >
                    {revertingId === rev.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5 text-[var(--primary)]" />
                    )}
                    <span>Revert to This Version</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: LEGAL PAGES */}
      {tab === 'legal' && (
        <form onSubmit={handleSaveLegal} className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[var(--text)]">Public Legal Policies</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Published live at <code className="font-mono">/terms</code>, <code className="font-mono">/privacy</code>, and{' '}
                <code className="font-mono">/refund-policy</code>. Rendered cleanly without raw HTML injection.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingLegal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {savingLegal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savingLegal ? 'Saving...' : 'Save Legal Pages'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6">
            <div
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <input
                type="text"
                value={draftLegal.termsTitle}
                onChange={(e) => setDraftLegal((p) => ({ ...p, termsTitle: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
              <RichTextEditor
                id="legal-terms"
                label="Terms of Service (/terms)"
                value={draftLegal.termsContent}
                onChange={(v) => setDraftLegal((p) => ({ ...p, termsContent: v }))}
                rows={8}
              />
            </div>

            <div
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <input
                type="text"
                value={draftLegal.privacyTitle}
                onChange={(e) => setDraftLegal((p) => ({ ...p, privacyTitle: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
              <RichTextEditor
                id="legal-privacy"
                label="Privacy Policy (/privacy)"
                value={draftLegal.privacyContent}
                onChange={(v) => setDraftLegal((p) => ({ ...p, privacyContent: v }))}
                rows={8}
              />
            </div>

            <div
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-3"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <input
                type="text"
                value={draftLegal.refundTitle}
                onChange={(e) => setDraftLegal((p) => ({ ...p, refundTitle: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
              <RichTextEditor
                id="legal-refund"
                label="Refund & Refill Policy (/refund-policy)"
                value={draftLegal.refundContent}
                onChange={(v) => setDraftLegal((p) => ({ ...p, refundContent: v }))}
                rows={8}
              />
            </div>
          </div>
        </form>
      )}

      {/* TAB 4: EMAIL TEMPLATES */}
      {tab === 'emails' && (
        <form onSubmit={handleSaveEmails} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-2">
            {(
              [
                ['welcome', 'Welcome Email'],
                ['orderReceipt', 'Order Confirmation'],
                ['depositApproved', 'Deposit Approved'],
                ['adminInvite', 'Admin Team Invite'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveEmailKey(key)}
                className={`w-full text-left p-4 rounded-[var(--radius)] border transition-colors cursor-pointer ${
                  activeEmailKey === key
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)]'
                }`}
              >
                <div className="text-sm font-semibold text-[var(--text)]">{label}</div>
                <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {draftEmails[key].subject}
                </div>
              </button>
            ))}

            <button
              type="submit"
              disabled={savingEmails}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {savingEmails ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{savingEmails ? 'Saving Templates...' : 'Save All Email Templates'}</span>
            </button>
          </div>

          <div
            className="lg:col-span-8 p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
            style={{ boxShadow: 'var(--shadow)' }}
          >
            <div>
              <label htmlFor="email-subj" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Subject Line ({activeTemplate.name})
              </label>
              <input
                id="email-subj"
                type="text"
                value={activeTemplate.subject}
                onChange={(e) =>
                  setDraftEmails((p) => ({
                    ...p,
                    [activeEmailKey]: { ...p[activeEmailKey], subject: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span>Variables:</span>
              {['{{siteName}}', '{{name}}', '{{email}}', '{{orderId}}', '{{amount}}', '{{referenceId}}'].map(
                (token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() =>
                      setDraftEmails((p) => ({
                        ...p,
                        [activeEmailKey]: {
                          ...p[activeEmailKey],
                          body: `${p[activeEmailKey].body} ${token}`,
                        },
                      }))
                    }
                    className="px-2 py-0.5 font-mono rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--primary)] cursor-pointer"
                  >
                    {token}
                  </button>
                )
              )}
            </div>

            <RichTextEditor
              id="email-body"
              label="Email Body"
              value={activeTemplate.body}
              onChange={(v) =>
                setDraftEmails((p) => ({
                  ...p,
                  [activeEmailKey]: { ...p[activeEmailKey], body: v },
                }))
              }
              rows={8}
            />

            <div className="p-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Interpolated Preview
              </div>
              <div className="text-sm font-semibold text-[var(--text)] pb-2 border-b border-[var(--border)]">
                Subject: {interpolateEmailTemplate(activeTemplate.subject, sampleEmailVars)}
              </div>
              <SafeRichText content={interpolateEmailTemplate(activeTemplate.body, sampleEmailVars)} />
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
