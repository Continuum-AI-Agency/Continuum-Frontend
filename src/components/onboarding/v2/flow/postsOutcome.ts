'use client';

import {
  type OnboardingStarterRun,
  STARTER_CREATIVE_SLOTS,
  starterProgress,
} from '@continuum/contracts';
import { useEffect, useState } from 'react';
import type { StarterCreationsView } from '../StarterKitResults';

/**
 * - `making`: more is on its way.
 * - `reviewable`: all three are on screen.
 * - `incomplete`: nothing more will come by itself, and at least one is missing.
 * - `slow`: more should come, but nothing has moved for too long.
 */
export type PostsOutcome = 'making' | 'reviewable' | 'incomplete' | 'slow';

/** Offer background completion after one minute of quiet. This never cancels a paid run. */
const RUN_STALL_MS = 60_000;
/** The posts are made and only their images are still loading. */
const IMAGE_STALL_MS = 30_000;

export function postsOutcome(posts: {
  total: number;
  /** On screen, not merely stored. */
  loaded: number;
  /** Stored, with the image still on its way. */
  loading: number;
  /** The server is still making some. */
  active: boolean;
  stalled: boolean;
}): PostsOutcome {
  if (posts.loaded === posts.total) return 'reviewable';
  if (!posts.active && posts.loading === 0) return 'incomplete';
  return posts.stalled ? 'slow' : 'making';
}

/** How long to go on waiting. A run that stopped before this page opened has used some of it. */
export function patienceFor(
  { active, updatedAt }: { active: boolean; updatedAt: string },
  now: number,
): number {
  if (!active) return IMAGE_STALL_MS;
  const quietFor = now - Date.parse(updatedAt);
  // A clock that runs ahead or behind may shorten the wait, never lengthen it.
  return Number.isNaN(quietFor)
    ? RUN_STALL_MS
    : Math.min(RUN_STALL_MS, Math.max(0, RUN_STALL_MS - quietFor));
}

/** What the customer's posts have come to. Null before any were asked for. */
export function usePostsOutcome(
  run: OnboardingStarterRun | null,
  view: Pick<StarterCreationsView, 'posts' | 'ready'>,
): { outcome: PostsOutcome; loaded: number; total: number } | null {
  const [stalledAt, setStalledAt] = useState<string | null>(null);
  const progress = run && starterProgress(run);
  const active = progress?.active ?? false;
  const loading = Object.values(view.posts).filter((post) => post.state === 'loading').length;
  // Any step forward starts the wait again. A save that moved nothing does not.
  const moved = run
    ? JSON.stringify([
        run.id,
        run.status,
        STARTER_CREATIVE_SLOTS.map((key) => [
          run.slots[key].status,
          run.slots[key].attempts,
          run.slots[key].providerReservations,
          Boolean(run.slots[key].quality),
        ]),
        view.ready,
        loading,
      ])
    : null;
  const waiting = active || loading > 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the wait restarts on progress only.
  useEffect(() => {
    if (!run || !moved || !waiting) return;
    const timer = setTimeout(
      () => setStalledAt(moved),
      patienceFor({ active, updatedAt: run.updatedAt }, Date.now()),
    );
    return () => clearTimeout(timer);
  }, [moved, waiting]);

  if (!progress) return null;
  const { total } = progress;
  return {
    outcome: postsOutcome({
      total,
      loaded: view.ready,
      loading,
      active,
      stalled: stalledAt === moved,
    }),
    loaded: view.ready,
    total,
  };
}
