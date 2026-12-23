import { describe, expect, it } from 'bun:test';
import type { LiveWatchScopeOption } from '@continuum/contracts';
import {
  draftFromModule,
  matchScope,
  metricOfModule,
  scopeOfModule,
  windowOfModule,
} from './prefill';

const base = { type: 'opt-result', params: {}, spec: { tool: 'x', args: {} } };

describe('Scout prefill from a module', () => {
  it('reads the metric from a param, then from the type, else cost per result', () => {
    expect(metricOfModule({ ...base, params: { metric: 'CPL' } })).toBe('cpl');
    expect(metricOfModule({ ...base, params: { goalMetric: 'leads' } })).toBe('results');
    expect(metricOfModule({ ...base, type: 'paid-roas-trend' })).toBe('roas');
    expect(metricOfModule(base)).toBe('cost_per_result');
  });

  it('picks the narrowest scope the module reads', () => {
    expect(scopeOfModule({ params: { adAccountId: 'act_1', campaignId: 'c1' } })).toEqual({
      level: 'campaign',
      id: 'c1',
    });
    expect(scopeOfModule({ params: { adAccountId: 'act_1' } })).toEqual({
      level: 'account',
      id: 'act_1',
    });
    expect(scopeOfModule({ params: {} })).toBeNull();
  });

  it('maps the window onto the 1/3/7/14 days Scout reads', () => {
    expect(windowOfModule({ params: { window: 'yesterday' }, spec: base.spec })).toBe('d1');
    expect(windowOfModule({ params: { window: 'last_3d' }, spec: base.spec })).toBe('d3');
    expect(windowOfModule({ params: { range: '7d' }, spec: base.spec })).toBe('d7');
    expect(windowOfModule({ params: {}, spec: { ...base.spec, range: 'last_30d' } })).toBe('d14');
    expect(windowOfModule({ params: {}, spec: base.spec })).toBe('d7');
  });

  it('drafts a 20% move the wrong way for the brand, never d1 on a portfolio', () => {
    expect(draftFromModule({ ...base, params: { metric: 'cpl' } })).toMatchObject({
      op: 'change_up_pct',
      threshold: 20,
    });
    expect(draftFromModule({ ...base, params: { metric: 'roas' } }).op).toBe('change_down_pct');
    expect(
      draftFromModule({ ...base, params: { portfolioId: 'p1', window: 'd1' } }).window,
    ).toBe('d3');
  });

  it('matches the brand scope list, account ids with or without act_', () => {
    const options: LiveWatchScopeOption[] = [
      { level: 'account', id: 'act_9', name: 'Cuenta' },
      { level: 'campaign', id: 'c1', name: 'Campaña' },
    ];
    expect(matchScope(options, { level: 'account', id: '9' })?.name).toBe('Cuenta');
    expect(matchScope(options, { level: 'campaign', id: 'c1' })?.name).toBe('Campaña');
    expect(matchScope(options, { level: 'campaign', id: 'zz' })).toBeNull();
  });
});
