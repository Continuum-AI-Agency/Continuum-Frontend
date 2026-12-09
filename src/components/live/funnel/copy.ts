// The words the offline-sales upload and the funnel-to-sale offer say, in es and en.

import { useLocale } from 'next-intl';

export type FunnelLocale = 'es' | 'en';

export const funnelLocaleOf = (locale: string | null | undefined): FunnelLocale =>
  locale?.toLowerCase().startsWith('es') ? 'es' : 'en';

type FunnelCopy = {
  uploadTitle: string;
  uploadHelp: string;
  columns: string;
  chooseFile: string;
  currency: string;
  preview: (ok: number, bad: number) => string;
  fatal: string;
  upload: string;
  uploading: string;
  done: (accepted: number, replaced: number, from: string | null, to: string | null) => string;
  rejectedLine: (line: number, reason: string) => string;
  failed: string;
  offerTitle: string;
  offerButton: string;
};

const ES: FunnelCopy = {
  uploadTitle: 'Carga tus ventas',
  uploadHelp:
    'Un CSV por día y canal. El embudo llega hasta la venta con lo que cargues; volver a cargar un día lo reemplaza.',
  columns:
    'Columnas: fecha, canal, y al menos una de leads, conversaciones, citas, ventas, ingresos.',
  chooseFile: 'Elegir archivo CSV',
  currency: 'Moneda',
  preview: (ok, bad) => `${ok} filas listas${bad > 0 ? `, ${bad} con problemas` : ''}.`,
  fatal: 'El archivo no se puede leer',
  upload: 'Cargar ventas',
  uploading: 'Cargando…',
  done: (accepted, replaced, from, to) =>
    `Listo: ${accepted} filas${replaced > 0 ? ` (${replaced} reemplazadas)` : ''}${from && to ? `, del ${from} al ${to}` : ''}.`,
  rejectedLine: (line, reason) => `Línea ${line}: ${reason}`,
  failed: 'No se pudo cargar. Inténtalo de nuevo.',
  offerTitle: 'El embudo termina donde terminan los datos',
  offerButton: 'Cargar ventas (CSV)',
};

const EN: FunnelCopy = {
  uploadTitle: 'Upload your sales',
  uploadHelp:
    'One CSV row per day and channel. The funnel reaches the sale with what you upload; uploading a day again replaces it.',
  columns:
    'Columns: date, channel, and at least one of leads, conversations, appointments, sales, revenue.',
  chooseFile: 'Choose a CSV file',
  currency: 'Currency',
  preview: (ok, bad) => `${ok} rows ready${bad > 0 ? `, ${bad} with problems` : ''}.`,
  fatal: 'The file cannot be read',
  upload: 'Upload sales',
  uploading: 'Uploading…',
  done: (accepted, replaced, from, to) =>
    `Done: ${accepted} rows${replaced > 0 ? ` (${replaced} replaced)` : ''}${from && to ? `, ${from} to ${to}` : ''}.`,
  rejectedLine: (line, reason) => `Line ${line}: ${reason}`,
  failed: 'Could not upload. Try again.',
  offerTitle: 'The funnel ends where the data ends',
  offerButton: 'Upload sales (CSV)',
};

export function funnelCopy(locale: FunnelLocale): FunnelCopy {
  return locale === 'es' ? ES : EN;
}

export function useFunnelLocale(): FunnelLocale {
  return funnelLocaleOf(useLocale());
}

export function useFunnelCopy(): FunnelCopy {
  return funnelCopy(useFunnelLocale());
}
