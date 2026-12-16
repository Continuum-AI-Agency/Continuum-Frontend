import { describe, expect, it } from 'bun:test';
import {
  checkpointBlockV2Schema,
  PRISM_BLOCK_ORDER,
  sectionOfBlock,
  sectionOfBlockCategory,
} from '../streaming/jaina-report';
import { getLiveCatalogEntry } from './catalog/index';
import {
  isJainaModuleType,
  JAINA_MODULE_DIGEST,
  JAINA_MODULE_TYPES,
  jainaModuleFormOf,
  jainaModuleInputsOf,
  jainaModuleWindowArgs,
  jainaModuleWindowOf,
} from './jaina';

describe('JAINA_MODULE_TYPES — the Live modules Jaina may show', () => {
  it('holds only paid-performance reads Jaina’s plan meets, never an executable', () => {
    expect(JAINA_MODULE_TYPES.length).toBeGreaterThan(100);
    for (const type of JAINA_MODULE_TYPES) {
      const entry = getLiveCatalogEntry(type);
      expect(entry?.product).toBe('performance');
      expect(['read', 'alert']).toContain(entry?.kind);
      expect(entry?.executable).toBeUndefined();
      expect([undefined, 'performance_plus']).toContain(entry?.requires?.plan);
    }
    expect(isJainaModuleType('paid-metric-trend')).toBe(true);
    expect(isJainaModuleType('paid-entity-period-compare')).toBe(true);
    expect(isJainaModuleType('paid-meta-account-kpis')).toBe(true);
    // A module that needs an id the model cannot carry is left out.
    expect(isJainaModuleType('paid-decision-card')).toBe(false);
  });

  it('digests one line per type: type [form] — question — inputs', () => {
    const lines = JAINA_MODULE_DIGEST.split('\n');
    expect(lines).toHaveLength(JAINA_MODULE_TYPES.length);
    const trend = lines.find((line) => line.startsWith('paid-metric-trend [chart] — '));
    expect(trend).toContain('ad_account_id');
    expect(trend).toContain('granularity');
    expect(trend).toContain('since, until');
    expect(trend).not.toContain('locale');
    expect(lines.some((line) => line.startsWith('paid-campaign-table [table] — '))).toBe(true);
    expect(lines.some((line) => line.startsWith('paid-meta-account-kpis [metric] — '))).toBe(true);
    expect(lines.some((line) => line.startsWith('paid-google-period-compare [comparison] — '))).toBe(
      true,
    );
  });

  it('names the form an explicit ask matches', () => {
    expect(jainaModuleFormOf('table')).toBe('table');
    expect(jainaModuleFormOf('timeseries')).toBe('chart');
    expect(jainaModuleFormOf('kpi_strip')).toBe('metric');
    expect(jainaModuleFormOf('comparison')).toBe('comparison');
  });

  it('names a window the entry reads in other spellings by the one input, range', () => {
    const hero = getLiveCatalogEntry('paid-result-hero');
    if (!hero) throw new Error('missing entry');
    expect(jainaModuleInputsOf(hero)).toEqual(['range']);
  });

  it('leaves out reads whose days are not the ones an answer states', () => {
    for (const type of [
      'paid-result-hero',
      'paid-account-kpis',
      'paid-platforms-overview',
      'paid-cross-platform-totals',
      'opt-google-quality',
    ])
      expect(isJainaModuleType(type)).toBe(false);
    expect(isJainaModuleType('paid-accounts-summary')).toBe(true);
    expect(isJainaModuleType('paid-google-account-kpis')).toBe(true);
    expect(isJainaModuleType('opt-google-auction')).toBe(true);
  });
});

describe('jainaModuleWindowOf — how a module reads a span of days', () => {
  const windowOf = (type: string) => {
    const entry = getLiveCatalogEntry(type);
    if (!entry) throw new Error(`missing ${type}`);
    return jainaModuleWindowOf(entry);
  };

  it('reads calendar days on every analytics_query paid read, and on the change history', () => {
    for (const type of [
      'paid-meta-account-kpis',
      'paid-top-campaigns',
      'paid-campaign-table',
      'paid-metric-trend',
      'paid-entity-period-compare',
      'paid-google-top-campaigns',
      'paid-google-period-compare',
      'paid-change-history',
      'paid-accounts-summary',
      'paid-google-account-kpis',
      'opt-google-auction',
      'opt-google-mix',
    ])
      expect(windowOf(type)).toEqual({ kind: 'calendar' });
  });

  it('reads only its own last N days on a preset read, and no span on a state read', () => {
    expect(windowOf('paid-audience-age')).toEqual({ kind: 'relative', days: [7, 14, 30] });
    expect(windowOf('paid-portfolio-kpis')).toEqual({ kind: 'relative', days: [7, 14] });
    expect(windowOf('paid-campaign-hierarchy')).toEqual({ kind: 'none' });
  });
});

describe('jainaModuleWindowArgs', () => {
  it('spells a relative window every way a catalog param takes it', () => {
    expect(jainaModuleWindowArgs('last_7d')).toEqual({
      range: 'last_7d',
      window: 'd7',
      days: '7',
      windowDays: '7',
    });
    expect(jainaModuleWindowArgs('last_90d')).toEqual({
      range: 'last_90d',
      days: '90',
      windowDays: '90',
    });
    expect(jainaModuleWindowArgs('2026-11-01..2026-11-30')).toEqual({
      range: '2026-11-01..2026-11-30',
    });
    expect(jainaModuleWindowArgs(undefined)).toEqual({});
  });
});

describe('the live_module report block', () => {
  const block = {
    block_id: 'live_module_m1',
    category: 'live_module',
    scope: 'account',
    title: 'Inversión por campaña',
    module_ref: 'm1',
    live_type: 'paid-top-campaigns',
    archetype: 'ranked_list',
    params: { range: 'last_7d' },
    envelope: { status: 'ready', data: { rankedBy: 'x', items: [] }, source: { surface: 'mcp' } },
    question: '¿Qué campañas lideran?',
    reason: 'Responde la pregunta.',
    size: 'M',
    canvas_module_id: null,
    spec: { tool: 'analytics_query', args: {} },
  };

  it('parses, with an empty digest, no window and the chart view by default', () => {
    const parsed = checkpointBlockV2Schema.parse(block);
    expect(parsed).toMatchObject({
      category: 'live_module',
      figures: [],
      window_label: null,
      view: 'chart',
    });
    expect(checkpointBlockV2Schema.parse({ ...block, view: 'data' })).toMatchObject({
      view: 'data',
    });
  });

  it('refuses an unknown archetype or a canvas id that is not a uuid', () => {
    expect(checkpointBlockV2Schema.safeParse({ ...block, archetype: 'pie' }).success).toBe(false);
    expect(checkpointBlockV2Schema.safeParse({ ...block, canvas_module_id: 'x' }).success).toBe(
      false,
    );
  });

  it('sits in the answer, never folded into the justification, right after a templated answer', () => {
    expect(sectionOfBlockCategory('live_module')).toBe('answer');
    expect(sectionOfBlock({ category: 'live_module' })).toBe('answer');
    expect(PRISM_BLOCK_ORDER.slice(0, 2)).toEqual(['answer_template', 'live_module']);
  });
});
