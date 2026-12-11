export type ThemeId =
  | 'light-clean'
  | 'dark-pro'
  | 'midnight-neon'
  | 'ocean'
  | 'sunset'
  | 'emerald'
  | (string & {});

export interface ThemeTokens {
  background: string;
  surface: string;
  card: string;
  cardHover: string;
  border: string;
  text: string;
  mutedText: string;
  primary: string;
  primaryHover: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  accent: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  successText: string;
  warning: string;
  warningSoft: string;
  warningText: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
  gradient: string;
  gradientText: string;
  meshA: string;
  meshB: string;
  radius: string;
  shadow: string;
  shadowLg: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  isDark: boolean;
  preview: [string, string, string];
  tokens: ThemeTokens;
}

export const DEFAULT_THEME_ID: ThemeId = 'light-clean';
export const THEME_STORAGE_KEY = 'smm_theme';
export const ADMIN_DEFAULT_THEME_STORAGE_KEY = 'smm_default_theme';

export const THEMES: Record<string, ThemeDefinition> = {
  'light-clean': {
    id: 'light-clean',
    name: 'Light Clean',
    tagline: 'Crisp white & soft blue',
    isDark: false,
    preview: ['#f8fafc', '#2563eb', '#0ea5e9'],
    tokens: {
      background: '#f8fafc',
      surface: '#ffffff',
      card: '#ffffff',
      cardHover: '#f1f5f9',
      border: '#e2e8f0',
      text: '#0f172a',
      mutedText: '#475569',
      primary: '#2563eb',
      primaryHover: '#1d4ed8',
      primaryForeground: '#ffffff',
      secondary: '#0369a1',
      secondaryForeground: '#ffffff',
      accent: '#3b82f6',
      accentSoft: 'rgba(37, 99, 235, 0.10)',
      success: '#16a34a',
      successSoft: 'rgba(22, 163, 74, 0.12)',
      successText: '#15803d',
      warning: '#d97706',
      warningSoft: 'rgba(217, 119, 6, 0.12)',
      warningText: '#b45309',
      danger: '#dc2626',
      dangerSoft: 'rgba(220, 38, 38, 0.12)',
      dangerText: '#b91c1c',
      gradient: 'linear-gradient(135deg, #2563eb 0%, #0284c7 100%)',
      gradientText: '#ffffff',
      meshA: 'rgba(37, 99, 235, 0.14)',
      meshB: 'rgba(14, 165, 233, 0.14)',
      radius: '0.75rem',
      shadow: '0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04)',
      shadowLg: '0 14px 32px -8px rgba(15, 23, 42, 0.12)',
    },
  },
  'dark-pro': {
    id: 'dark-pro',
    name: 'Dark Pro',
    tagline: 'Obsidian & indigo-violet',
    isDark: true,
    preview: ['#09090f', '#7c3aed', '#3b82f6'],
    tokens: {
      background: '#09090f',
      surface: '#10101a',
      card: '#161624',
      cardHover: '#1e1e30',
      border: '#282840',
      text: '#f8fafc',
      mutedText: '#a1a1bb',
      primary: '#7c3aed',
      primaryHover: '#6d28d9',
      primaryForeground: '#ffffff',
      secondary: '#3b82f6',
      secondaryForeground: '#ffffff',
      accent: '#a78bfa',
      accentSoft: 'rgba(124, 58, 237, 0.18)',
      success: '#22c55e',
      successSoft: 'rgba(34, 197, 94, 0.15)',
      successText: '#4ade80',
      warning: '#f59e0b',
      warningSoft: 'rgba(245, 158, 11, 0.15)',
      warningText: '#fbbf24',
      danger: '#ef4444',
      dangerSoft: 'rgba(239, 68, 68, 0.15)',
      dangerText: '#f87171',
      gradient: 'linear-gradient(135deg, #6d28d9 0%, #2563eb 100%)',
      gradientText: '#ffffff',
      meshA: 'rgba(124, 58, 237, 0.24)',
      meshB: 'rgba(59, 130, 246, 0.20)',
      radius: '0.75rem',
      shadow: '0 4px 20px rgba(0, 0, 0, 0.36)',
      shadowLg: '0 20px 44px rgba(0, 0, 0, 0.56)',
    },
  },
  'midnight-neon': {
    id: 'midnight-neon',
    name: 'Midnight Neon',
    tagline: 'Deep navy & cyan-pink',
    isDark: true,
    preview: ['#050b18', '#06b6d4', '#ec4899'],
    tokens: {
      background: '#050b18',
      surface: '#091326',
      card: '#0e1b35',
      cardHover: '#142547',
      border: '#1d3563',
      text: '#f0f9ff',
      mutedText: '#94b8e8',
      primary: '#06b6d4',
      primaryHover: '#22d3ee',
      primaryForeground: '#041421',
      secondary: '#ec4899',
      secondaryForeground: '#ffffff',
      accent: '#22d3ee',
      accentSoft: 'rgba(6, 182, 212, 0.18)',
      success: '#10b981',
      successSoft: 'rgba(16, 185, 129, 0.16)',
      successText: '#34d399',
      warning: '#f59e0b',
      warningSoft: 'rgba(245, 158, 11, 0.16)',
      warningText: '#fbbf24',
      danger: '#f43f5e',
      dangerSoft: 'rgba(244, 63, 94, 0.16)',
      dangerText: '#fb7185',
      gradient: 'linear-gradient(135deg, #0891b2 0%, #db2777 100%)',
      gradientText: '#ffffff',
      meshA: 'rgba(6, 182, 212, 0.24)',
      meshB: 'rgba(236, 72, 153, 0.20)',
      radius: '0.875rem',
      shadow: '0 4px 24px rgba(6, 182, 212, 0.10), 0 2px 8px rgba(0, 0, 0, 0.45)',
      shadowLg: '0 20px 48px rgba(6, 182, 212, 0.18)',
    },
  },
  ocean: {
    id: 'ocean',
    name: 'Ocean',
    tagline: 'Deep teal & marine blue',
    isDark: true,
    preview: ['#061822', '#14b8a6', '#0284c7'],
    tokens: {
      background: '#061822',
      surface: '#0a222f',
      card: '#0f2c3c',
      cardHover: '#14394d',
      border: '#1b465c',
      text: '#f0fdfa',
      mutedText: '#99d5d0',
      primary: '#14b8a6',
      primaryHover: '#2dd4bf',
      primaryForeground: '#042321',
      secondary: '#0284c7',
      secondaryForeground: '#ffffff',
      accent: '#2dd4bf',
      accentSoft: 'rgba(20, 184, 166, 0.18)',
      success: '#22c55e',
      successSoft: 'rgba(34, 197, 94, 0.16)',
      successText: '#4ade80',
      warning: '#f59e0b',
      warningSoft: 'rgba(245, 158, 11, 0.16)',
      warningText: '#fbbf24',
      danger: '#fb7185',
      dangerSoft: 'rgba(251, 113, 133, 0.16)',
      dangerText: '#fda4af',
      gradient: 'linear-gradient(135deg, #0d9488 0%, #0369a1 100%)',
      gradientText: '#ffffff',
      meshA: 'rgba(20, 184, 166, 0.22)',
      meshB: 'rgba(2, 132, 199, 0.22)',
      radius: '0.875rem',
      shadow: '0 4px 20px rgba(2, 20, 30, 0.42)',
      shadowLg: '0 18px 40px rgba(2, 20, 30, 0.62)',
    },
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    tagline: 'Warm coral & rose dusk',
    isDark: false,
    preview: ['#fffaf5', '#d9480f', '#db2777'],
    tokens: {
      background: '#fffaf5',
      surface: '#ffffff',
      card: '#ffffff',
      cardHover: '#fff3e8',
      border: '#fed7bc',
      text: '#2a1208',
      mutedText: '#784934',
      primary: '#d9480f',
      primaryHover: '#c2410c',
      primaryForeground: '#ffffff',
      secondary: '#db2777',
      secondaryForeground: '#ffffff',
      accent: '#ea580c',
      accentSoft: 'rgba(217, 72, 15, 0.10)',
      success: '#15803d',
      successSoft: 'rgba(21, 128, 61, 0.12)',
      successText: '#166534',
      warning: '#b45309',
      warningSoft: 'rgba(180, 83, 9, 0.12)',
      warningText: '#92400e',
      danger: '#dc2626',
      dangerSoft: 'rgba(220, 38, 38, 0.12)',
      dangerText: '#b91c1c',
      gradient: 'linear-gradient(135deg, #ea580c 0%, #db2777 100%)',
      gradientText: '#ffffff',
      meshA: 'rgba(234, 88, 12, 0.15)',
      meshB: 'rgba(219, 39, 119, 0.13)',
      radius: '0.875rem',
      shadow: '0 2px 8px rgba(120, 53, 15, 0.06)',
      shadowLg: '0 16px 36px -8px rgba(120, 53, 15, 0.14)',
    },
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald',
    tagline: 'Clean green finance style',
    isDark: false,
    preview: ['#f5faf7', '#047857', '#10b981'],
    tokens: {
      background: '#f5faf7',
      surface: '#ffffff',
      card: '#ffffff',
      cardHover: '#ecfdf5',
      border: '#d1e7dd',
      text: '#062118',
      mutedText: '#385c4f',
      primary: '#047857',
      primaryHover: '#065f46',
      primaryForeground: '#ffffff',
      secondary: '#0f766e',
      secondaryForeground: '#ffffff',
      accent: '#059669',
      accentSoft: 'rgba(4, 120, 87, 0.10)',
      success: '#059669',
      successSoft: 'rgba(5, 150, 105, 0.12)',
      successText: '#065f46',
      warning: '#b45309',
      warningSoft: 'rgba(180, 83, 9, 0.12)',
      warningText: '#92400e',
      danger: '#dc2626',
      dangerSoft: 'rgba(220, 38, 38, 0.12)',
      dangerText: '#b91c1c',
      gradient: 'linear-gradient(135deg, #047857 0%, #0d9488 100%)',
      gradientText: '#ffffff',
      meshA: 'rgba(4, 120, 87, 0.13)',
      meshB: 'rgba(16, 185, 129, 0.13)',
      radius: '0.625rem',
      shadow: '0 1px 4px rgba(6, 33, 24, 0.06)',
      shadowLg: '0 14px 34px -8px rgba(6, 33, 24, 0.12)',
    },
  },
};

export const THEME_LIST: ThemeDefinition[] = Object.values(THEMES);

export function getThemeCssVariables(theme: ThemeDefinition): Record<string, string> {
  const t = theme.tokens;
  return {
    '--bg': t.background,
    '--surface': t.surface,
    '--card': t.card,
    '--card-hover': t.cardHover,
    '--border': t.border,
    '--text': t.text,
    '--text-muted': t.mutedText,
    '--primary': t.primary,
    '--primary-hover': t.primaryHover,
    '--primary-fg': t.primaryForeground,
    '--secondary': t.secondary,
    '--secondary-fg': t.secondaryForeground,
    '--accent': t.accent,
    '--accent-soft': t.accentSoft,
    '--success': t.success,
    '--success-soft': t.successSoft,
    '--success-text': t.successText,
    '--warning': t.warning,
    '--warning-soft': t.warningSoft,
    '--warning-text': t.warningText,
    '--danger': t.danger,
    '--danger-soft': t.dangerSoft,
    '--danger-text': t.dangerText,
    '--gradient': t.gradient,
    '--gradient-fg': t.gradientText,
    '--mesh-a': t.meshA,
    '--mesh-b': t.meshB,
    '--radius': t.radius,
    '--shadow': t.shadow,
    '--shadow-lg': t.shadowLg,
  };
}

export interface DocumentBrandingOverrides {
  customColors?: {
    enabled?: boolean;
    primary?: string;
    secondary?: string;
    background?: string;
    surface?: string;
    text?: string;
  };
  displayFont?: string;
  bodyFont?: string;
}

function isSafeHex(val?: string): val is string {
  return Boolean(val && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(val.trim()));
}

export function applyThemeToDocument(
  themeId: ThemeId,
  overrides?: DocumentBrandingOverrides
): ThemeDefinition {
  const theme = THEMES[themeId] ?? THEMES[DEFAULT_THEME_ID];
  if (typeof document === 'undefined') {
    return theme;
  }
  const root = document.documentElement;
  root.setAttribute('data-theme', theme.id);
  if (theme.isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const vars = getThemeCssVariables(theme);
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }

  let effectiveBg = theme.tokens.background;
  let effectiveText = theme.tokens.text;

  const cc = overrides?.customColors;
  if (cc?.enabled) {
    if (isSafeHex(cc.primary)) {
      root.style.setProperty('--primary', cc.primary);
      root.style.setProperty('--primary-hover', cc.primary);
      root.style.setProperty('--accent', cc.primary);
    }
    if (isSafeHex(cc.secondary)) {
      root.style.setProperty('--secondary', cc.secondary);
    }
    if (isSafeHex(cc.primary) && isSafeHex(cc.secondary)) {
      root.style.setProperty(
        '--gradient',
        `linear-gradient(135deg, ${cc.primary} 0%, ${cc.secondary} 100%)`
      );
    }
    if (isSafeHex(cc.background)) {
      root.style.setProperty('--bg', cc.background);
      effectiveBg = cc.background;
    }
    if (isSafeHex(cc.surface)) {
      root.style.setProperty('--surface', cc.surface);
      root.style.setProperty('--card', cc.surface);
    }
    if (isSafeHex(cc.text)) {
      root.style.setProperty('--text', cc.text);
      effectiveText = cc.text;
    }
  }

  if (overrides?.bodyFont?.trim()) {
    root.style.setProperty('--font-sans', `"${overrides.bodyFont.trim()}", "Inter", system-ui, sans-serif`);
  } else {
    root.style.removeProperty('--font-sans');
  }
  if (overrides?.displayFont?.trim()) {
    root.style.setProperty('--font-display', `"${overrides.displayFont.trim()}", "Plus Jakarta Sans", system-ui, sans-serif`);
  } else {
    root.style.removeProperty('--font-display');
  }

  root.style.backgroundColor = effectiveBg;
  root.style.color = effectiveText;
  return theme;
}

export function resolveInitialTheme(
  savedUserTheme: string | null | undefined,
  adminDefaultTheme: string | null | undefined
): ThemeId {
  if (savedUserTheme && THEMES[savedUserTheme]) {
    return savedUserTheme;
  }
  if (adminDefaultTheme && THEMES[adminDefaultTheme]) {
    return adminDefaultTheme;
  }
  return DEFAULT_THEME_ID;
}
