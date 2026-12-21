// Continuum Live catalog — tracking (stage 5): the health of the brand's server-side conversion
// tracking, the Meta Conversions API the Backend sends through.
//
// Mappers: Continuum-Backend/App/live/catalog/tracking/ — each reads what the Backend's own
// /api/paid/conversions routes answer (CAPI_ROUTES in paid/conversions-api.ts): the chosen pixel
// and test mode (settings), the newest 50 sends with Meta's own count of events received
// (deliveries), and the inbound webhooks that feed them (sources). The browser pixel's own event
// stream is not read anywhere in Continuum, so these modules speak of server events only.

import type { LiveCatalogEntry, LiveLocalized } from '../catalog';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

const META = { integration: 'meta_ads' } as const;

export const LIVE_TRACKING_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'tracking-capi-setup',
    product: 'performance',
    archetype: 'alert',
    title: t(
      'Conversions API: píxel elegido y modo de prueba, hoy',
      'Conversions API: chosen pixel and test mode, today',
    ),
    question: t(
      '¿Están configurados los eventos de servidor hacia el píxel de Meta?',
      'Are server events set up to reach the Meta pixel?',
    ),
    size: 'S',
    kind: 'alert',
    source: { surface: 'http', endpoint: '/api/paid/conversions/settings' },
    params: ['locale'],
    requires: META,
    keywords: ['píxel', 'pixel', 'capi', 'medición', 'tracking', 'eventos de servidor'],
  },
  {
    type: 'tracking-capi-deliveries',
    product: 'performance',
    archetype: 'kpi_strip',
    title: t(
      'Conversions API: envíos, eventos recibidos por Meta y fallos, últimos 50 envíos',
      'Conversions API: sends, events Meta received and failures, last 50 sends',
    ),
    question: t(
      '¿Meta está recibiendo los eventos de conversión que le mandamos?',
      'Is Meta receiving the conversion events we send it?',
    ),
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: '/api/paid/conversions/deliveries' },
    params: ['locale'],
    requires: META,
    keywords: ['píxel', 'pixel', 'capi', 'medición', 'tracking'],
  },
  {
    type: 'tracking-capi-delivery-feed',
    product: 'performance',
    archetype: 'feed',
    title: t(
      'Conversions API: últimos 25 envíos y su resultado',
      'Conversions API: latest 25 sends and their result',
    ),
    question: t(
      '¿Qué eventos mandamos a Meta hace poco y alguno falló?',
      'Which events did we send Meta lately, and did any fail?',
    ),
    size: 'M',
    kind: 'read',
    source: { surface: 'http', endpoint: '/api/paid/conversions/deliveries' },
    params: ['locale'],
    requires: META,
  },
  {
    type: 'tracking-capi-sources',
    product: 'performance',
    archetype: 'table',
    title: t(
      'Webhooks de conversión: evento, estado y última llegada, hoy',
      'Conversion webhooks: event, status and last arrival, today',
    ),
    question: t(
      '¿Siguen llegando las conversiones de mis webhooks (CRM, checkout)?',
      'Are conversions still arriving from my webhooks (CRM, checkout)?',
    ),
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: '/api/paid/conversions/sources' },
    params: ['locale'],
    requires: META,
  },
];
