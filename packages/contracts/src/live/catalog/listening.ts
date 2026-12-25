// Continuum Live V3 — lane listening (F36 Escucha en vivo): its module catalog entries.
// Mapper: Continuum-Backend/App/live/listening/mappers.ts — every entry here has one.
//
// One `feed` module over what is said about the brand and its tracked competitors, newest first,
// each item toned by the sentiment the listening classifier stored. Its source is the lane's own
// HTTP read, so a completed agent tool call never auto-places it. Replying is not a module: the
// Listening sheet files a proposed Action in the inbox (organic_inbox_reply).

import type { LiveCatalogEntry, LiveLocalized } from '../catalog';
import { LIVE_LISTENING_FEED_TYPE, LIVE_LISTENING_HTTP_PATHS } from '../listening';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

export const LIVE_LISTENING_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: LIVE_LISTENING_FEED_TYPE,
    product: 'organic',
    archetype: 'feed',
    title: t('Escucha en vivo', 'Live listening'),
    question: t(
      '¿Qué se dice ahora de la marca y de la competencia, y cómo suena?',
      'What is being said right now about the brand and the competition, and how does it sound?',
    ),
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: LIVE_LISTENING_HTTP_PATHS.feed },
    params: ['sentiment', 'scope'],
  },
];
