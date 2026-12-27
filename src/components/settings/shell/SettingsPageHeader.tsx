'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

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
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-lg font-semibold tracking-tight text-foreground outline-none"
        >
          {title}
        </h1>
        {description ? (
          <p className="max-w-prose text-pretty text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}