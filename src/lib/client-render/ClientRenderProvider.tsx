'use client';

import type { ClientRenderJob } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useToast } from '@/components/ui/ToastProvider';
import { useSession } from '@/hooks/useSession';
import type * as ClientRenderJobsApi from '@/lib/api/clientRenderJobs.client';
import { useStudioRenderQueue } from '@/lib/studio-render/StudioRenderProvider';
import { coalesceRefresh } from '@/lib/supabase/coalesceRefresh';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { probeClientRenderCapabilities } from './capabilities';
import { getClientId } from './clientId';
import { getClientRenderExecutor, hasClientRenderExecutor } from './executorRegistry';
import { shouldRefreshForRow } from './inboxRelevance';
import { shouldAutoRunClientRenderJob } from './ownedRuns';
import { registerDefaultClientRenderExecutors } from './registerDefaultExecutors';

/**
 * The queue is pushed, and the interval is only what catches a socket that died quietly.
 *
 * It used to be polled — and before that, polled ONLY while the inbox was open, which made
 * the bell badge unreachable: it is derived from `jobs`, `jobs` stays empty until a read
 * runs, and a read only ran once someone had already opened the thing the badge exists to
 * point at. Jobs waited weeks behind that (Airtable #296). So the read still has to happen
 * without a person in the loop; it just no longer has to happen on a timer.
 *
 * The fallback cadence is what the timer was before Realtime carried this table, and it is
 * what a browser with a blocked WebSocket falls back to.
 */
const PUSHED_SAFETY_NET_MS = 300_000;
const FALLBACK_POLL_MS = 12_000;
const FALLBACK_IDLE_POLL_MS = 60_000;
const HEARTBEAT_MS = 20_000;
const OPEN_INBOX_EVENT = 'continuum:client-render:open-inbox';

type ClientRenderContextValue = {
  viewerId?: string;
  jobs: ClientRenderJob[];
  readyCount: number;
  inboxOpen: boolean;
  setInboxOpen(open: boolean): void;
  run(job: ClientRenderJob): Promise<void>;
  retry(job: ClientRenderJob): Promise<void>;
  dismiss(job: ClientRenderJob): Promise<void>;
  stop(job: ClientRenderJob): Promise<void>;
  refresh(): Promise<void>;
  canExecute(job: ClientRenderJob): boolean;
  isRunningLocally(job: ClientRenderJob): boolean;
  /** Whether this tab will claim the job on its own, without the inbox's consent step. */
  willAutoRun(job: ClientRenderJob): boolean;
};

/** Exported as the test seam for surfaces that read the queue, e.g. the HyperFrames node. */
export const ClientRenderContext = createContext<ClientRenderContextValue | null>(null);

/**
 * The queue when it is mounted, null when it is not. A canvas node also renders outside
 * the authenticated shell (tests, previews), and a node must not crash a whole canvas
 * because the render inbox happens not to be above it.
 */
export function useClientRenderQueueIfMounted(): ClientRenderContextValue | null {
  return useContext(ClientRenderContext);
}

export function useClientRenderQueue(): ClientRenderContextValue {
  const value = useClientRenderQueueIfMounted();
  if (!value) throw new Error('useClientRenderQueue must be used within ClientRenderProvider');
  return value;
}

export function openClientRenderInbox(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_INBOX_EVENT));
}

// The job routes validate against the whole render-job schema graph (editor project, motion
// timeline, creative ops). This provider wraps every authenticated page, so a static import
// put that graph in every page's first load. Every call below is already async: load it on
// the first one, the same trade the executors make in registerDefaultExecutors.
const jobsApi = (): Promise<typeof ClientRenderJobsApi> =>
  import('@/lib/api/clientRenderJobs.client');

const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

export function ClientRenderProvider({ children }: { children: ReactNode }) {
  const uiText = useTranslations('common');
  registerDefaultClientRenderExecutors();
  const { user } = useSession();
  const viewerId = user?.id;
  const studioQueue = useStudioRenderQueue();
  const { show } = useToast();
  const account = useMemo(() => ({ viewerId }), [viewerId]);
  const [inbox, setInbox] = useState<{ account: typeof account; jobs: ClientRenderJob[] }>({
    account,
    jobs: [],
  });
  const jobs = inbox.account === account ? inbox.jobs : [];
  const [inboxOpen, setInboxOpen] = useState(false);
  const [pushed, setPushed] = useState(false);
  const localJobIds = useRef(new Map<string, string>());
  const leaseTokens = useRef(new Map<string, string>());
  const previousReadyCount = useRef(0);

  // Assigned in the render body, not an effect: the subscription must not tear down and
  // rebuild every time a job changes, and its handler still has to read the current list.
  // Same shape as `useShortcut`. A state updater would not do — StrictMode invokes those
  // twice, and this one decides whether to spend a request.
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;
  const inboxOpenRef = useRef(inboxOpen);
  inboxOpenRef.current = inboxOpen;

  useEffect(() => {
    const openInbox = () => setInboxOpen(true);
    window.addEventListener(OPEN_INBOX_EVENT, openInbox);
    return () => window.removeEventListener(OPEN_INBOX_EVENT, openInbox);
  }, []);

  // Account-scoped on purpose: every stuck job in production was enqueued under a brand
  // that was not the selected one, so a queue filtered by the brand chip could neither
  // show them nor count them (Airtable #296).
  const refresh = useMemo(
    () =>
      coalesceRefresh(async () => {
        if (!account.viewerId) return;
        let rows: ClientRenderJob[];
        try {
          const { listClientRenderJobs } = await jobsApi();
          rows = (await listClientRenderJobs(undefined, getClientId())).jobs;
        } catch {
          // Fail closed when operator access has changed.
          rows = [];
        }
        setInbox((current) => (current.account === account ? { account, jobs: rows } : current));
      }),
    [account],
  );

  useEffect(() => {
    setInbox({ account, jobs: [] });
    if (!viewerId) return;
    // Give the private channel one debounce window to join. Blocked sockets still get
    // a mount read, and every late join closes the gap since that read.
    const mount = setTimeout(() => void refresh(), 400);
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const onRow = (row: Record<string, unknown>) => {
      if (!shouldRefreshForRow(row, jobsRef.current, inboxOpenRef.current)) return;
      if (debounce) return;
      debounce = setTimeout(() => {
        debounce = undefined;
        void refresh();
      }, 400);
    };
    const unsubscribe = subscribeToRowBroadcasts({
      topic: `client_render_jobs:${viewerId}`,
      bindings: [
        { event: 'INSERT', onRow },
        { event: 'UPDATE', onRow },
      ],
      onSubscribed: () => {
        clearTimeout(mount);
        return refresh();
      },
      onStatus: (status) => setPushed(status === 'SUBSCRIBED'),
    });
    return () => {
      clearTimeout(mount);
      clearTimeout(debounce);
      setPushed(false);
      unsubscribe();
    };
  }, [account, refresh, viewerId]);

  useEffect(() => {
    if (!viewerId) return;
    const every = pushed
      ? PUSHED_SAFETY_NET_MS
      : inboxOpen
        ? FALLBACK_POLL_MS
        : FALLBACK_IDLE_POLL_MS;
    const interval = window.setInterval(() => void refresh(), every);
    return () => window.clearInterval(interval);
  }, [inboxOpen, pushed, refresh, viewerId]);

  const readyCount = jobs.filter((job) => job.state === 'ready').length;
  useEffect(() => {
    if (readyCount > previousReadyCount.current && previousReadyCount.current >= 0) {
      show({
        title: uiText('renderJobsReady', { count: readyCount }),
        description: uiText('open_the_render_inbox_to_choose_which_jobs_ma_db6c42c'),
        dedupeKey: `client-render-ready:${readyCount}`,
        action: { label: uiText('review_jobs_5ae2aa8'), onClick: () => setInboxOpen(true) },
      });
    }
    previousReadyCount.current = readyCount;
  }, [readyCount, show, uiText]);

  // No brand filter: the queue spans every brand this person operates, and dropping an
  // update because it belongs to another brand would strand the job it describes.
  const replaceJob = useCallback(
    (next: ClientRenderJob) => {
      setInbox((current) => {
        if (current.account !== account) return current;
        const exists = current.jobs.some((job) => job.id === next.id);
        const jobs = exists
          ? current.jobs.map((job) => (job.id === next.id ? next : job))
          : [...current.jobs, next];
        return { account, jobs };
      });
    },
    [account],
  );

  const run = useCallback(
    async (job: ClientRenderJob) => {
      // Both of these THROW rather than return. An auto-run job that returns quietly
      // stays in `autoRun` forever — never retried, and invisible on the canvas that
      // is still promising a render. Throwing releases it for the next poll, on a
      // device or surface that may well be able to take it (Airtable #296).
      const executor = getClientRenderExecutor(job.kind);
      if (!executor) {
        show({
          title: uiText('open_the_source_to_render_7465acd'),
          description: uiText('this_render_adapter_is_not_available_on_the_c_5f1584b'),
          variant: 'warning',
          dedupeKey: `client-render-unsupported:${job.id}`,
          action: {
            label: uiText('view_source_6ee818a'),
            onClick: () => window.location.assign(job.executionSpec.origin.viewHref),
          },
        });
        throw new Error('No render adapter is available on this surface.');
      }

      const capabilities = await probeClientRenderCapabilities();
      if (!capabilities.webCodecs || !capabilities.avc) {
        show({
          title: uiText('this_browser_can_t_render_video_3477598'),
          description: uiText('use_chrome_or_edge_on_a_desktop_with_webcodec_6665a6b'),
          variant: 'error',
          dedupeKey: `client-render-unsupported:${job.id}`,
        });
        throw new Error('This browser cannot encode video.');
      }

      const {
        claimClientRenderJob,
        completeClientRenderJob,
        failClientRenderJob,
        releaseClientRenderJob,
        updateClientRenderJob,
      } = await jobsApi();
      let claimed: Awaited<ReturnType<typeof claimClientRenderJob>>;
      try {
        claimed = await claimClientRenderJob({
          jobId: job.id,
          brandId: job.brandId,
          clientId: getClientId(),
          capabilities,
        });
      } catch {
        show({
          title: uiText('job_already_claimed_0f5165e'),
          description: uiText('another_operator_started_this_render_first_15a5275'),
          variant: 'warning',
        });
        await refresh();
        return;
      }
      replaceJob(claimed.job);
      leaseTokens.current.set(job.id, claimed.leaseToken);

      const spec = claimed.job.executionSpec;
      const local = studioQueue.enqueue({
        origin: {
          brandProfileId: claimed.job.brandId,
          roomId: spec.kind === 'hyperframes_agent' ? spec.canvasId : claimed.job.sourceId,
          nodeId: spec.kind === 'hyperframes_agent' ? spec.nodeId : claimed.job.id,
          label: spec.origin.label,
          viewHref: spec.origin.viewHref,
        },
        execute: async ({ signal, setPhase, setProgress }) => {
          const heartbeat = window.setInterval(() => {
            void updateClientRenderJob(claimed.job.id, {
              leaseToken: claimed.leaseToken,
            }).catch(() => undefined);
          }, HEARTBEAT_MS);
          try {
            const result = await executor({
              job: claimed.job,
              leaseToken: claimed.leaseToken,
              capabilities,
              signal,
              text: uiText,
              update: async (patch) => {
                if (patch.state === 'rendering') setPhase('rendering');
                if (patch.state === 'saving') setPhase('saving');
                if (patch.progress !== undefined) setProgress(patch.progress);
                const updated = await updateClientRenderJob(claimed.job.id, {
                  leaseToken: claimed.leaseToken,
                  ...patch,
                });
                replaceJob(updated.job);
              },
            });
            const completed = await completeClientRenderJob(
              claimed.job.id,
              claimed.leaseToken,
              result.resultAssetIds,
            );
            replaceJob(completed.job);
            return {
              status: 'completed' as const,
              title: result.title,
              description: result.description,
            };
          } catch (error) {
            if (isAbort(error)) {
              const released = await releaseClientRenderJob(
                claimed.job.id,
                claimed.leaseToken,
              ).catch(() => null);
              if (released) replaceJob(released.job);
              return {
                status: 'stale' as const,
                title: uiText('renderStopped'),
                description: uiText('renderReturnedToQueue'),
                silent: true,
              };
            }
            const message = error instanceof Error ? error.message : 'Render failed';
            const failed = await failClientRenderJob(
              claimed.job.id,
              claimed.leaseToken,
              message,
            ).catch(() => null);
            if (failed) replaceJob(failed.job);
            throw error;
          } finally {
            window.clearInterval(heartbeat);
            leaseTokens.current.delete(claimed.job.id);
            localJobIds.current.delete(claimed.job.id);
            void refresh();
          }
        },
      });
      if (!local.accepted) {
        leaseTokens.current.delete(job.id);
        await releaseClientRenderJob(job.id, claimed.leaseToken).catch(() => undefined);
        await refresh();
        return;
      }
      localJobIds.current.set(job.id, local.jobId);
    },
    [refresh, replaceJob, show, studioQueue, uiText],
  );

  const retry = useCallback(
    async (job: ClientRenderJob) => {
      const { retryClientRenderJob } = await jobsApi();
      const result = await retryClientRenderJob(job.id, job.brandId);
      replaceJob(result.job);
    },
    [replaceJob],
  );

  const dismiss = useCallback(
    async (job: ClientRenderJob) => {
      const { dismissClientRenderJob } = await jobsApi();
      await dismissClientRenderJob(job.id, job.brandId);
      setInbox((current) =>
        current.account === account
          ? { account, jobs: current.jobs.filter((entry) => entry.id !== job.id) }
          : current,
      );
    },
    [account],
  );

  const stop = useCallback(
    async (job: ClientRenderJob) => {
      const localJobId = localJobIds.current.get(job.id);
      if (localJobId) studioQueue.cancel(localJobId);
      const leaseToken = leaseTokens.current.get(job.id);
      if (leaseToken && !localJobId) {
        const { releaseClientRenderJob } = await jobsApi();
        const result = await releaseClientRenderJob(job.id, leaseToken).catch(() => null);
        if (result) replaceJob(result.job);
      }
    },
    [replaceJob, studioQueue],
  );

  // A render this person asked for runs here without waiting for a click on an inbox they
  // have no reason to open — the node that started it already promised as much, and a
  // reload no longer forgets that. Everyone else's jobs keep the consent step: this is
  // still not a background worker for the whole brand's queue.
  const willAutoRun = useCallback(
    (job: ClientRenderJob) => shouldAutoRunClientRenderJob(job, viewerId, getClientId()),
    [viewerId],
  );
  const autoRun = useRef(new Set<string>());
  useEffect(() => {
    for (const job of jobs) {
      if (!willAutoRun(job) || autoRun.current.has(job.id)) continue;
      autoRun.current.add(job.id);
      void run(job).catch(() => autoRun.current.delete(job.id));
    }
  }, [jobs, run, willAutoRun]);

  const value = useMemo<ClientRenderContextValue>(
    () => ({
      viewerId,
      jobs,
      readyCount,
      inboxOpen,
      setInboxOpen,
      run,
      retry,
      dismiss,
      stop,
      refresh,
      canExecute: (job) => hasClientRenderExecutor(job.kind),
      isRunningLocally: (job) => localJobIds.current.has(job.id),
      willAutoRun,
    }),
    [dismiss, inboxOpen, jobs, readyCount, refresh, retry, run, stop, viewerId, willAutoRun],
  );

  return <ClientRenderContext.Provider value={value}>{children}</ClientRenderContext.Provider>;
}
