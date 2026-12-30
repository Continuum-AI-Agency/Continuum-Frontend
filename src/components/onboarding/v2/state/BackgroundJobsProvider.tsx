'use client';

import { useTranslations } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useUiErrorMessage } from '@/i18n/errors';
import { PreviewStoppedError } from '@/lib/onboarding/previewErrors';

export type JobStatus = 'idle' | 'running' | 'done' | 'error';

export type JobState<T> = {
  status: JobStatus;
  data: T | null;
  error: string | null;
  startedAt: number | null;
};

export type JobKey = 'scrape' | 'agentPreview' | 'trendsPrewarm' | 'strategicPrewarm';

type JobsState = Record<JobKey, JobState<unknown>>;

const initialJob = <T,>(): JobState<T> => ({
  status: 'idle',
  data: null,
  error: null,
  startedAt: null,
});

const initialState: JobsState = {
  scrape: initialJob(),
  agentPreview: initialJob(),
  trendsPrewarm: initialJob(),
  strategicPrewarm: initialJob(),
};

type JobRunner<T> = (signal: AbortSignal) => Promise<T>;

type ContextValue = {
  jobs: JobsState;
  start: <T>(key: JobKey, runner: JobRunner<T>) => Promise<T | null>;
  patch: (key: JobKey, data: unknown) => void;
  /** Stops listening to a running job. What it already brought stays. */
  cancel: (key: JobKey) => void;
  reset: () => void;
};

const BackgroundJobsContext = createContext<ContextValue | null>(null);

export function BackgroundJobsProvider({ children }: { children: React.ReactNode }) {
  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('onboarding');

  const [jobs, setJobs] = useState<JobsState>(initialState);
  const controllers = useRef<Partial<Record<JobKey, AbortController>>>({});

  const start = useCallback(
    async <T,>(key: JobKey, runner: JobRunner<T>): Promise<T | null> => {
      controllers.current[key]?.abort();
      const ctrl = new AbortController();
      controllers.current[key] = ctrl;
      setJobs((prev) => ({
        ...prev,
        [key]: { status: 'running', data: null, error: null, startedAt: Date.now() },
      }));
      try {
        const data = await runner(ctrl.signal);
        if (ctrl.signal.aborted || controllers.current[key] !== ctrl) return null;
        setJobs((prev) => ({
          ...prev,
          [key]: { status: 'done', data, error: null, startedAt: prev[key].startedAt },
        }));
        return data;
      } catch (error) {
        if (ctrl.signal.aborted || controllers.current[key] !== ctrl) return null;
        // Ended on purpose, from here or another tab: there is no failure to report.
        if (error instanceof PreviewStoppedError) {
          setJobs((prev) => ({ ...prev, [key]: { ...prev[key], status: 'idle', error: null } }));
          return null;
        }
        const message = error instanceof Error ? uiErrorMessage(error) : tUi('m_e5fd9aa24c');
        // A job that streamed partial data (the Brand DNA cards) keeps it: one failure must
        // not blank what already arrived.
        setJobs((prev) => ({
          ...prev,
          [key]: {
            status: 'error',
            data: prev[key].data,
            error: message,
            startedAt: prev[key].startedAt,
          },
        }));
        return null;
      }
    },
    [tUi, uiErrorMessage],
  );

  const patch = useCallback((key: JobKey, data: unknown) => {
    setJobs((prev) => ({ ...prev, [key]: { ...prev[key], data } }));
  }, []);

  const cancel = useCallback((key: JobKey) => {
    controllers.current[key]?.abort();
    delete controllers.current[key];
    setJobs((prev) =>
      prev[key].status === 'running'
        ? { ...prev, [key]: { ...prev[key], status: 'idle', error: null } }
        : prev,
    );
  }, []);

  useEffect(() => {
    const running = controllers;
    return () => {
      for (const controller of Object.values(running.current)) controller?.abort();
    };
  }, []);

  const reset = useCallback(() => {
    Object.values(controllers.current).forEach((c) => c?.abort());
    controllers.current = {};
    setJobs(initialState);
  }, []);

  const value = useMemo(
    () => ({ jobs, start, patch, cancel, reset }),
    [jobs, start, patch, cancel, reset],
  );

  return <BackgroundJobsContext.Provider value={value}>{children}</BackgroundJobsContext.Provider>;
}

export function useBackgroundJobs() {
  const ctx = useContext(BackgroundJobsContext);
  if (!ctx) throw new Error('useBackgroundJobs must be used within BackgroundJobsProvider');
  return ctx;
}
