'use client';

// The print route's client half: reads the canvas to print (the brand's Now canvas, or the saved
// one named by `?canvasId=`) the way the Live page does and hands it to the print layout.

import { useTranslations } from 'next-intl';
import { useLiveCanvas } from '@/lib/live/api';
import { LIVE_TYPE } from '../layout/typeScale';
import { PrintView } from './PrintView';

export type LivePrintCanvasProps = {
  brandId: string;
  brandName: string;
  canvasId: string | null;
  autoPrint: boolean;
};

/** Where "Descargar PDF" sends the person: this canvas's print view, printing on arrival. */
export function livePrintHref(canvasId: string | null): string {
  if (!canvasId) return '/dashboard/print';
  return `/dashboard/print?${new URLSearchParams({ canvasId }).toString()}`;
}

export function LivePrintCanvas({ brandId, brandName, canvasId, autoPrint }: LivePrintCanvasProps) {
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
  return (
    <PrintView
      brandName={brandName}
      canvasTitle={canvas.kind === 'now' ? t('live_canvases_now') : canvas.name}
      modules={modules}
      order={canvas.moduleIds}
      autoPrint={autoPrint}
      onClose={() => (window.opener ? window.close() : window.history.back())}
    />
  );
}
