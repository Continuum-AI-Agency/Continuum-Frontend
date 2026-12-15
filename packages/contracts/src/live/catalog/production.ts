// Continuum Live catalog — production (stage 5): what the Forge rendered and where it went, and a
// CAD model's contents.
//
// Mappers: Continuum-Backend/App/live/catalog/production/ (one per `type`, each calling the SAME
// MCP handler the source names):
//
//   Forge  forge_query action=jobs (the brand's newest 50 renders: status, template, outputs, and
//          the Meta delivery receipt of each) and action=sources (the uploaded projects and their
//          parse / publish state). A render's ad performance is not read here: the receipt names
//          the ad, and the ad's figures are the Meta modules'.
//   CAD    cad_query action=entities on one model's current revision. No read lists a brand's CAD
//          models, so the module takes `assetId` and asks for it when it has none.

import type { LiveCatalogEntry, LiveLocalized } from '../catalog';
import type { LiveSource } from '../envelope';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

const forge = (action: string): LiveSource => ({ surface: 'mcp', tool: 'forge_query', action });
/** forge_query is a Performance+ tool (requiresProduct paid_media). */
const FORGE_PLAN = { plan: 'performance_plus' } as const;

export const LIVE_PRODUCTION_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: 'forge-renders-by-status',
    product: 'creative',
    archetype: 'breakdown',
    title: t(
      'Forge: renders por estado, últimos 50 renders',
      'Forge: renders by status, last 50 renders',
    ),
    question: t(
      '¿Cuántos renders del Forge terminaron, siguen en curso o fallaron?',
      'How many Forge renders finished, are still running or failed?',
    ),
    size: 'M',
    kind: 'read',
    source: forge('jobs'),
    params: ['templateKey', 'locale'],
    requires: FORGE_PLAN,
    keywords: ['render', 'plantilla', 'template', 'after effects'],
  },
  {
    type: 'forge-recent-renders',
    product: 'creative',
    archetype: 'media_grid',
    title: t(
      'Forge: últimos 12 renders con su estado',
      'Forge: latest 12 renders with their status',
    ),
    question: t('¿Qué produjo el Forge últimamente?', 'What did the Forge produce lately?'),
    size: 'L',
    kind: 'read',
    source: forge('jobs'),
    params: ['templateKey', 'setId', 'locale'],
    requires: FORGE_PLAN,
  },
  {
    type: 'forge-renders-by-template',
    product: 'creative',
    archetype: 'ranked_list',
    title: t(
      'Forge: renders por plantilla, últimos 50 renders',
      'Forge: renders by template, last 50 renders',
    ),
    question: t(
      '¿Qué plantillas del Forge producen más piezas?',
      'Which Forge templates produce the most pieces?',
    ),
    size: 'M',
    kind: 'read',
    source: forge('jobs'),
    params: ['locale'],
    requires: FORGE_PLAN,
  },
  {
    type: 'forge-meta-delivery',
    product: 'creative',
    archetype: 'breakdown',
    title: t(
      'Forge: entregas a Meta por estado, últimos 50 renders',
      'Forge: deliveries to Meta by status, last 50 renders',
    ),
    question: t(
      '¿Cuántas piezas del Forge llegaron a Meta como anuncio, y cuántas fallaron?',
      'How many Forge pieces reached Meta as an ad, and how many failed?',
    ),
    size: 'M',
    kind: 'read',
    source: forge('jobs'),
    params: ['templateKey', 'locale'],
    requires: FORGE_PLAN,
  },
  {
    type: 'forge-uploads',
    product: 'creative',
    archetype: 'table',
    title: t(
      'Forge: proyectos subidos, estado de lectura y publicación, últimos 20',
      'Forge: uploaded projects, parse and publish state, latest 20',
    ),
    question: t(
      '¿Qué proyectos subí al Forge y cuáles ya son plantillas?',
      'Which projects did I upload to the Forge, and which are templates yet?',
    ),
    size: 'L',
    kind: 'read',
    source: forge('sources'),
    params: ['locale'],
    requires: FORGE_PLAN,
  },
  {
    type: 'cad-model-entities',
    product: 'creative',
    archetype: 'breakdown',
    title: t(
      'CAD: entidades del modelo por tipo, revisión actual',
      'CAD: model entities by kind, current revision',
    ),
    question: t('¿De qué está hecho este modelo CAD?', 'What is this CAD model made of?'),
    size: 'M',
    kind: 'read',
    source: { surface: 'mcp', tool: 'cad_query', action: 'entities' },
    params: ['assetId', 'locale'],
  },
];
