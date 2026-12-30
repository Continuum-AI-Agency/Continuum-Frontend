import { connection } from 'next/server';
import { Suspense } from 'react';
import { LiveCreativeHarness } from './LiveCreativeHarness';

// Dev-only: the creative card (option A) and the project tab picker drawn from invented data, for
// the comparison with the owner-approved mockups (creative-screens/c1, c4-a, c5). `page.dev.tsx`
// is a page extension only when NODE_ENV is development (next.config.ts), so a production build
// never discovers this route and it answers 404 there.

async function Harness() {
  await connection();
  return <LiveCreativeHarness />;
}

export default function LiveCreativePage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
