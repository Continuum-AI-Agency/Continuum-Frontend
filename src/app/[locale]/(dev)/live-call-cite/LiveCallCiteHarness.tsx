'use client';

// A Jaina answer about a call (the approved mockups L6 and L6b), drawn by the real chat pieces — the
// folded step («Leyó 1 llamada: …»), the answer with its «min» links, the notice of a call whose
// words are gone — and the transcript a «min» link opens (click «min 22:02»). Stand-ins:
// the Backend (the call library fake, components/library/calls/__fixtures__/library.ts), the answer
// text (what Jaina writes from a `call_library` read) and the Live page around the chat, which this
// change does not touch. Nothing leaves the browser; no real brand or figure.
//
//   ?s=l6    the call's words kept: the transcript at its line
//   ?s=l6b   the brand keeps words 2 weeks, so they are gone: what stayed at that minute

import { chatCallCiteHref, splitChatAnswer } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useMemo, useState } from 'react';
import { RotateCcw, X } from '@/components/icons';
import {
  FIX_CALL_NOVEMBER,
  FIX_LIB_BRAND,
  FIX_LIB_BRAND_NAME,
  fixCallLibraryApi,
} from '@/components/library/calls/__fixtures__/library';
import { CallLibraryApiProvider } from '@/components/library/calls/api';
import { CallCiteProvider } from '@/components/live/calls/CallCite';
import { ChatAnswer } from '@/components/live/composer/ChatAnswer';
import { TurnSteps } from '@/components/live/composer/TurnSteps';
import '@/components/live/tokens.generated.css';

const cite = (clock: string) => {
  const [m, s] = clock.split(':').map(Number);
  return `[min ${clock}](${chatCallCiteHref(FIX_CALL_NOVEMBER, (m ?? 0) * 60 + (s ?? 0))})`;
};

const LEAD = 'En la revisión mensual del 25 nov quedaron 3 cosas, y 2 ya están hechas o en marcha.';

const POINTS = (quotes: boolean) =>
  [
    `1. **Bajar Google a la mitad en diciembre.** Lo pidió **Diego** en el ${cite('18:02')}. [positive: Hecho en Ejecutar el 1 dic.]`,
    quotes ? '   > «Google no nos trae clases, bájale a la mitad en diciembre.»' : null,
    `2. **No repetir el descuento del Buen Fin.** Lo decidió **Diego** en el ${cite('22:02')}. Quedó como decisión, sin tarea.`,
    quotes ? '   > «Entonces el año que viene nada de descuento. Mejor clase gratis.»' : null,
    `3. **Probar el reel de rutina como anuncio en enero.** Lo propuso **Ana** en el ${cite('26:40')}. Pendiente de aprobación en Ejecutar.`,
    quotes ? '   > «Para enero probemos el reel de rutina como anuncio.»' : null,
  ]
    .filter((line) => line !== null)
    .join('\n');

/** What Jaina writes from the read: quotes while the words are kept; the notice line once gone. */
export const answerOf = (gone: boolean) =>
  gone
    ? `${LEAD}\n\n[notice calls: Las palabras de esa llamada ya no están guardadas (se guardan 2 semanas). Te digo lo que quedó anotado, con quién lo dijo y en qué minuto.]\n\n${POINTS(false)}`
    : `${LEAD}\n\n${POINTS(true)}`;

export function LiveCallCiteHarness({
  messages,
  locale,
}: {
  messages: AbstractIntlMessages;
  locale: 'es' | 'en';
}) {
  const params = useSearchParams();
  const gone = params.get('s') === 'l6b';
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
  );
  const api = useMemo(() => fixCallLibraryApi({ novemberGone: gone }), [gone]);
  const parts = splitChatAnswer(answerOf(gone));
  return (
    <NextIntlClientProvider messages={messages} locale={locale} timeZone="America/Mexico_City">
      <QueryClientProvider client={client}>
        <CallLibraryApiProvider value={api}>
          <div className="flex h-dvh bg-background text-foreground">
            <nav
              aria-hidden="true"
              className="w-[52px] shrink-0 border-r border-border bg-muted/40"
            />
            <section
              className="flex w-[440px] shrink-0 flex-col border-r border-border"
              aria-label="Conversación"
            >
              <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3.5">
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                  Conversación
                  <span className="ml-2 text-[11.5px] font-normal text-muted-foreground">
                    {FIX_LIB_BRAND_NAME}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs">
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Empezar de cero
                </span>
                <X className="ml-2 size-4" aria-hidden="true" />
              </header>
              <CallCiteProvider brandId={FIX_LIB_BRAND}>
                <ol className="flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-y-auto px-3.5 py-3.5">
                  <li className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3 py-2 text-sm text-primary-foreground">
                    ¿Qué quedamos en la llamada de noviembre?
                  </li>
                  <li className="flex flex-col gap-2" data-testid="live-chat-answer">
                    <TurnSteps
                      callTitles={['Revisión mensual de noviembre']}
                      tools={['call_library']}
                      working={false}
                      writing
                    />
                    <ChatAnswer
                      brandId={FIX_LIB_BRAND}
                      notices={parts.notices}
                      text={parts.body}
                      turnKey="harness"
                    />
                  </li>
                </ol>
              </CallCiteProvider>
            </section>
            <main aria-hidden="true" className="min-w-0 flex-1 bg-background" />
          </div>
        </CallLibraryApiProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}
