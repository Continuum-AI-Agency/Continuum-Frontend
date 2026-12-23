import { describe, expect, it } from 'bun:test';
import { ArchetypeDataSchemas } from '../archetypes';
import { liveCatalogEntrySchema } from '../catalog';
import { LIVE_COMPOSED_CATALOG } from '../catalog/composed';
import {
  LIVE_COMPOSED_VIEW_ARG,
  LIVE_COMPOSED_VIEW_TYPE,
  type LiveComposedView,
  liveComposedCitationsOf,
  liveComposedNarrativeOf,
  liveComposedRefsOf,
  liveComposedViewDraftSchema,
  liveComposedViewOf,
  liveComposedViewSchema,
} from './composed';

const VIEW: LiveComposedView = {
  version: 1,
  title: { es: 'Gasto de la semana', en: 'Spend this week' },
  question: '¿Cuánto gastamos?',
  columns: 2,
  figures: [
    {
      id: 'spend',
      label: 'Gasto',
      value: 12450.5,
      unit: 'currency',
      currency: 'MXN',
      window: { since: '2026-12-02', until: '2026-12-08' },
      source: {
        tool: 'get_key_metrics',
        argsHash: '0123456789abcdef',
        asOf: '2026-12-09T10:00:00.000Z',
      },
    },
  ],
  blocks: [
    { id: 'k', kind: 'kpi', figure: 'spend' },
    { id: 't', kind: 'text', body: 'Gastamos {{spend}} en la semana.' },
  ],
};

describe('LiveComposedView', () => {
  it('parses a view; a draft source names only tool and action', () => {
    expect(liveComposedViewSchema.parse(VIEW)).toEqual(VIEW);
    const draft = {
      ...VIEW,
      figures: VIEW.figures.map((figure) => ({ ...figure, source: { tool: figure.source.tool } })),
    };
    expect(liveComposedViewDraftSchema.safeParse(draft).success).toBe(true);
    expect(liveComposedViewSchema.safeParse(draft).success).toBe(false);
    expect(liveComposedViewDraftSchema.safeParse(VIEW).success).toBe(false);
  });

  it('is strict: no free code, no extra keys, no unknown kinds, at most eight blocks', () => {
    expect(liveComposedViewSchema.safeParse({ ...VIEW, html: '<div/>' }).success).toBe(false);
    expect(
      liveComposedViewSchema.safeParse({
        ...VIEW,
        blocks: [{ id: 'c', kind: 'vega', spec: {} }],
      }).success,
    ).toBe(false);
    expect(
      liveComposedViewSchema.safeParse({
        ...VIEW,
        blocks: [{ id: 'k', kind: 'kpi', figure: 'spend', color: 'red' }],
      }).success,
    ).toBe(false);
    const nine = Array.from({ length: 9 }, (_, i) => ({
      id: `k${i}`,
      kind: 'kpi',
      figure: 'spend',
    }));
    expect(liveComposedViewSchema.safeParse({ ...VIEW, blocks: nine }).success).toBe(false);
  });

  it('a block holds no number of its own: values live only in the figures table', () => {
    expect(
      liveComposedViewSchema.safeParse({
        ...VIEW,
        blocks: [{ id: 'k', kind: 'kpi', figure: 12450.5 }],
      }).success,
    ).toBe(false);
  });

  it('reads the refs a block cites, and citations out of a text', () => {
    expect(liveComposedCitationsOf('A {{spend}} y {{ cpr_7d }}.')).toEqual(['spend', 'cpr_7d']);
    expect(VIEW.blocks.map(liveComposedRefsOf)).toEqual([['spend'], ['spend']]);
  });

  it('reads the view back off a composed-view module, and only off one', () => {
    const spec = { tool: 'compose_view', args: { [LIVE_COMPOSED_VIEW_ARG]: VIEW } };
    expect(liveComposedViewOf({ type: LIVE_COMPOSED_VIEW_TYPE, spec })).toEqual(VIEW);
    expect(liveComposedViewOf({ type: 'paid-top-campaigns', spec })).toBeNull();
  });

  it('renders as a narrative payload the current renderer draws', () => {
    const narrative = ArchetypeDataSchemas.narrative.parse(liveComposedNarrativeOf(VIEW, 'en'));
    expect(narrative.headline).toBe('Spend this week');
    expect(narrative.paragraphs).toEqual(['Gastamos $12,451 MXN en la semana.']);
    expect(narrative.figures?.[0]).toMatchObject({
      value: 12450.5,
      currency: 'MXN',
      asOf: '2026-12-08',
    });
  });

  it('has one catalog entry with no read of its own', () => {
    const [entry] = LIVE_COMPOSED_CATALOG;
    expect(liveCatalogEntrySchema.parse(entry)).toEqual(entry);
    expect(entry?.type).toBe(LIVE_COMPOSED_VIEW_TYPE);
    expect(entry?.source.tool).toBeUndefined();
  });
});
