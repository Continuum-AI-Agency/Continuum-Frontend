'use client';

// The stored theme, on the page before anything is painted.
//
// The script exists only in the server's HTML: hydration keeps it and the commit right after drops
// it, spent. A layout the browser mounts itself (changing the language replaces the whole root
// layout) never carries it: React does not run a script it creates and logs an error for it. That
// mount also puts <html> back to its light defaults, so there the layout effect restores the theme.

import { useLayoutEffect } from 'react';
import { useHydrated } from '@/hooks/useHydrated';
import { getLocalStorageJSON } from '@/lib/storage';
import { STORAGE_KEY_THEME } from '@/lib/storage-keys';
import { applyThemeAppearanceToRoot, resolveThemeAppearance } from '@/lib/theme/themeDom';

const THEME_BOOT_SCRIPT = `
    (function() {
      try {
        var storedValue = localStorage.getItem('theme');
        var stored = storedValue;
        try { stored = storedValue ? JSON.parse(storedValue) : null; } catch (_) {}
        var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        var appearance = stored === 'dark'
          ? 'dark'
          : stored === 'system'
            ? (prefersDark ? 'dark' : 'light')
            : 'light';
        var root = document.documentElement;
        if (appearance === 'dark') {
          root.setAttribute('data-theme', 'dark');
          root.style.colorScheme = 'dark';
          root.classList.remove('light');
          root.classList.add('dark');
        } else {
          root.setAttribute('data-theme', 'light');
          root.style.colorScheme = 'light';
          root.classList.remove('dark');
          root.classList.add('light');
        }
      } catch (_) {}
    })();
  `;

export function NoFlashScript() {
  const serverMarkup = !useHydrated();
  useLayoutEffect(() => {
    const appearance = resolveThemeAppearance({
      storedMode: getLocalStorageJSON<string | null>(STORAGE_KEY_THEME, null),
      prefersDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
    });
    applyThemeAppearanceToRoot(document.documentElement, appearance);
  }, []);
  if (!serverMarkup) return null;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: Inline theme bootstrapping prevents auth-page theme flash before React hydrates.
  return <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />;
}
