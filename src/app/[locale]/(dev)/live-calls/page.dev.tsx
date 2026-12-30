import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { LiveCallsHarness } from './LiveCallsHarness';

// Dev-only: «Live escucha la llamada» screen by screen (?s=1a … 13), drawn by the real components
// on an invented call with an in-page Backend, for the side-by-side with the approved mockups.
// `page.dev.tsx` is a page extension only when NODE_ENV is development (next.config.ts), so a
// production build never discovers this route and it answers 404 there.

async function messagesOf(locale: 'es' | 'en'): Promise<AbstractIntlMessages> {
  const messages = await getMessages({ locale });
  const picked: AbstractIntlMessages = {};
  for (const key of ['dashboard', 'common'] as const) {
    const part = messages[key];
    if (part && typeof part === 'object') picked[key] = part;
  }
  return picked;
}

async function Harness({ locale }: { locale: 'es' | 'en' }) {
  await connection();
  const [es, en] = await Promise.all([messagesOf('es'), messagesOf('en')]);
  return <LiveCallsHarness messages={{ es, en }} locale={locale} />;
}

export default async function LiveCallsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <Suspense fallback={null}>
      <Harness locale={locale === 'en' ? 'en' : 'es'} />
    </Suspense>
  );
}
