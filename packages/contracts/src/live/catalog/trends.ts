// Continuum Live V3 — lane trends (F35 Radar de tendencias): its module catalog entries.
// Mapper: Continuum-Backend/App/live/trends/mappers.ts — every entry here has one.
//
// The radar ranks what is growing: the hashtags, sounds and formats discovered for the brand by
// week-over-week growth (organic.trend_signals, the store intel_trend_discovery answers from), then
// the topics of the brand's weekly trends report (what trends_manage serves) by the model's own
// confidence. The source is the lane's own HTTP read, so a completed trends_manage call does not
// auto-place it; the "hazme un creativo de esto" button lives on the Frontend radar sheet, which
// shows the credit cost (billing_status) before it files anything in the inbox.

import type { LiveCatalogEntry, LiveLocalized } from '../catalog';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

export const LIVE_TRENDS_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'trend-radar',
    product: 'organic',
    archetype: 'ranked_list',
    title: t('Radar de tendencias', 'Trend radar'),
    question: t(
      '¿Qué hashtags y temas están creciendo en mi rubro?',
      'Which hashtags and topics are growing in my niche?',
    ),
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: '/api/live/trends/radar' },
    params: [],
  },
];
