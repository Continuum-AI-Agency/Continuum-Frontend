import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { OptimizerUnreadHarness } from './OptimizerUnreadHarness';

// Dev-only: the Optimizer overview's All frame over invented reads, for the screens of a
// connected platform the producer did not read (/es/optimizer-unread, /en/optimizer-unread).
// `page.dev.tsx` is a page extension only when NODE_ENV is development (next.config.ts), so a
// production build never discovers this route and it answers 404 there.

async function scaleMessages(locale: 'en' | 'es'): Promise<AbstractIntlMessages> {
  const messages = await getMessages({ locale });
  const scale = messages.scale;
  return scale && typeof scale === 'object' ? { scale } : {};
}

async function Harness({ params }: { params: Promise<{ locale: string }> }) {
  await connection();
  const locale = (await params).locale === 'es' ? 'es' : 'en';
  return <OptimizerUnreadHarness locale={locale} messages={await scaleMessages(locale)} />;
}

export default function OptimizerUnreadPage({ params }: { params: Promise<{ locale: string }> }) {
  return (
    <Suspense fallback={null}>
      <Harness params={params} />
    </Suspense>
  );
}
