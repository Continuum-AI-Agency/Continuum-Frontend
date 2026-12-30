'use client';

// Who sees Live's client view (owner decision 2026-12-30): the person's role on the brand decides,
// never the browser. A member with the `client` role always gets the client view; every other role
// (owner, admin, operator, viewer, and the agency's staff accounts, which are admins) gets the
// agency's. The role comes from the session (brand_profiles.app_shell, read once per page), and the
// Backend serves Live by the same role whatever the page shows.
//
// An owner or admin can look at the client view for a while: «Ver como cliente» in the profile menu.
// The preview lives in this tab's memory only, so a reload ends it, and Live says it is on
// (ClientPreviewBanner). While it is on, Live's reads ask the Backend for the client's answer
// (`as=client`, a narrowing the Backend grants to anyone: it only takes things away).

import { useSyncExternalStore } from 'react';
import type { Audience } from '@/components/live/execute/model';

export type LiveRole = 'owner' | 'admin' | 'operator' | 'viewer' | 'client';

/** The query parameter Live's reads carry while the preview is on. */
export const CLIENT_VIEW_PARAM = 'as';
export const CLIENT_VIEW_VALUE = 'client';

/** A role as `brand_profiles.permissions` holds it; `editor` is the legacy name of operator. */
export function liveRoleOf(role: string | null | undefined): LiveRole | null {
  const held = role?.trim().toLowerCase();
  if (
    held === 'owner' ||
    held === 'admin' ||
    held === 'operator' ||
    held === 'viewer' ||
    held === 'client'
  )
    return held;
  if (held === 'editor') return 'operator';
  return null;
}

/** The reader's role on a brand, from the session's memberships. */
export function sessionRoleFor(
  permissions: readonly { brand_profile_id: string; role: string | null }[],
  brandId: string | null | undefined,
): LiveRole | null {
  if (!brandId) return null;
  return liveRoleOf(permissions.find((held) => held.brand_profile_id === brandId)?.role);
}

/**
 * The view a role gets. A role the page does not know reads as the client's, the narrowest view,
 * as the Backend does when it cannot read one (live/service.ts readerRole).
 */
export function audienceOfRole(role: string | null | undefined): Audience {
  const held = liveRoleOf(role);
  return held === null || held === 'client' ? 'client' : 'agency';
}

/** «Ver como cliente» is the owners' and admins'. */
export function canPreviewAsClient(role: string | null | undefined): boolean {
  const held = liveRoleOf(role);
  return held === 'owner' || held === 'admin';
}

// ── The preview: one brand at a time, in this tab's memory ─────────────────────────────────────

let previewBrandId: string | null = null;
const listeners = new Set<() => void>();

function announce(): void {
  for (const listener of listeners) listener();
}

export function startClientPreview(brandId: string): void {
  if (previewBrandId === brandId) return;
  previewBrandId = brandId;
  announce();
}

export function stopClientPreview(): void {
  if (previewBrandId === null) return;
  previewBrandId = null;
  announce();
}

/** Whether the preview is on for this brand (read at request time by Live's reads). */
export function isClientPreview(brandId: string | null | undefined): boolean {
  return Boolean(brandId) && previewBrandId === brandId;
}

export function subscribeClientPreview(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** Whether the preview is on for this brand, kept current. Off on the server and on first paint. */
export function useClientPreview(brandId: string | null | undefined): boolean {
  return useSyncExternalStore(
    subscribeClientPreview,
    () => isClientPreview(brandId),
    () => false,
  );
}

export type LiveView = {
  /** The reader's role on the brand, from the session (null: not known). */
  role: LiveRole | null;
  /** What Live draws: the client's view for a client, and for an owner or admin previewing it. */
  audience: Audience;
  /** An owner or admin is looking at the client view (the banner says so). */
  previewing: boolean;
  /** «Ver como cliente» is offered. */
  canPreview: boolean;
};

/** The view for a role and the preview switch (a preview the role may not take is ignored). */
export function liveViewOf(role: string | null | undefined, preview: boolean): LiveView {
  const held = liveRoleOf(role);
  const canPreview = canPreviewAsClient(held);
  const previewing = preview && canPreview;
  return {
    role: held,
    canPreview,
    previewing,
    audience: previewing ? 'client' : audienceOfRole(held),
  };
}

/** Live's view for the reader on this brand: their role, and the preview when they took it. */
export function useLiveView(
  brandId: string | null | undefined,
  role: string | null | undefined,
): LiveView {
  return liveViewOf(role, useClientPreview(brandId));
}

/** The read path with `as=client` added while the preview is on for its brand. */
export function withClientView(path: string, brandId: string): string {
  if (!isClientPreview(brandId)) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${CLIENT_VIEW_PARAM}=${CLIENT_VIEW_VALUE}`;
}
