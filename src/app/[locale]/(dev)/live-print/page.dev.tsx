import { connection } from 'next/server';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { galleryCanvas } from '@/components/live/__gallery__/canvas';
import { PrintView } from '@/components/live/share/PrintView';
import { SnapshotView } from '@/components/live/share/SnapshotView';

// Dev-only preview of the "PDF del tablero" print view, fed by the Live gallery's invented canvas
// (src/components/live/__gallery__/canvas.ts). `page.dev.tsx` is a page extension only when
// NODE_ENV is development (next.config.ts): a production build never discovers this route.
// `?lang=es|en` picks the language, `?print=1` opens the print dialog once the charts are drawn,
// `?as=link` draws the same canvas as the client link's public page instead.

type Params = Promise<{
  lang?: string | string[];
  print?: string | string[];
  as?: string | string[];
}>;

async function Preview({ searchParams }: { searchParams: Params }) {
  await connection();
  const params = await searchParams;
  const locale = params.lang === 'es' ? 'es' : 'en';
  const messages = await getMessages({ locale });
  const { modules, order } = galleryCanvas(locale);
  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={{ dashboard: messages.dashboard ?? {} }}
    >
      {params.as === 'link' ? (
        <main className="min-h-dvh bg-background text-foreground">
          <SnapshotView
            snapshot={{
              snapshot: {
                id: '00000000-0000-4000-8000-0000000000b1',
                brandId: '00000000-0000-4000-8000-00000000a110',
                canvasId: '00000000-0000-4000-8000-0000000000c1',
                title: locale === 'es' ? 'Revisión semanal' : 'Weekly review',
                frozenAt: '2026-12-01T12:00:00.000Z',
                visibility: 'client',
                explain: 'client',
                expiresAt: '2026-12-31T12:00:00.000Z',
              },
              brandName: 'Acme Outdoor',
              payload: {
                canvas: {
                  id: '00000000-0000-4000-8000-0000000000c1',
                  brandId: '00000000-0000-4000-8000-00000000a110',
                  name: 'Weekly review',
                  kind: 'saved',
                  locked: true,
                  moduleIds: order,
                  turn: 3,
                  createdBy: null,
                  createdAt: '2026-12-01T12:00:00.000Z',
                  updatedAt: '2026-12-01T12:00:00.000Z',
                },
                modules,
              },
            }}
          />
        </main>
      ) : (
        <PrintView
          brandName="Acme Outdoor"
          canvasTitle={locale === 'es' ? 'Ahora' : 'Now'}
          modules={modules}
          order={order}
          autoPrint={params.print === '1'}
        />
      )}
    </NextIntlClientProvider>
  );
}

export default function LivePrintPreviewPage({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={null}>
      <Preview searchParams={searchParams} />
    </Suspense>
  );
}
