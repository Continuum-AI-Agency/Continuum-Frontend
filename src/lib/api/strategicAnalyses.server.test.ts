import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { strategicAnalysisRunRequestSchema } from '@continuum/contracts';

mock.module('server-only', () => ({}));

const sent: Array<{ path: string; body?: unknown }> = [];
mock.module('@/lib/api/http.server', () => ({
  httpServer: {
    request: async (options: { path: string; body?: unknown }) => {
      sent.push(options);
      return { run_id: 'run-1' };
    },
  },
}));

const { runStrategicAnalysisServer } = await import('./strategicAnalyses.server');

// Contract test: what the end of onboarding sends must parse under the schema the Backend route
// validates with. A brand with no readiness yet once got 400 "Invalid payload" here.
describe('runStrategicAnalysisServer', () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it('sends a body the Backend accepts for a brand with no readiness yet', async () => {
    await runStrategicAnalysisServer({
      brandId: 'brand-1',
      readinessScore: null,
      readinessFindings: null,
    });

    expect(sent[0]?.path).toBe('/onboarding/strategic-analyses/run');
    expect(strategicAnalysisRunRequestSchema.safeParse(sent[0]?.body).success).toBe(true);
  });

  it('sends a scored brand with its findings', async () => {
    const finding = {
      dimension: 'success_metrics',
      score: 35,
      severity: 'high',
      headline: 'No outcomes',
      detail: 'No quantified outcome anywhere.',
      recommendation: 'State one measured customer result.',
    } as const;

    await runStrategicAnalysisServer({
      brandId: 'brand-1',
      readinessScore: 62,
      readinessFindings: [finding],
    });

    expect(sent[0]?.body).toEqual({
      brand_id: 'brand-1',
      readiness_score: 62,
      readiness_findings: [finding],
    });
  });
});
