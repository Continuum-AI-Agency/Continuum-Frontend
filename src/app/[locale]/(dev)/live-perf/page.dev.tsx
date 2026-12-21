import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { LivePerfBoard } from './LivePerfBoard';

// Dev-only Live speed board (/en/live-perf): the real Now panel over a 50-module invented canvas,
// what `bun run live:perf` (scripts/live-perf.ts) measures. `page.dev.tsx` is a page extension only
// when NODE_ENV is development (next.config.ts), so a production build never discovers it.

async function Board() {
  await connection();
  const messages = await getMessages({ locale: 'en' });
  const pick: AbstractIntlMessages = {};
  for (const ns of ['common', 'dashboard'] as const) {
    const value = messages[ns];
    if (value && typeof value === 'object') pick[ns] = value;
  }
  return <LivePerfBoard messages={pick} />;
}

export default function LivePerfPage() {
  return (
    <Suspense fallback={null}>
      <Board />
    </Suspense>
  );
}
