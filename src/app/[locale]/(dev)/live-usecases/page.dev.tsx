import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { UseCasesHarness } from '@/components/live/usecases/UseCasesHarness';

// Dev-only: the use-case panels and the panel picker drawn from invented data, for their
// screenshots (src/components/live/usecases/UseCasesHarness.tsx). `page.dev.tsx` is a page
// extension only when NODE_ENV is development (next.config.ts), so a production build never
// discovers this route and it answers 404 there.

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
  return <UseCasesHarness messages={{ en, es }} />;
}

export default function LiveUseCasesPage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
