import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  ADMIN_DEFAULT_THEME_STORAGE_KEY,
  applyThemeToDocument,
  DEFAULT_THEME_ID,
  DocumentBrandingOverrides,
  resolveInitialTheme,
  THEME_LIST,
  THEME_STORAGE_KEY,
  THEMES,
  ThemeDefinition,
  ThemeId,
} from '../themes/themes';

interface ThemeContextValue {
  themeId: ThemeId;
  currentTheme: ThemeDefinition;
  themes: ThemeDefinition[];
  adminDefaultTheme: ThemeId;
  brandingOverrides: DocumentBrandingOverrides;
  setTheme: (id: ThemeId) => void;
  setAdminDefaultTheme: (id: ThemeId) => void;
  setBrandingOverrides: (overrides: DocumentBrandingOverrides) => void;
  resetUserThemeToDefault: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function readStorage(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [adminDefaultTheme, setAdminDefaultThemeState] = useState<ThemeId>(() => {
    const storedDefault = readStorage(ADMIN_DEFAULT_THEME_STORAGE_KEY);
    return storedDefault && THEMES[storedDefault] ? storedDefault : DEFAULT_THEME_ID;
  });

  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const savedUserTheme = readStorage(THEME_STORAGE_KEY);
    const storedDefault = readStorage(ADMIN_DEFAULT_THEME_STORAGE_KEY);
    return resolveInitialTheme(savedUserTheme, storedDefault);
  });

  const [brandingOverrides, setBrandingOverrides] = useState<DocumentBrandingOverrides>({});

  useEffect(() => {
    applyThemeToDocument(themeId, brandingOverrides);
  }, [themeId, brandingOverrides]);

  // Subscribe to Firestore settings/site so defaultTheme, customColors & fonts stay synchronized
  useEffect(() => {
    const ref = doc(db, 'settings', 'site');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const remoteDefault = data?.defaultTheme;
        if (typeof remoteDefault === 'string' && THEMES[remoteDefault]) {
          setAdminDefaultThemeState(remoteDefault);
          writeStorage(ADMIN_DEFAULT_THEME_STORAGE_KEY, remoteDefault);
          const userOverride = readStorage(THEME_STORAGE_KEY);
          if (!userOverride || !THEMES[userOverride]) {
            setThemeId(remoteDefault);
          }
        }
        setBrandingOverrides({
          customColors: data?.customColors || undefined,
          displayFont: typeof data?.displayFont === 'string' ? data.displayFont : undefined,
          bodyFont: typeof data?.bodyFont === 'string' ? data.bodyFont : undefined,
        });
      },
      () => {
        // Ignore unauthenticated/offline fallback silently so landing page never crashes
      }
    );
    return () => unsub();
  }, []);

  const setTheme = useCallback(
    (id: ThemeId) => {
      if (!THEMES[id]) return;
      setThemeId(id);
      writeStorage(THEME_STORAGE_KEY, id);
      applyThemeToDocument(id, brandingOverrides);
    },
    [brandingOverrides]
  );

  const setAdminDefaultTheme = useCallback(
    (id: ThemeId) => {
      if (!THEMES[id]) return;
      setAdminDefaultThemeState(id);
      writeStorage(ADMIN_DEFAULT_THEME_STORAGE_KEY, id);
      setThemeId(id);
      writeStorage(THEME_STORAGE_KEY, id);
      applyThemeToDocument(id, brandingOverrides);
    },
    [brandingOverrides]
  );

  const resetUserThemeToDefault = useCallback(() => {
    removeStorage(THEME_STORAGE_KEY);
    setThemeId(adminDefaultTheme);
    applyThemeToDocument(adminDefaultTheme, brandingOverrides);
  }, [adminDefaultTheme, brandingOverrides]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      currentTheme: THEMES[themeId] ?? THEMES[DEFAULT_THEME_ID],
      themes: THEME_LIST,
      adminDefaultTheme,
      brandingOverrides,
      setTheme,
      setAdminDefaultTheme,
      setBrandingOverrides,
      resetUserThemeToDefault,
    }),
    [themeId, adminDefaultTheme, brandingOverrides, setTheme, setAdminDefaultTheme, resetUserThemeToDefault]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
