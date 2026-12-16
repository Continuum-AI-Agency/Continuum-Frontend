import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { LiveTopbarHarness } from './LiveTopbarHarness';

// Dev-only: the Live top bars (bar 1, bar 2, the "…" menu and the profile menu) drawn from
// invented data, for the mockup comparison and the overlap audit (e2e/live-topbar). `page.dev.tsx`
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
  return <LiveTopbarHarness messages={{ en, es }} />;
}

export default function LiveTopbarPage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
