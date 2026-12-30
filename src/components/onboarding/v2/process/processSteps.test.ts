import { describe, expect, it } from 'bun:test';
import { type AgentPreviewBuckets, emptyBuckets } from '../state/agentPreview';
import type { JobKey, JobState, JobStatus } from '../state/BackgroundJobsProvider';
import { processSteps } from './processSteps';

const job = (status: JobStatus, data: unknown = null): JobState<unknown> => ({
  status,
  data,
  error: null,
  startedAt: null,
});

const steps = (scrape: JobStatus, preview: JobStatus, buckets: Partial<AgentPreviewBuckets> = {}) =>
  processSteps({
    scrape: job(scrape),
    agentPreview: job(preview, { ...emptyBuckets(), ...buckets }),
    trendsPrewarm: job('idle'),
    strategicPrewarm: job('idle'),
  } satisfies Record<JobKey, JobState<unknown>>);

const statuses = (view: ReturnType<typeof steps>) => view.steps.map((step) => step.status);

describe('processSteps', () => {
  it('work in progress adds nothing to the share that is done', () => {
    const view = steps('running', 'running');
    expect(statuses(view)).toEqual(['running', 'running', 'running', 'running']);
    expect(view.progressPercent).toBe(0);
  });

  it('a failure is a failure, not a finished step', () => {
    const view = steps('error', 'error');
    expect(statuses(view)).toEqual(['failed', 'failed', 'failed', 'failed']);
    expect(view).toMatchObject({ progressPercent: 0, allComplete: false, anyError: true });
  });

  it('a section counts once its content is here, and a finished run without it failed', () => {
    const view = steps('done', 'done', { voice: { tone: 'Bold' } as never });
    expect(statuses(view)).toEqual(['complete', 'complete', 'complete', 'failed']);
    expect(view.progressPercent).toBe(75);
    expect(view.allComplete).toBe(false);
  });

  it('drops the last progress label once the run is over', () => {
    const latestSpark = { section: 'voice' as const, label: 'Reading the homepage' };
    expect(steps('done', 'running', { latestSpark }).latestSparkLabel).toBe('Reading the homepage');
    expect(steps('done', 'error', { latestSpark }).latestSparkLabel).toBeNull();
  });
});
