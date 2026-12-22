// Where a module came from: the lines the "…" menu shows, and which modules get "Added by · Undo".

import { describe, expect, it } from 'bun:test';
import type { LiveModule } from '@continuum/contracts';
import { isNewFromAgent, moduleHistoryOf } from './ModuleHistory';

const base = {
  id: '00000000-0000-4000-8000-000000000001',
  brandId: '00000000-0000-4000-8000-000000000002',
  canvasId: null,
  type: 'paid-meta-account-kpis',
  archetype: 'kpi_strip',
  title: 'Meta account at a glance',
  reason: 'From your conversation with Jaina',
  origin: 'jaina',
  sessionRef: { agent: 'jaina', sessionId: 's1' },
  params: { ad_account_id: 'act_9', range: 'last_14d' },
  spec: { tool: 'analytics_query', action: 'overview', args: {}, asked: 'How did Meta do?' },
  envelope: { status: 'ready', asOf: '2026-12-11T10:00:00Z', source: { surface: 'mcp' }, data: {} },
  zone: 'focus',
  size: 'M',
  pinned: false,
  locked: false,
  state: 'active',
  turn: 4,
  createdAt: '2026-12-11T10:00:00Z',
  updatedAt: '2026-12-11T10:00:20Z',
  seq: 1,
} as unknown as LiveModule;

describe('moduleHistoryOf', () => {
  it('lists who brought it, the question, the read, the account, the days and the read time', () => {
    const lines = moduleHistoryOf(base, 'en-US', 'Jaina');
    expect(lines.map((line) => line.key)).toEqual([
      'brought',
      'asked',
      'reads',
      'account',
      'window',
      'read_at',
    ]);
    expect(lines.find((line) => line.key === 'asked')?.value).toBe('How did Meta do?');
    expect(lines.find((line) => line.key === 'reads')?.value).toBe('analytics_query · overview');
    expect(lines.find((line) => line.key === 'account')?.value).toBe('act_9');
    expect(lines.find((line) => line.key === 'window')?.value).toBe('last_14d');
    expect(lines[0]?.value.startsWith('Jaina · ')).toBe(true);
  });

  it('leaves out what the module does not know', () => {
    const bare = {
      ...base,
      params: {},
      spec: { tool: 'home-brief', args: {} },
      envelope: { status: 'pending' },
    } as unknown as LiveModule;
    expect(moduleHistoryOf(bare, 'en-US', 'Continuum').map((line) => line.key)).toEqual([
      'brought',
      'reads',
    ]);
  });
});

describe('isNewFromAgent', () => {
  it('is true for a module an agent placed on the latest turn', () => {
    expect(isNewFromAgent(base, 4)).toBe(true);
  });

  it('is false on another turn, for a person, for a transform, or for an old module re-read', () => {
    expect(isNewFromAgent(base, 5)).toBe(false);
    expect(isNewFromAgent({ ...base, origin: 'user' } as LiveModule, 4)).toBe(false);
    expect(
      isNewFromAgent({ ...base, spec: { ...base.spec, morphedFrom: 'Old' } } as LiveModule, 4),
    ).toBe(false);
    expect(isNewFromAgent({ ...base, createdAt: '2026-12-10T10:00:00Z' } as LiveModule, 4)).toBe(
      false,
    );
    expect(isNewFromAgent(base, undefined)).toBe(false);
  });
});
