'use client';

// "PDF del tablero" (stage 7): the canvas laid out for paper, saved through the browser's own
// "Save as PDF". The cover is Jaina's brief (headline and key figures) with the brand, the canvas
// and the date; then each section on its own page with its title, each module with its title,
// window, date and chart, and under each module the source of its figures (so every page names
// the source of every figure on it).
//
// The document is portalled to <body> so print CSS can drop the app's chrome around it. Charts
// must be whole before the print dialog opens: every lazy renderer is loaded first
// (preloadArchetypes), motion is off, fonts are in, and the chart draws have had time to land;
// only then the root is marked ready (`data-print-ready`) and, when asked, window.print() runs.

import type { LiveModule } from '@continuum/contracts';
import { MotionConfig } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { preloadArchetypes } from '../archetypes/registry';
import { LIVE_TYPE } from '../layout/typeScale';
import { LIVE_DURATION, LIVE_STAGGER } from '../motion/tokens';
import { CanvasDocument, DocumentBrief, useSourceLabel } from './CanvasDocument';
import { canvasDocumentOf, latestAsOf } from './document';

/** How long a chart takes to finish drawing in, at most (ms): the longest draw plus its stagger. */
export const PRINT_SETTLE_MS = Math.ceil(
  (LIVE_DURATION.draw + LIVE_STAGGER.step * LIVE_STAGGER.maxSteps) * 1000 + 300,
);

const PRINT_CSS = `
@page { size: A4 landscape; margin: 12mm; }
@media print {
  html, body { background: var(--background) !important; height: auto !important; overflow: visible !important; }
  body > *:not([data-live-print-root]) { display: none !important; }
  [data-live-print-root] { position: static !important; inset: auto !important; overflow: visible !important; height: auto !important; }
  [data-live-print-root] .live-print-chrome { display: none !important; }
  [data-live-print-root] .live-print-page { break-before: page; }
  [data-live-print-root] .live-doc-module { break-inside: avoid; }
  [data-live-print-root] .live-doc-module button { display: none !important; }
  [data-live-print-root] * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

/** Resolves when every renderer is loaded, the fonts are in and chart draws have landed. */
export async function waitForPrintable(settleMs = PRINT_SETTLE_MS): Promise<void> {
  await preloadArchetypes();
  if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready;
  await new Promise((resolve) => setTimeout(resolve, settleMs));
  if (typeof document !== 'undefined' && typeof document.getAnimations === 'function') {
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
  }
}

export type PrintViewProps = {
  brandName: string;
  canvasTitle: string;
  modules: readonly LiveModule[];
  order?: readonly string[];
  /** Open the print dialog once the document is ready. */
  autoPrint?: boolean;
  onClose?: () => void;
  /** Override the wait (tests). */
  settleMs?: number;
};

export function PrintView({
  brandName,
  canvasTitle,
  modules,
  order,
  autoPrint = false,
  onClose,
  settleMs,
}: PrintViewProps) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const sourceLabel = useSourceLabel();
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const document_ = useMemo(() => canvasDocumentOf(modules, order), [modules, order]);
  const asOf = latestAsOf(modules) ?? new Date().toISOString();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(asOf));

  useEffect(() => setHost(document.body), []);

  // The renderers load before anything draws, so no lazy body is caught as a placeholder.
  useEffect(() => {
    let live = true;
    void preloadArchetypes().then(() => {
      if (live) setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    let live = true;
    void waitForPrintable(settleMs).then(() => {
      if (!live) return;
      setReady(true);
      if (autoPrint) window.print();
    });
    return () => {
      live = false;
    };
  }, [loaded, autoPrint, settleMs]);

  if (!host) return null;
  const empty = document_.sections.length === 0 && !document_.brief;

  return createPortal(
    <div
      data-live-print-root=""
      data-print-ready={ready ? 'true' : 'false'}
      data-testid="live-print"
      className="fixed inset-0 z-[100] overflow-y-auto bg-background text-foreground"
    >
      <style>{PRINT_CSS}</style>
      <div className="live-print-chrome sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--live-line)] bg-background/95 px-4 py-2 backdrop-blur">
        <p className={cn(LIVE_TYPE.note, 'mr-auto')} role="status">
          {ready ? canvasTitle : t('live_print_preparing')}
        </p>
        <Button
          size="sm"
          onClick={() => window.print()}
          disabled={!ready}
          data-testid="live-print-print"
        >
          <Printer />
          {t('live_print_save')}
        </Button>
        {onClose ? (
          <Button variant="ghost" size="sm" onClick={onClose} data-testid="live-print-close">
            <X />
            {t('live_print_close')}
          </Button>
        ) : null}
      </div>

      <MotionConfig reducedMotion="always">
        {loaded ? (
          <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-10 px-6 py-8 print:max-w-none print:px-0 print:py-0">
            <section
              className="live-print-cover flex min-h-[70vh] flex-col gap-8 print:min-h-0"
              data-testid="live-print-cover"
            >
              <header className="flex flex-col gap-1">
                <p className={LIVE_TYPE.note} data-testid="live-print-brand">
                  {brandName}
                </p>
                <h1 className={LIVE_TYPE.page}>{canvasTitle}</h1>
                <p className={LIVE_TYPE.note} data-testid="live-print-date">
                  {date}
                </p>
              </header>
              {document_.brief ? (
                <>
                  <DocumentBrief data={document_.brief.data} />
                  <footer
                    className="mt-auto border-t border-[var(--live-line)] pt-2"
                    data-testid="live-print-cover-source"
                  >
                    <p className={LIVE_TYPE.note}>
                      {t('live_print_source', { source: sourceLabel(document_.brief.module) })}
                    </p>
                  </footer>
                </>
              ) : null}
              {empty ? <p className={LIVE_TYPE.text}>{t('live_print_empty')}</p> : null}
            </section>
            <CanvasDocument modules={modules} order={order} mode="print" showBrief={false} />
          </div>
        ) : null}
      </MotionConfig>
    </div>,
    host,
  );
}
