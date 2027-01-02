'use client';

// A page's controls drawn INSIDE the app header (AppTopBar), between the brand switcher and the
// bell: one bar, not a second row under it (owner, 2026-12-17 for Live; 2027-01-01 for the rest).
// The header belongs to the dashboard layout, not to the route, so the controls are portalled
// into the slot it leaves for them. Without that slot (a host that renders no app header) they
// stand as the page's own first row instead, so nothing they carry is ever lost.

import { type ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { APP_HEADER_MODULE_SLOT_ID } from './routes';

type SlotLookup =
  | { status: 'pending' }
  | { status: 'found'; slot: HTMLElement }
  | { status: 'none' };

export function AppHeaderSlot({
  children,
  fallbackClassName,
}: {
  children: ReactNode;
  /** The row the controls stand in when the page has no app header. */
  fallbackClassName: string;
}) {
  const [lookup, setLookup] = useState<SlotLookup>({ status: 'pending' });
  useEffect(() => {
    const slot = document.getElementById(APP_HEADER_MODULE_SLOT_ID);
    setLookup(slot ? { status: 'found', slot } : { status: 'none' });
  }, []);
  if (lookup.status === 'pending') return null;
  if (lookup.status === 'found') return createPortal(children, lookup.slot);
  return <div className={fallbackClassName}>{children}</div>;
}
