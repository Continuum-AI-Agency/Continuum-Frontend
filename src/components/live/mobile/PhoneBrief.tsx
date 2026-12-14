'use client';

// On a phone the chat is a sheet, so Jaina's brief (since your last visit, and what to ask now when
// the canvas has no brief module to carry those questions) moves out of the chat's empty state
// onto the page, first thing above the canvas. The page also keeps
// room at its bottom for the peek bar, so the last chart never sits under it.

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/** Room under the canvas for the peek bar (about 64px) and the home-indicator safe area. */
export const PHONE_PEEK_CLEARANCE = 'pb-[calc(5rem+env(safe-area-inset-bottom))]';

export function PhoneBrief({ children }: { children: ReactNode }) {
  const t = useTranslations('dashboard');
  return (
    <section
      aria-label={t('live_mobile_brief_label')}
      className="px-4 pt-3 pb-1"
      data-testid="live-mobile-brief"
    >
      {children}
    </section>
  );
}
