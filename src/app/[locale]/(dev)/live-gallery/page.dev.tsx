import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { LiveGallery } from '@/components/live/__gallery__/LiveGallery';

// Dev-only Live gallery: every archetype in every state and every visual form, in English and
// Spanish, with invented fixtures (src/components/live/__gallery__). `page.dev.tsx` is a page
// extension only when NODE_ENV is development (next.config.ts), so a production build never
// discovers this route and it answers 404 there. e2e/live-visual screenshots and audits it.

async function dashboardMessages(locale: 'en' | 'es'): Promise<AbstractIntlMessages> {
  const messages = await getMessages({ locale });
  const dashboard = messages.dashboard;
  return dashboard && typeof dashboard === 'object' ? { dashboard } : {};
}

async function Gallery() {
  await connection();
  const [en, es] = await Promise.all([dashboardMessages('en'), dashboardMessages('es')]);
  return <LiveGallery messages={{ en, es }} />;
}

export default function LiveGalleryPage() {
  return (
    <Suspense fallback={null}>
      <Gallery />
    </Suspense>
  );
}
