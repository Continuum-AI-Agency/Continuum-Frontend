import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { PlannerFailuresHarness } from './PlannerFailuresHarness';

// Dev-only: the planner's failure screens (o1 to o6) with the real components on invented data,
// for the owner's side-by-side and e2e/planner-visual's baselines. `page.dev.tsx` is a page
// extension only when NODE_ENV is development (next.config.ts), so a production build never
// discovers this route.

async function Harness() {
  await connection();
  const [es, en] = await Promise.all([
    getMessages({ locale: 'es' }),
    getMessages({ locale: 'en' }),
  ]);
  return (
    <PlannerFailuresHarness
      messages={{ es: es as AbstractIntlMessages, en: en as AbstractIntlMessages }}
    />
  );
}

export default function PlannerFailuresPage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
