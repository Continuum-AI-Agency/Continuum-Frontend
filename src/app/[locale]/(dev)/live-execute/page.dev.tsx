import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { LiveExecuteHarness } from './LiveExecuteHarness';

// Dev-only: Ejecutar (the panel tab, bar 2 with its view switch, and the tab body) drawn from
// invented data, for the mockup comparison and the overlap audit (e2e/live-execute). `page.dev.tsx`
// is a page extension only when NODE_ENV is development (next.config.ts), so a production build
// never discovers this route and it answers 404 there.

const SCOPES = ['dashboard', 'navigation', 'common'] as const;

async function scopedMessages(locale: 'en' | 'es'): Promise<AbstractIntlMessages> {
  const messages = await getMessages({ locale });
  const picked: AbstractIntlMessages = {};
  for (const scope of SCOPES) {
    const value = messages[scope];
    if (value && typeof value === 'object') picked[scope] = value;
  }
  return picked;
}

async function Harness() {
  await connection();
  const [en, es] = await Promise.all([scopedMessages('en'), scopedMessages('es')]);
  return <LiveExecuteHarness messages={{ en, es }} />;
}

export default function LiveExecutePage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
