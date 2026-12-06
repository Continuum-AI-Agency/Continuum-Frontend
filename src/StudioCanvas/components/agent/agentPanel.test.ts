import { describe, expect, it } from 'bun:test';
import type { CanvasPresenceClaim, PipelineQuote } from '@continuum/contracts';
import type { StudioNode } from '@/StudioCanvas/types';
import { agentRunDecision, liveClaims, presenceRegion } from './agentPanel';

const quote = (worstCaseMinor: number): PipelineQuote => ({
  currency: 'USD',
  runs: [],
  expected_minor: worstCaseMinor,
  worst_case_minor: worstCaseMinor,
  unknown: [],
  assumptions: [],
  quoted_at: '2026-12-06T12:00:00.000Z',
  expires_at: '2026-12-06T12:10:00.000Z',
});

const quoted = (worstCaseMinor: number, confirmToken?: string) => ({
  status: 'quoted' as const,
  quote: quote(worstCaseMinor),
  node_ids: ['gen'],
  blocked: [],
  ...(confirmToken ? { confirm_token: confirmToken, expires_at: '2026-12-06T12:10:00.000Z' } : {}),
});

describe('agentRunDecision', () => {
  it('Assist holds every spend for the person, even one under the threshold', () => {
    expect(agentRunDecision('assist', quoted(40))).toEqual({ kind: 'pending' });
  });

  it('Auto starts a run the server would start without a confirm', () => {
    expect(agentRunDecision('auto', quoted(40))).toEqual({ kind: 'start' });
  });

  it('Auto still needs the person for a run over the threshold, with its confirm token', () => {
    expect(agentRunDecision('auto', quoted(250, 'tok'))).toEqual({
      kind: 'pending',
      confirmToken: 'tok',
    });
  });

  it('Assist carries the confirm token too, so the approval spends it', () => {
    expect(agentRunDecision('assist', quoted(250, 'tok'))).toEqual({
      kind: 'pending',
      confirmToken: 'tok',
    });
  });

  it('does nothing when there is nothing to run', () => {
    expect(agentRunDecision('auto', null)).toEqual({ kind: 'nothing' });
  });
});

const node = (id: string, x: number, y: number, width?: number, height?: number): StudioNode =>
  ({
    id,
    type: 'default',
    position: { x, y },
    data: {},
    ...(width ? { measured: { width, height } } : {}),
  }) as StudioNode;

describe('presenceRegion', () => {
  it('bounds the claimed nodes with their measured size, padded', () => {
    const nodes = [node('a', 0, 0, 100, 50), node('b', 300, 200, 200, 100), node('c', 900, 900)];
    expect(presenceRegion(nodes, ['a', 'b'], 10)).toEqual({
      x: -10,
      y: -10,
      width: 520,
      height: 320,
    });
  });

  it('assumes a card size for a node that has not been measured yet', () => {
    expect(presenceRegion([node('a', 0, 0)], ['a'], 0)).toEqual({
      x: 0,
      y: 0,
      width: 280,
      height: 200,
    });
  });

  it('has no region when none of the claimed nodes is on this canvas', () => {
    expect(presenceRegion([node('a', 0, 0)], ['ghost'], 0)).toBeNull();
  });
});

describe('liveClaims', () => {
  const claim = (agentId: string, expiresAt: string, released?: boolean): CanvasPresenceClaim => ({
    agentId,
    label: agentId,
    nodeIds: ['a'],
    expiresAt,
    ...(released ? { released } : {}),
  });

  it('keeps unexpired claims and drops lapsed and released ones', () => {
    const now = Date.parse('2026-12-06T12:00:00.000Z');
    expect(
      liveClaims(
        {
          live: claim('live', '2026-12-06T12:04:00.000Z'),
          lapsed: claim('lapsed', '2026-12-06T11:59:59.000Z'),
          gone: claim('gone', '2026-12-06T12:04:00.000Z', true),
        },
        now,
      ).map((entry) => entry.agentId),
    ).toEqual(['live']);
  });
});
