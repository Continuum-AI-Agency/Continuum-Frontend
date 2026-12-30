import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { PlannerLiveHarness } from './PlannerLiveHarness';

// Dev-only: the planner in Live (l1, l3, l4) with the real module frame, modules and Ejecutar card
// on invented data, for the owner's side-by-side. `page.dev.tsx` is a page extension only when
// NODE_ENV is development (next.config.ts), so a production build never discovers this route.

async function Harness() {
  await connection();
  const [es, en] = await Promise.all([
    getMessages({ locale: 'es' }),
    getMessages({ locale: 'en' }),
  ]);
  return (
    <PlannerLiveHarness
      messages={{ es: es as AbstractIntlMessages, en: en as AbstractIntlMessages }}
    />
  );
}

export default function PlannerLivePage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
