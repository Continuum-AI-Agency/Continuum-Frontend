import { connection } from 'next/server';
import { Suspense } from 'react';
import { LivePortfolioHarness } from './LivePortfolioHarness';

// Dev-only: the «Armar portafolio» card (cq 2026-W53 portfolio-card) in a chat, one state per URL,
// on invented data, for the side-by-side with the approved mockups. `page.dev.tsx` is a page
// extension only when NODE_ENV is development (next.config.ts), so a production build never
// discovers this route.

async function Harness() {
  await connection();
  return <LivePortfolioHarness />;
}

export default function LivePortfolioPage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
