// Shape fixtures for the knowledge map: invented values, no client data (this repo is public).

import type {
  LiveKnowledgeEditResponse,
  LiveKnowledgeItem,
  LiveKnowledgeMapResponse,
} from '@continuum/contracts';

export const KNOWLEDGE_BRAND_ID = '00000000-0000-4000-8000-00000000c0de';

const source = (
  kind: 'brand_profile' | 'learned_fact' | 'platform_read',
  es: string,
  en: string,
) => ({
  kind,
  from: kind === 'learned_fact' ? 'public.live_facts' : 'brand_profiles.brand_profiles',
  ref: 'shape',
  label: { es, en },
});

export const MARGIN_STALE: LiveKnowledgeItem = {
  key: 'margin.sale_margin',
  card: 'margin',
  label: { es: 'Margen por venta', en: 'Margin per sale' },
  value: '35%',
  figure: { label: 'Margen', value: 35, unit: 'percent' },
  source: source('learned_fact', 'Tu respuesta en Live', 'Your answer in Live'),
  asOf: '2026-06-01T00:00:00Z',
  expiresAfterDays: 90,
  expiresAt: '2026-08-30T00:00:00Z',
  status: 'stale',
  confirmPrompt: { es: '¿El margen sigue en 35%?', en: 'Is the margin still 35%?' },
  editable: true,
  factId: '00000000-0000-4000-8000-0000000000f1',
};

const TONE: LiveKnowledgeItem = {
  key: 'voice.tone',
  card: 'voice',
  label: { es: 'Tono', en: 'Tone' },
  value: 'Cálido y directo',
  source: source('brand_profile', 'Perfil de la marca', 'Brand profile'),
  asOf: '2026-11-20T00:00:00Z',
  expiresAfterDays: 365,
  expiresAt: '2027-11-20T00:00:00Z',
  status: 'fresh',
  confirmPrompt: null,
  editable: true,
  factId: null,
};

const AGE: LiveKnowledgeItem = {
  key: 'auto_analysis.age',
  card: 'auto_analysis',
  label: { es: 'Qué edades tienen', en: 'How old they are' },
  value: '25-34 (40%), 35-44 (30%)',
  source: source('platform_read', 'Instagram: audiencia por edad', 'Instagram: audience by age'),
  asOf: '2026-12-01T00:00:00Z',
  expiresAfterDays: 30,
  expiresAt: '2026-12-31T00:00:00Z',
  status: 'fresh',
  confirmPrompt: null,
  editable: false,
  factId: null,
};

const card = (
  key: LiveKnowledgeItem['card'],
  es: string,
  en: string,
  items: LiveKnowledgeItem[],
) => ({
  key,
  title: { es, en },
  items,
  status:
    items.length === 0
      ? ('missing' as const)
      : items.some((i) => i.status === 'stale')
        ? ('stale' as const)
        : ('fresh' as const),
  dependents: [],
});

export const KNOWLEDGE_MAP: LiveKnowledgeMapResponse = {
  map: {
    brandId: KNOWLEDGE_BRAND_ID,
    readAt: '2026-12-03T12:00:00Z',
    unread: [],
    cards: [
      card('voice', 'Voz de marca', 'Brand voice', [TONE]),
      card('audience', 'Audiencia', 'Audience', []),
      card('persona', 'Persona', 'Persona', []),
      card('pmf', 'Producto y mercado (PMF)', 'Product–market fit', []),
      card('margin', 'Margen', 'Margin', [MARGIN_STALE]),
      card('sales_channels', 'Canales de venta', 'Sales channels', []),
      card('documents', 'Documentos', 'Documents', []),
      card('auto_analysis', 'Análisis automáticos', 'Automatic analyses', [AGE]),
    ],
  },
};

export const editAnswer = (value: string, dependents: string[]): LiveKnowledgeEditResponse => ({
  item: {
    ...MARGIN_STALE,
    value,
    status: 'fresh',
    confirmPrompt: null,
    asOf: '2026-12-03T12:00:00Z',
    source: source('learned_fact', 'Editado en Live', 'Edited in Live'),
  },
  fact: {
    id: '00000000-0000-4000-8000-0000000000f2',
    brandId: KNOWLEDGE_BRAND_ID,
    text: `Margen por venta: ${value}`,
    category: 'economics',
    source: 'user',
    questionKey: 'knowledge:margin.sale_margin',
    createdAt: '2026-12-03T12:00:00Z',
    updatedAt: '2026-12-03T12:00:00Z',
    archived: false,
  },
  dependents: dependents.map((moduleId) => ({
    moduleId,
    type: 'paid-cost-per-result',
    refreshed: true,
  })),
});
