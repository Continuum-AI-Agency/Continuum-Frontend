'use client';

// The app shell's one notice that this browser cannot reach Continuum's Backend, or that the
// Backend is failing across the board. Without it a blocked browser reads as an empty account:
// an empty Planner, a composer with "no accounts". It follows the page store's episodes
// (src/lib/api/reachability/store.ts): it opens with one, clears when it closes, and a dismissal
// holds for that episode id, which survives a relapse soon after recovery.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { X } from '@/components/icons';
import { type ApiReachBeacon, apiReachBeacon } from '@/lib/api/reachability/beacon';
import {
  type ApiReachabilityStore,
  apiReachability,
  isUnreachableKind,
} from '@/lib/api/reachability/store';

export type ApiReachabilityNoticeCopy = {
  /** This browser cannot get to the host: worth checking the network, VPN or firewall. */
  unreachable: { title: string; body: string };
  /** The host answers but fails across the board: nothing for the person to check. */
  trouble: { title: string; body: string };
  dismiss: string;
};

const noEpisodeOnServer = () => null;

export function ApiReachabilityNotice({
  copy,
  store = apiReachability,
  beacon = apiReachBeacon,
}: {
  copy: ApiReachabilityNoticeCopy;
  store?: ApiReachabilityStore;
  beacon?: ApiReachBeacon;
}) {
  const episode = useSyncExternalStore(store.subscribe, store.current, noEpisodeOnServer);
  const [dismissedEpisodeId, setDismissedEpisodeId] = useState<number | null>(null);

  useEffect(() => beacon.start(), [beacon]);

  if (!episode || episode.id === dismissedEpisodeId) return null;
  const { title, body } = isUnreachableKind(episode.kind) ? copy.unreachable : copy.trouble;

  return (
    <div
      role="alert"
      data-slot="api-reachability-notice"
      data-kind={episode.kind}
      className="mx-3 mt-2 flex items-start justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive"
    >
      <p className="min-w-0">
        <span className="font-medium">{title}</span> <span>{body}</span>
      </p>
      <button
        type="button"
        aria-label={copy.dismiss}
        title={copy.dismiss}
        onClick={() => setDismissedEpisodeId(episode.id)}
        className="hit-area -my-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-destructive/80 hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-destructive"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
