'use client';

// The print route's client half: reads the canvas to print (the brand's Now canvas, or the saved
// one named by `?canvasId=`) the way the Live page does, keeps only the client's modules when the
// print was asked from the client view, and hands it to the print layout.

import { snapshotModulesFor } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useLiveCanvas } from '@/lib/live/api';
import { LIVE_TYPE } from '../layout/typeScale';
import { PrintView } from './PrintView';

export type LivePrintCanvasProps = {
  brandId: string;
  brandName: string;
  canvasId: string | null;
  view: 'agency' | 'client';
  autoPrint: boolean;
};

/** Where "Descargar PDF" sends the person: this canvas's print view, printing on arrival. */
export function livePrintHref(canvasId: string | null, clientView = false): string {
  const params = new URLSearchParams();
  if (canvasId) params.set('canvasId', canvasId);
  if (clientView) params.set('view', 'client');
  const query = params.toString();
  return `/dashboard/print${query ? `?${query}` : ''}`;
}

export function LivePrintCanvas({
  brandId,
  brandName,
  canvasId,
  view,
  autoPrint,
}: LivePrintCanvasProps) {
  const t = useTranslations('dashboard');
  const query = useLiveCanvas(brandId, canvasId);
  if (query.isPending) {
    return (
      <p className={`p-8 ${LIVE_TYPE.note}`} role="status">
        {t('live_print_preparing')}
      </p>
    );
  }
  if (query.isError) {
    return (
      <p className={`p-8 ${LIVE_TYPE.text}`} role="alert" data-testid="live-print-error">
        {t('live_print_error')}
      </p>
    );
  }
  const { canvas, modules } = query.data;
  const shown = view === 'client' ? snapshotModulesFor(modules, 'client') : modules;
  return (
    <PrintView
      brandName={brandName}
      canvasTitle={canvas.kind === 'now' ? t('live_canvases_now') : canvas.name}
      modules={shown}
      order={canvas.moduleIds}
      autoPrint={autoPrint}
      onClose={() => (window.opener ? window.close() : window.history.back())}
    />
  );
}
