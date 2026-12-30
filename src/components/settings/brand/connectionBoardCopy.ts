// The words the connections board says, Spanish first. Kept beside the board (like Live's copy
// files) so the plain-language problems and their fixes read as one list per language.

import { useLocale } from 'next-intl';
import type { BoardFix, BoardProblem, BoardRowId, BoardStatus } from './connectionBoard';

export type BoardLocale = 'es' | 'en';

export const boardLocaleOf = (locale: string | null | undefined): BoardLocale =>
  locale?.toLowerCase().startsWith('en') ? 'en' : 'es';

type BoardCopy = {
  label: Record<BoardRowId, string>;
  /** What the accounts of a row are called, for the empty line. */
  status: Record<BoardStatus, string>;
  problem: (problem: BoardProblem, platform: string, broken: number) => string;
  fix: Record<BoardFix, string>;
  noAccounts: string;
  noSources: string;
  /** How many accounts (or sales sources) the brand uses on a platform. */
  accountCount: (n: number) => string;
  sourceCount: (n: number) => string;
  addAccount: string;
  addSource: string;
  showAll: (n: number) => string;
  showFewer: string;
  broken: string;
  via: (name: string) => string;
  ads: string;
  paused: string;
  lastSync: (when: string) => string;
  linked: (when: string) => string;
  noDataYet: string;
  counts: (c: { connected: number; attention: number; off: number }) => string;
  manage: string;
  listLabel: string;
  /** An account linked twice (mockup 04, approved 2026-12-29). */
  twin: {
    pill: string;
    note: string;
    owner: (name: string | null) => string;
    renewed: (date: string) => string;
    lastTime: (date: string) => string;
    granted: string;
    lacking: string;
    expired: string;
    readHere: string;
    notUsed: string;
    pillRead: string;
    pillUnused: string;
    remove: string;
    reconnect: string;
    removed: string;
    removeFailed: string;
    /** The Backend refused: the person is neither an owner/admin of the brand nor the login's owner. */
    removeNotAllowed: string;
    /** The Backend refused: scheduled posts still publish through the link. */
    removeScheduled: string;
    /** The Backend refused: reads take this link now (the twins changed since the board loaded). */
    removeStale: string;
  };
};

const LABEL_COMMON = {
  metaAds: 'Meta Ads',
  instagram: 'Instagram',
  googleAds: 'Google Ads',
  tiktok: 'TikTok',
  googleAnalytics: 'Google Analytics',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  x: 'X',
  threads: 'Threads',
  amazonAds: 'Amazon Ads',
  dv360: 'DV360',
  openai: 'OpenAI Ads',
} as const;

const ES: BoardCopy = {
  label: { ...LABEL_COMMON, facebookPage: 'Página de Facebook', crm: 'CRM u hoja de ventas' },
  status: {
    connected: 'Conectado',
    attention: 'Necesita atención',
    off: 'Sin conectar',
    loading: 'Revisando…',
  },
  problem: (problem, platform, broken) => {
    switch (problem) {
      case 'not_linked':
        return `Esta marca no tiene ${platform} conectado, así que Continuum no puede leer sus datos.`;
      case 'token_expired':
        return `Venció el permiso de ${platform}. Los datos no se actualizan hasta que vuelvas a conectarlo.`;
      case 'account_broken':
        return broken === 1
          ? 'Una cuenta dejó de responder. Vuelve a conectarla para seguir leyendo sus datos.'
          : `${broken} cuentas dejaron de responder. Vuelve a conectarlas para seguir leyendo sus datos.`;
      case 'crm_none':
        return 'Aún no llegan ventas de tu CRM u hoja. Conéctalo para medir ventas reales, no solo clics.';
      case 'crm_paused':
        return 'Tus fuentes de ventas están pausadas: no se está recibiendo nada.';
      case 'crm_silent':
        return 'La fuente está lista, pero todavía no ha llegado ningún dato.';
      case 'crm_unreadable':
        return 'No pudimos revisar tus fuentes de ventas en este momento.';
    }
  },
  fix: {
    connect: 'Conectar',
    reconnect: 'Reconectar',
    choose: 'Elegir cuentas',
    crm_setup: 'Configurar',
    crm_review: 'Revisar',
  },
  noAccounts: 'Ninguna cuenta elegida para esta marca',
  noSources: 'Ninguna fuente configurada',
  accountCount: (n) => `${n} ${n === 1 ? 'cuenta' : 'cuentas'}`,
  sourceCount: (n) => `${n} ${n === 1 ? 'fuente' : 'fuentes'}`,
  addAccount: 'Agregar cuenta',
  addSource: 'Agregar fuente',
  showAll: (n) => `Ver las ${n}`,
  showFewer: 'Ver menos',
  broken: 'Vuelve a conectarla',
  via: (name) => `vía ${name}`,
  ads: 'Anuncios',
  paused: 'pausada',
  lastSync: (when) => `Última sincronización ${when}`,
  linked: (when) => `Vinculada ${when}`,
  noDataYet: 'Sin datos recibidos aún',
  counts: ({ connected, attention, off }) =>
    [
      `${connected} ${connected === 1 ? 'conectada' : 'conectadas'}`,
      attention > 0 ? `${attention} ${attention === 1 ? 'necesita' : 'necesitan'} atención` : null,
      off > 0 ? `${off} sin conectar` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  manage: 'Elegir cuentas',
  listLabel: 'Conexiones de la marca',
  twin: {
    pill: 'Conectada dos veces',
    note: 'Esta cuenta está conectada dos veces. Leemos siempre la conexión al día.',
    owner: (name) => (name ? `Conexión de ${name}` : 'Tu conexión'),
    renewed: (date) => `renovada el ${date}`,
    lastTime: (date) => `última vez el ${date}`,
    granted: 'Tiene el permiso para leer alcance e interacciones.',
    lacking: 'Le falta el permiso para leer alcance e interacciones.',
    expired: 'Su sesión venció.',
    readHere: 'De aquí se lee.',
    notUsed: 'Ya no se usa para leer.',
    pillRead: 'Se lee de aquí',
    pillUnused: 'No se usa',
    remove: 'Quitar esta conexión',
    reconnect: 'Volver a conectar',
    removed: 'Quitaste la conexión que no se usaba.',
    removeFailed: 'No se pudo quitar la conexión. Prueba de nuevo.',
    removeNotAllowed:
      'No se quitó. Solo quien conectó esta cuenta o un administrador de la marca puede quitarla.',
    removeScheduled:
      'No se quitó: hay publicaciones programadas que salen por esta conexión. Muévelas primero.',
    removeStale: 'No se quitó: las conexiones cambiaron. Revisa cuál se lee ahora.',
  },
};

const EN: BoardCopy = {
  label: { ...LABEL_COMMON, facebookPage: 'Facebook page', crm: 'CRM or sales sheet' },
  status: {
    connected: 'Connected',
    attention: 'Needs attention',
    off: 'Not connected',
    loading: 'Checking…',
  },
  problem: (problem, platform, broken) => {
    switch (problem) {
      case 'not_linked':
        return `This brand has no ${platform} connected, so Continuum can't read its data.`;
      case 'token_expired':
        return `The ${platform} permission expired. Data stops updating until you reconnect it.`;
      case 'account_broken':
        return broken === 1
          ? 'One account stopped responding. Reconnect it to keep reading its data.'
          : `${broken} accounts stopped responding. Reconnect them to keep reading their data.`;
      case 'crm_none':
        return 'No sales arrive from your CRM or sheet yet. Connect it to measure real sales, not just clicks.';
      case 'crm_paused':
        return 'Your sales sources are paused: nothing is being received.';
      case 'crm_silent':
        return 'The source is ready, but no data has arrived yet.';
      case 'crm_unreadable':
        return "We couldn't check your sales sources right now.";
    }
  },
  fix: {
    connect: 'Connect',
    reconnect: 'Reconnect',
    choose: 'Choose accounts',
    crm_setup: 'Set up',
    crm_review: 'Review',
  },
  noAccounts: 'No account chosen for this brand',
  noSources: 'No source set up',
  accountCount: (n) => `${n} ${n === 1 ? 'account' : 'accounts'}`,
  sourceCount: (n) => `${n} ${n === 1 ? 'source' : 'sources'}`,
  addAccount: 'Add account',
  addSource: 'Add source',
  showAll: (n) => `Show all ${n}`,
  showFewer: 'Show fewer',
  broken: 'Needs reconnecting',
  via: (name) => `via ${name}`,
  ads: 'Ads',
  paused: 'paused',
  lastSync: (when) => `Last synced ${when}`,
  linked: (when) => `Linked ${when}`,
  noDataYet: 'No data received yet',
  counts: ({ connected, attention, off }) =>
    [
      `${connected} connected`,
      attention > 0 ? `${attention} need${attention === 1 ? 's' : ''} attention` : null,
      off > 0 ? `${off} not connected` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  manage: 'Choose accounts',
  listLabel: 'Brand connections',
  twin: {
    pill: 'Connected twice',
    note: 'This account is connected twice. We always read the up-to-date connection.',
    owner: (name) => (name ? `${name}’s connection` : 'Your connection'),
    renewed: (date) => `renewed on ${date}`,
    lastTime: (date) => `last renewed on ${date}`,
    granted: 'It has the permission to read reach and engagement.',
    lacking: 'It lacks the permission to read reach and engagement.',
    expired: 'Its login expired.',
    readHere: 'Reads come from here.',
    notUsed: 'It is no longer used for reading.',
    pillRead: 'Read from here',
    pillUnused: 'Not used',
    remove: 'Remove this connection',
    reconnect: 'Reconnect',
    removed: 'You removed the unused connection.',
    removeFailed: 'The connection could not be removed. Try again.',
    removeNotAllowed:
      'Not removed. Only the person who connected this account or a brand admin can remove it.',
    removeScheduled:
      'Not removed: scheduled posts publish through this connection. Move them first.',
    removeStale: 'Not removed: the connections changed. Check which one is read now.',
  },
};

export const boardCopy = (locale: BoardLocale): BoardCopy => (locale === 'en' ? EN : ES);

export function useBoardCopy(): { copy: BoardCopy; locale: BoardLocale } {
  const locale = boardLocaleOf(useLocale());
  return { copy: boardCopy(locale), locale };
}
