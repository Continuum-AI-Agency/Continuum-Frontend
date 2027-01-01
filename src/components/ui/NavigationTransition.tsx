'use client';

import React from 'react';
import { usePathname } from '@/i18n/navigation';

// ViewTransition ships in the React canary build bundled by Next.js
// (experimental.viewTransition: true in next.config.ts). Stable @types/react
// doesn't include it yet, so we pull it at runtime via cast — same pattern
// used in OrganicWorkspaceTabs.tsx.
//
// Live's own updates do not animate (update="none"). React switches its event system off from the
// moment it asks the browser for a view transition until the browser runs the update, a frame or
// more later, and every Suspense reveal under this boundary asked for one: Live starts two or three
// on each load, right when the chat opens. A question typed or a click in that window never reached
// React, so the chat kept «Enviar» off until one more key (e2e live-flows, 2026-12-31). A change of
// page still cross-fades when it leaves Live; arriving on Live it does not.
type ViewTransitionProps = { children: React.ReactNode; update?: 'none' };

const ViewTransition =
  (React as unknown as { ViewTransition?: React.ComponentType<ViewTransitionProps> })
    .ViewTransition ??
  function ViewTransitionFallback({ children }: ViewTransitionProps) {
    return <>{children}</>;
  };

/** Whether the page's own updates (Suspense reveals, transitions) animate as a view transition. */
export function pageUpdatesAnimate(pathname: string): boolean {
  return pathname !== '/dashboard' && !pathname.startsWith('/dashboard/');
}

export function NavigationTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition update={pageUpdatesAnimate(pathname) ? undefined : 'none'}>
      {children}
    </ViewTransition>
  );
}
