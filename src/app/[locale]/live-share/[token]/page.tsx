// /[locale]/live-share/[token] — a Live canvas shared as a read-only link (F39 / F40). Public:
// no account, no Live shell. It shows only what the Backend froze and returns for the token; a
// revoked, expired or unknown link says so. Never indexed, never cached.

import type { Metadata } from 'next';
import { SnapshotUnavailable, SnapshotView } from '@/components/live/share';
import { loadLiveSnapshot } from './loadSnapshot.server';

export const dynamic = 'force-dynamic';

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

export default async function LiveSharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const read = await loadLiveSnapshot(token);
  return (
    <main className="min-h-dvh bg-background text-foreground" data-testid="live-share-page">
      {read.ok ? (
        <SnapshotView snapshot={read.snapshot} />
      ) : (
        <SnapshotUnavailable reason={read.reason} />
      )}
    </main>
  );
}
