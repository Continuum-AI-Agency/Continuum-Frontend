// The words the remake gesture says, in the two languages Live ships in. The structure's labels and
// the Backend's own sentences (why, blocked, refusals) arrive already in the reader's language; the
// figures (credits, balance, dollars) arrive as numbers and are spelled by the shared Live
// formatter (contracts live/format.ts): "5,000 créditos", "$2.30 USD" (cq 2026-W53 QE-22).

import { formatFigureValue } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type RemakeLocale = 'es' | 'en';

/** A count of credits in the language's marks. */
const count = (value: number, locale: RemakeLocale): string =>
  formatFigureValue(value, 'count', null, locale);

export function remakeLocaleOf(locale: string | null | undefined): RemakeLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useRemakeLocale(): RemakeLocale {
  return remakeLocaleOf(useLocale());
}

type Copy = {
  dropTitle: string;
  dropHint: string;
  dropActive: string;
  inputLabel: string;
  inputPlaceholder: string;
  submit: string;
  notALink: string;
  dialogTitle: string;
  dialogDescription: string;
  reading: string;
  readingHint: string;
  failedTitle: string;
  expired: string;
  reference: (account: string) => string;
  kind: Record<'post' | 'reel' | 'carousel', string>;
  engine: Record<'footage_edit' | 'headless_guided' | 'typeset_stills' | 'organic_draft', string>;
  costTitle: string;
  credits: (credits: number) => string;
  usd: (usd: number) => string;
  balance: (balance: number) => string;
  balanceUnmetered: string;
  balanceUnknown: string;
  costUnread: string;
  draftNote: string;
  cancel: string;
  confirm: (credits: number) => string;
  confirmFree: string;
  confirming: string;
  startedTitle: string;
  refusedTitle: string;
  close: string;
  tryAgain: string;
  requestFailed: string;
};

const ES: Copy = {
  dropTitle: 'Rehacer con un gesto',
  dropHint: 'Arrastra aquí un post o reel público de Instagram y recibe la versión de tu marca.',
  dropActive: 'Suéltalo para leerlo',
  inputLabel: 'Enlace del post o reel',
  inputPlaceholder: 'https://www.instagram.com/reel/…',
  submit: 'Rehacer',
  notALink: 'Eso no es un enlace. Arrastra el enlace de un post o reel, o pégalo abajo.',
  dialogTitle: 'Rehacer para tu marca',
  dialogDescription:
    'Misma estructura, palabras propias: el texto nuevo sale de los datos y la voz de tu marca.',
  reading: 'Leyendo la referencia…',
  readingHint: 'Se descarga el post y se analiza su estructura. Puede tardar un minuto.',
  failedTitle: 'No se pudo leer la referencia',
  expired: 'La lectura venció. Suelta la referencia de nuevo.',
  reference: (account) => `Referencia de @${account}`,
  kind: { post: 'Post', reel: 'Reel', carousel: 'Carrusel' },
  engine: {
    footage_edit: 'Edición con tu propio material',
    headless_guided: 'Reel generado por el director de la marca',
    typeset_stills: 'Gráfico de texto diseñado',
    organic_draft: 'Borrador orgánico, texto primero',
  },
  costTitle: 'Costo',
  credits: (credits) => `${count(credits, 'es')} ${credits === 1 ? 'crédito' : 'créditos'}`,
  usd: (usd) => formatFigureValue(usd, 'currency', 'USD', 'es'),
  balance: (balance) => `Tu saldo: ${count(balance, 'es')} créditos`,
  balanceUnmetered: 'Tu marca no tiene saldo medido: no se cobra ni se bloquea.',
  balanceUnknown: 'No se pudo leer tu saldo.',
  costUnread: 'No se pudo leer el costo, así que todavía no se puede confirmar.',
  draftNote: 'La pieza llega como borrador. Nunca se publica sin pasar por la bandeja.',
  cancel: 'Cancelar',
  confirm: (credits) =>
    `Crear borrador por ${count(credits, 'es')} ${credits === 1 ? 'crédito' : 'créditos'}`,
  confirmFree: 'Crear borrador',
  confirming: 'Creando…',
  startedTitle: 'Borrador en marcha',
  refusedTitle: 'No se creó nada',
  close: 'Cerrar',
  tryAgain: 'Probar con otra referencia',
  requestFailed: 'No se pudo completar el pedido. Prueba de nuevo.',
};

const EN: Copy = {
  dropTitle: 'Remake in one gesture',
  dropHint: 'Drag a public Instagram post or reel here and get your brand’s version of it.',
  dropActive: 'Drop it to read it',
  inputLabel: 'Post or reel link',
  inputPlaceholder: 'https://www.instagram.com/reel/…',
  submit: 'Remake',
  notALink: 'That is not a link. Drag a post or reel link, or paste it below.',
  dialogTitle: 'Remake for your brand',
  dialogDescription:
    'Same structure, your own words: the new text comes from your brand’s data and voice.',
  reading: 'Reading the reference…',
  readingHint: 'The post is fetched and its structure analysed. It can take a minute.',
  failedTitle: 'The reference could not be read',
  expired: 'The read expired. Drop the reference again.',
  reference: (account) => `Reference from @${account}`,
  kind: { post: 'Post', reel: 'Reel', carousel: 'Carousel' },
  engine: {
    footage_edit: 'Edit built from your own footage',
    headless_guided: 'Reel made by the brand’s director',
    typeset_stills: 'Designed text graphic',
    organic_draft: 'Organic draft, text first',
  },
  costTitle: 'Cost',
  credits: (credits) => `${count(credits, 'en')} ${credits === 1 ? 'credit' : 'credits'}`,
  usd: (usd) => formatFigureValue(usd, 'currency', 'USD', 'en'),
  balance: (balance) => `Your balance: ${count(balance, 'en')} credits`,
  balanceUnmetered: 'Your brand has no metered balance: nothing is charged or blocked.',
  balanceUnknown: 'Your balance could not be read.',
  costUnread: 'The cost could not be read, so this cannot be confirmed yet.',
  draftNote: 'The piece arrives as a draft. It is never published without going through the inbox.',
  cancel: 'Cancel',
  confirm: (credits) =>
    `Create draft for ${count(credits, 'en')} ${credits === 1 ? 'credit' : 'credits'}`,
  confirmFree: 'Create draft',
  confirming: 'Creating…',
  startedTitle: 'Draft under way',
  refusedTitle: 'Nothing was created',
  close: 'Close',
  tryAgain: 'Try another reference',
  requestFailed: 'The request could not be completed. Try again.',
};

export const REMAKE_COPY: Record<RemakeLocale, Copy> = { es: ES, en: EN };

export function useRemakeCopy(): Copy {
  return REMAKE_COPY[useRemakeLocale()];
}
