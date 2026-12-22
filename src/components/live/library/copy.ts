// The words the Module library says, in the two languages Live ships in (Spanish first). Titles,
// questions and chip labels arrive from the Backend in both languages; the reader's locale (next-intl)
// picks one.

import type { LiveLocale, LiveLocalized } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export function libraryLocaleOf(locale: string | null | undefined): LiveLocale {
  const lower = locale?.toLowerCase() ?? '';
  return lower.startsWith('en') ? 'en' : 'es';
}

export function useLibraryLocale(): LiveLocale {
  return libraryLocaleOf(useLocale());
}

export const say = (text: LiveLocalized, locale: LiveLocale): string => text[locale];

/** Platform names as people say them (integration keys from the catalog). */
export const PLATFORM_NAMES: Readonly<Record<string, string>> = {
  meta_ads: 'Meta Ads',
  google_ads: 'Google Ads',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  ga4: 'Google Analytics',
  linkedin_ads: 'LinkedIn Ads',
  tiktok_ads: 'TikTok Ads',
  openai_ads: 'ChatGPT Ads',
};

export const platformName = (key: string) => PLATFORM_NAMES[key] ?? key;

export type LibraryCopy = {
  title: string;
  subtitle: string;
  back: string;
  search: string;
  all: string;
  useCases: string;
  onlyReady: string;
  count: (shown: number) => string;
  empty: string;
  failed: string;
  retry: string;
  showAll: (count: number) => string;
  showLess: string;
  reads: (platforms: string) => string;
  ownData: string;
  needsConnection: string;
  connect: string;
  add: string;
  configure: string;
  preview: string;
  sampleNote: string;
  configTitle: string;
  window: string;
  size: string;
  sizes: Record<'S' | 'M' | 'L' | 'XL', string>;
  canvas: string;
  now: string;
  addToCanvas: string;
  adding: string;
  added: (canvas: string) => string;
  addFailed: string;
  cancel: string;
  configLoading: string;
  nothingToConfigure: string;
  action: string;
};

export const LIBRARY_COPY: Record<LiveLocale, LibraryCopy> = {
  es: {
    title: 'Biblioteca de módulos',
    subtitle: 'Mira cómo se ve cada módulo antes de agregarlo, ajústalo y elige en qué lienzo va.',
    back: 'Volver a Live',
    search: 'Buscar un módulo',
    all: 'Todos',
    useCases: 'Para qué sirve',
    onlyReady: 'Solo los que puedo usar ya',
    count: (shown) => `${shown} ${shown === 1 ? 'módulo' : 'módulos'}`,
    empty: 'Ningún módulo coincide con la búsqueda.',
    failed: 'No se pudo cargar la biblioteca.',
    retry: 'Reintentar',
    showAll: (count) => `Ver los ${count}`,
    showLess: 'Ver menos',
    reads: (platforms) => `Lee ${platforms}`,
    ownData: 'Usa los datos de Continuum',
    needsConnection: 'Necesita conexión',
    connect: 'Conectar',
    add: 'Agregar',
    configure: 'Configurar y agregar',
    preview: 'Vista previa',
    sampleNote: 'Datos de ejemplo: al agregarlo lee tus cifras reales.',
    configTitle: 'Configurar módulo',
    window: 'Ventana',
    size: 'Tamaño',
    sizes: { S: 'Chico', M: 'Mediano', L: 'Grande', XL: 'Ancho completo' },
    canvas: 'Lienzo',
    now: 'Ahora',
    addToCanvas: 'Agregar al lienzo',
    adding: 'Agregando…',
    added: (canvas) => `Agregado a ${canvas}.`,
    addFailed: 'No se pudo agregar el módulo.',
    cancel: 'Cancelar',
    configLoading: 'Cargando opciones…',
    nothingToConfigure: 'Este módulo no tiene opciones: se agrega tal cual.',
    action: 'Acción',
  },
  en: {
    title: 'Module library',
    subtitle: 'See how each module looks before adding it, adjust it and pick the canvas it goes on.',
    back: 'Back to Live',
    search: 'Search a module',
    all: 'All',
    useCases: 'What it is for',
    onlyReady: 'Only what I can use now',
    count: (shown) => `${shown} ${shown === 1 ? 'module' : 'modules'}`,
    empty: 'No module matches the search.',
    failed: 'The library could not load.',
    retry: 'Retry',
    showAll: (count) => `See all ${count}`,
    showLess: 'See less',
    reads: (platforms) => `Reads ${platforms}`,
    ownData: "Uses Continuum's own data",
    needsConnection: 'Needs a connection',
    connect: 'Connect',
    add: 'Add',
    configure: 'Configure and add',
    preview: 'Preview',
    sampleNote: 'Sample data: once added it reads your real figures.',
    configTitle: 'Configure module',
    window: 'Window',
    size: 'Size',
    sizes: { S: 'Small', M: 'Medium', L: 'Large', XL: 'Full width' },
    canvas: 'Canvas',
    now: 'Now',
    addToCanvas: 'Add to canvas',
    adding: 'Adding…',
    added: (canvas) => `Added to ${canvas}.`,
    addFailed: 'The module could not be added.',
    cancel: 'Cancel',
    configLoading: 'Loading options…',
    nothingToConfigure: 'This module has no options: it is added as it is.',
    action: 'Action',
  },
};

export function useLibraryCopy(): LibraryCopy {
  return LIBRARY_COPY[useLibraryLocale()];
}
