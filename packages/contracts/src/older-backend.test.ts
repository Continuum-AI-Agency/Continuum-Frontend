// The Frontend can ship before the Backend. The contracts copied from monorepo train 2 (root #426,
// #429, #436) add fields, statuses and an error code; what today's Backend sends, with none of
// them, must still parse here, and read the way it did. The twin of live/older-frontend.test.ts,
// which checks the other direction. Invented data only: the Frontend repo is public.

import { describe, expect, it } from 'bun:test';
import { crossPlatformSpendResultSchema } from './analytics/diagnostics';
import {
  creativeLeaderboardEntrySchema,
  creativeStrategyReportSchema,
} from './creative-strategy/insight';
import { getLiveCatalogEntry, LIVE_RETIRED_TYPES } from './live/catalog/index';
import { isLiveErrorCode } from './live/errorCodes';
import { liveOpsResponseSchema } from './live/http';
import type { LiveModule } from './live/module';

const meta = { source: 'cache', cached_at: null, cache_age_seconds: null, stale: false } as const;

function moduleOf(type: string): LiveModule {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    brandId: '00000000-0000-4000-8000-00000000aaaa',
    canvasId: '00000000-0000-4000-8000-00000000bbbb',
    type,
    archetype: 'table',
    title: type,
    reason: '',
    origin: 'system',
    sessionRef: null,
    params: {},
    spec: { tool: 'live', args: {} },
    envelope: {
      status: 'ready',
      data: {},
      asOf: '2026-12-28T10:00:00Z',
      source: { surface: 'rpc' },
    },
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: '2026-12-28T00:00:00Z',
    updatedAt: '2026-12-28T00:00:00Z',
    seq: 1,
  };
}

describe('reads what today’s Backend sends, before train 2 is deployed', () => {
  it('an ops answer with no `retired` notes parses, and its modules are untouched', () => {
    const sent = { modules: [moduleOf('paid-top-campaigns')] };
    const parsed = liveOpsResponseSchema.safeParse(sent);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.retired).toBeUndefined();
    expect(parsed.data?.modules).toEqual(sent.modules);
  });

  it('a module of a retired type already on a board still parses and keeps its catalog entry', () => {
    for (const type of LIVE_RETIRED_TYPES) {
      expect(liveOpsResponseSchema.safeParse({ modules: [moduleOf(type)] }).success).toBe(true);
      expect(getLiveCatalogEntry(type)?.type).toBe(type);
    }
  });

  it('a leaderboard row stored before `metricUnit` parses, with the unit null', () => {
    const row = { label: 'Pregunta directa', count: 3, avgMetric: 0.021, metricName: 'ctr' };
    const parsed = creativeLeaderboardEntrySchema.safeParse(row);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({ ...row, archetype: null, metricUnit: null });

    const report = creativeStrategyReportSchema.safeParse({
      brandId: '00000000-0000-4000-8000-00000000aaaa',
      windowDays: 30,
      generatedAt: '2026-12-28T00:00:00Z',
      angleLeaderboard: [row],
      hookLeaderboard: [{ label: 'Antes y después', count: 1 }],
      sourceCounts: { topOrganicPosts: 4, topAds: 2, analyzed: 6 },
    });
    expect(report.success).toBe(true);
    expect(report.data?.angleLeaderboard[0]?.metricUnit).toBeNull();
    expect(report.data?.hookLeaderboard[0]?.metricUnit).toBeNull();
  });

  it('a cross-platform spend result naming `not_implemented` still parses', () => {
    const parsed = crossPlatformSpendResultSchema.safeParse({
      data: {
        rows: [],
        totals: { spend: 0, impressions: 0, clicks: 0, conversions: 0 },
        unsupported: [{ platform: 'tiktok_ads', status: 'not_implemented', hint: 'not wired' }],
      },
      meta,
    });
    expect(parsed.success).toBe(true);
  });

  it('every refusal code an older Backend sends is still known; the new one only adds', () => {
    for (const code of ['canvas_locked', 'canvas_not_found', 'live_failed', 'trend_not_found']) {
      expect(isLiveErrorCode(code)).toBe(true);
    }
    expect(isLiveErrorCode('type_retired')).toBe(true);
  });
});
