import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { LiveCallCiteHarness } from './LiveCallCiteHarness';

// Dev-only: a chat answer citing a call's minute and the transcript it opens (?s=l6 | l6b), drawn by
// the real chat components on an invented brand with an in-page Backend, for the side-by-side.
// `page.dev.tsx` is a page extension only when NODE_ENV is development (next.config.ts), so a
// production build never discovers this route and it answers 404 there.

async function messagesOf(locale: 'es' | 'en'): Promise<AbstractIntlMessages> {
  const messages = await getMessages({ locale });
  const picked: AbstractIntlMessages = {};
  for (const key of ['common', 'library', 'dashboard'] as const) {
    const part = messages[key];
    if (part && typeof part === 'object') picked[key] = part;
  }
  return picked;
}

async function Harness({ locale }: { locale: 'es' | 'en' }) {
  await connection();
  const messages = await messagesOf(locale);
  return <LiveCallCiteHarness messages={messages} locale={locale} />;
}

export default async function LiveCallCitePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <Suspense fallback={null}>
      <Harness locale={locale === 'en' ? 'en' : 'es'} />
    </Suspense>
  );
}
