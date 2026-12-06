import { useEffect, useState } from 'react';
import { db } from '../db/database';
import type { ThemePreference } from '../domain/types';

const STORAGE_KEY = 'nimbus-color-scheme';
const THEME_COLOR_LIGHT = '#F3F7FB';
const THEME_COLOR_DARK = '#0A1220';

function syncThemeColorMeta(theme: ThemePreference): void {
  const lightMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][media*="light"]'
  );
  const darkMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][media*="dark"]'
  );
  if (theme === 'system') {
    if (lightMeta) lightMeta.content = THEME_COLOR_LIGHT;
    if (darkMeta) darkMeta.content = THEME_COLOR_DARK;
  } else {
    const color = theme === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
    if (lightMeta) lightMeta.content = color;
    if (darkMeta) darkMeta.content = color;
  }
}

function getSystemScheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyThemeToDocument(theme: ThemePreference): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (theme === 'system') {
    if (meta) meta.content = 'light dark';
    delete document.documentElement.dataset.theme;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors when site data is restricted
    }
  } else {
    if (meta) meta.content = theme;
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }
  syncThemeColorMeta(theme);
}

export function useTheme(theme: ThemePreference = 'system') {
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(getSystemScheme);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      setSystemScheme(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next: ThemePreference =
          e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
        applyThemeToDocument(next);
        void db.settings.update('default', { theme: next });
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setTheme = async (next: ThemePreference) => {
    applyThemeToDocument(next);
    await db.settings.update('default', { theme: next });
  };

  const resolvedTheme: 'light' | 'dark' = theme === 'system' ? systemScheme : theme;

  return { theme, resolvedTheme, systemScheme, setTheme };
}

/**
 * Lightweight reactive hook for any chart or category renderer to know whether the active
 * document theme is 'light' or 'dark' without prop-drilling through intermediate pages.
 */
export function useResolvedTheme(): 'light' | 'dark' {
  const readCurrent = (): 'light' | 'dark' => {
    if (typeof document === 'undefined') return 'light';
    const explicit = document.documentElement.dataset.theme;
    if (explicit === 'dark' || explicit === 'light') return explicit;
    return getSystemScheme();
  };

  const [resolved, setResolved] = useState<'light' | 'dark'>(readCurrent);

  useEffect(() => {
    const sync = () => setResolved(readCurrent());
    sync();

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', sync);

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    return () => {
      mq.removeEventListener('change', sync);
      observer.disconnect();
    };
  }, []);

  return resolved;
}
