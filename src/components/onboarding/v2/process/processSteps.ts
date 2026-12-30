import { type AgentPreviewBuckets, bucketsOf } from '../state/agentPreview';
import type { JobKey, JobState, JobStatus } from '../state/BackgroundJobsProvider';

const STEP_ORDER = [
  {
    id: 'scrape-assets',
    label: 'Scanning website & extracting assets',
    icon: '🌐',
    job: 'scrape',
  },
  { id: 'scrape-style', label: 'Detecting colors & typography', icon: '🎨', job: 'scrape' },
  {
    id: 'voice',
    label: 'Analyzing brand voice & tone',
    icon: '✍️',
    job: 'agentPreview',
    section: 'voice',
  },
  {
    id: 'audience',
    label: 'Building market & audience profile',
    icon: '📊',
    job: 'agentPreview',
    section: 'audience',
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  icon: string;
  job: JobKey;
  section?: 'voice' | 'audience';
}>;

export type ProcessStepStatus = 'waiting' | 'running' | 'complete' | 'failed' | 'skipped';

type ProcessStepView = {
  id: string;
  label: string;
  icon: string;
  status: ProcessStepStatus;
};

export type Choreography = {
  steps: ProcessStepView[];
  /** The share of steps that finished with a result. Work in progress adds nothing. */
  progressPercent: number;
  allComplete: boolean;
  anyError: boolean;
  latestSparkLabel: string | null;
};

const JOB_STEP_STATUS: Record<JobStatus, ProcessStepStatus> = {
  idle: 'waiting',
  running: 'running',
  done: 'complete',
  error: 'failed',
};

function sectionStepStatus(
  job: JobState<unknown>,
  buckets: AgentPreviewBuckets | null,
  section: 'voice' | 'audience',
): ProcessStepStatus {
  if (buckets?.[section]) return 'complete';
  const status = buckets?.sectionStatus[section];
  if (status === 'error') return 'failed';
  if (status === 'skipped') return 'skipped';
  // Done, or a finished run, with nothing to show for this section is not a result.
  if (status === 'done' || job.status === 'done') return 'failed';
  return JOB_STEP_STATUS[job.status];
}

export function processSteps(jobs: Record<JobKey, JobState<unknown>>): Choreography {
  const buckets = bucketsOf(jobs.agentPreview.data);
  const steps = STEP_ORDER.map((definition) => ({
    id: definition.id,
    label: definition.label,
    icon: definition.icon,
    status:
      'section' in definition
        ? sectionStepStatus(jobs[definition.job], buckets, definition.section)
        : JOB_STEP_STATUS[jobs[definition.job].status],
  }));
  const complete = steps.filter((step) => step.status === 'complete').length;
  return {
    steps,
    progressPercent: (complete / steps.length) * 100,
    allComplete: complete === steps.length,
    anyError: steps.some((step) => step.status === 'failed'),
    latestSparkLabel:
      jobs.agentPreview.status === 'running' ? (buckets?.latestSpark?.label ?? null) : null,
  };
}
