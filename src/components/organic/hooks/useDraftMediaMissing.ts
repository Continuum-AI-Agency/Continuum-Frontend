'use client';

import * as React from 'react';

// Which drafts' images failed to load in this tab. A draft can reference a storage object that
// is gone, and the only honest signal is the browser failing to load a URL that should work.
// The surface that sees the failure records it here, so the week card shows the same "media
// missing" state as the hover preview instead of each surface rediscovering it.
//
// A record names the draft's DURABLE media identity (`draftMediaIdentity` in DraftCardMedia),
// so reattaching new media clears it, AND the exact URL that failed: a surface that later holds
// a different URL for the same media (a re-sign) tries it, and a load that succeeds clears the
// record. A transient failure therefore lasts only until that media's next successful load.

type MissingRecord = { identity: string; url: string };

const missingByDraftId = new Map<string, MissingRecord>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportDraftMediaMissing(
  draftId: string,
  identity: string | null,
  url: string,
): void {
  if (!identity) return;
  const current = missingByDraftId.get(draftId);
  if (current?.identity === identity && current.url === url) return;
  missingByDraftId.set(draftId, { identity, url });
  emit();
}

/** The draft's media loaded: whatever failed before was not (or is no longer) missing. */
export function clearDraftMediaMissing(draftId: string, identity: string | null): void {
  const current = missingByDraftId.get(draftId);
  if (!current || current.identity !== identity) return;
  missingByDraftId.delete(draftId);
  emit();
}

/** For tests: forget every recorded failure. */
export function resetDraftMediaMissing(): void {
  if (missingByDraftId.size === 0) return;
  missingByDraftId.clear();
  emit();
}

/** The URL that failed for this draft's current media, or null. */
export function useDraftMediaFailedUrl(draftId: string, identity: string | null): string | null {
  const record = React.useSyncExternalStore(
    subscribe,
    () => missingByDraftId.get(draftId) ?? null,
    () => null,
  );
  return identity !== null && record?.identity === identity ? record.url : null;
}

/** Whether this draft's current media (by durable identity) failed to load in this tab. */
export function useDraftMediaMissing(draftId: string, identity: string | null): boolean {
  return useDraftMediaFailedUrl(draftId, identity) !== null;
}
