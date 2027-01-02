'use client';

// A settings section's header. One bar (owner, 2027-01-01): the section's name and its action sit
// in the app header (PageTopBar), and so does the opener of the section nav when the frame has
// folded it into a sheet. The h1 stays in the page for screen readers and focus; the one-line
// description stays as the section's first line, because it says what the section is for.

import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { Menu } from '@/components/icons';
import { topbarIconButton } from '@/components/live/header/topbarStyles';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { useSettingsNav } from './SettingsNavContext';

// The first header to mount is the page load: focus stays where the browser put it. Every later
// one is a section the member navigated to, so focus moves to its heading, which screen readers
// announce, and keyboard users continue from the top of the new section instead of the nav.
let hasMountedOnce = false;

export function SettingsPageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const nav = useSettingsNav();

  // Before paint, so a search that then moves focus to one setting (revealSetting) goes last.
  useLayoutEffect(() => {
    const arrived = hasMountedOnce;
    hasMountedOnce = true;
    // A link can name a card (`/settings/apps#drive`). The section streams in after the browser
    // looked for that id, so scroll to it now, and keep the heading's focus from scrolling back.
    const card = document.getElementById(window.location.hash.slice(1));
    if (arrived) heading.current?.focus({ preventScroll: Boolean(card) });
    card?.scrollIntoView();
  }, []);

  return (
    <header>
      <PageTopBar
        testIdPrefix="settings"
        title={title}
        leading={
          nav?.narrow ? (
            <button
              type="button"
              className={topbarIconButton(false)}
              aria-label={nav.navLabel}
              title={nav.navLabel}
              onClick={nav.openNav}
              data-testid="settings-nav-open"
            >
              <Menu aria-hidden="true" />
            </button>
          ) : null
        }
        tools={action}
        phoneTools={action}
      />
      <h1 ref={heading} tabIndex={-1} className="sr-only">
        {title}
      </h1>
      {description ? (
        <p className="max-w-prose text-pretty text-sm text-muted-foreground">{description}</p>
      ) : null}
    </header>
  );
}
