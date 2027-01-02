'use client';

// The Settings frame's section nav, as the section header needs it: whether the nav sits beside
// the section or has folded into a sheet (the frame is narrower than 56rem), and how to open that
// sheet. The section header puts the opener in the app header's one bar, so a narrow screen has
// no row of its own above the section.

import { createContext, useContext } from 'react';

export type SettingsNavControl = {
  /** The nav folded into its sheet: the section header offers the way to open it. */
  narrow: boolean;
  openNav: () => void;
  /** The opener's accessible name («Secciones de configuración»). */
  navLabel: string;
};

export const SettingsNavContext = createContext<SettingsNavControl | null>(null);

export function useSettingsNav(): SettingsNavControl | null {
  return useContext(SettingsNavContext);
}
