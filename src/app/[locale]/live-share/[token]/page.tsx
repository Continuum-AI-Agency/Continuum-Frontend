// /[locale]/live-share/[token] — a Live canvas shared as a read-only link (F39 / F40). Public:
// no account, no Live shell. It shows only what the Backend froze and returns for the token; a
// revoked, expired or unknown link says so. Never indexed, never cached.

import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SnapshotUnavailable, SnapshotView } from '@/components/live/share/SnapshotView';
import { loadLiveSnapshot } from './loadSnapshot.server';

// cacheComponents is on: the token read uses request data (headers, a no-store fetch), so it
// renders inside a Suspense boundary at request time instead of a route-level `dynamic` flag.

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const read = await loadLiveSnapshot(token);
  const title = read.ok
    ? `${read.snapshot.snapshot.title} · ${read.snapshot.brandName}`
    : 'Continuum';
  return {
    title,
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: { index: false, follow: false },
    },
    referrer: 'no-referrer',
  };
}

async function SharedSnapshot({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const read = await loadLiveSnapshot(token);
  return read.ok ? (
    <SnapshotView snapshot={read.snapshot} />
  ) : (
    <SnapshotUnavailable reason={read.reason} />
  );
}

export default function LiveSharePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="min-h-dvh bg-background text-foreground" data-testid="live-share-page">
      <Suspense fallback={null}>
        <SharedSnapshot params={params} />
      </Suspense>
    </main>
  );
}
