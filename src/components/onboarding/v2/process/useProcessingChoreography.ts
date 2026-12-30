import { useMemo } from 'react';
import { useBackgroundJobs } from '../state/BackgroundJobsProvider';
import { type Choreography, processSteps } from './processSteps';

export function useProcessingChoreography(): Choreography {
  const { jobs } = useBackgroundJobs();
  return useMemo(() => processSteps(jobs), [jobs]);
}
