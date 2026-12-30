import type {
  BrandGuidelines,
  BrandStrategy,
  FacebookPageProfile,
  InstagramProfile,
  OnboardingEvidence,
  OnboardingIntake,
  OnboardingPreviewCheckpoint,
  OnboardingPreviewStopReason,
  OnboardingSourceStatus,
} from '@continuum/contracts';
import {
  type AgentBrandProfile,
  type BrandVoice,
  type BusinessSummary,
  type FirstImpression,
  fetchPreviewLatest,
  fetchPreviewSnapshot,
  fetchPreviewStatus,
  type OnboardingPreviewEvent,
  type OnboardingPreviewWorkflowResult,
  type PreviewSection,
  previewSectionSchema,
  type ReadinessAnalysis,
  resumeOnboardingPreview,
  runOnboardingPreview,
  type TargetAudience,
  type UnderstandingBrief,
  type WebsiteSummary,
} from '@/lib/onboarding/agentClient';
import {
  isRecoverablePreviewError,
  PreviewRateLimitedError,
  PreviewSequenceGapError,
  PreviewStoppedError,
} from '@/lib/onboarding/previewErrors';
import type { ScrapeResult } from '@/lib/onboarding/scrape';

async function trackPreviewRecovery(runId: string, status: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const { trackOnboardingEvent } = await import('@/lib/onboarding/telemetry');
    trackOnboardingEvent('onboarding_preview_recovered_via_status', { runId, status });
  } catch {
    // telemetry is best-effort
  }
}

async function trackPreviewReconnect(
  runId: string,
  snapshotLastSeq: number,
  fromSeq: number,
): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const { trackOnboardingEvent } = await import('@/lib/onboarding/telemetry');
    trackOnboardingEvent('onboarding_preview_reconnected_via_status', {
      runId,
      snapshot_last_seq: snapshotLastSeq,
      from_seq: fromSeq,
    });
  } catch {
    // telemetry is best-effort
  }
}

export type SectionStatus = 'idle' | 'running' | 'done' | 'skipped' | 'error';

export type AgentPreviewSpark = { section: PreviewSection; label: string };

export type AgentPreviewAudits = {
  voice?: unknown;
  audience?: unknown;
  website?: unknown;
  business?: unknown;
  strategy?: unknown;
  guidelines?: unknown;
};

export type AuditAvailability = 'available' | 'unavailable';
export type AuditKey = keyof AgentPreviewAudits;
export type AgentPreviewAuditStatus = Partial<Record<AuditKey, AuditAvailability>>;

export type AgentPreviewBuckets = {
  runId: string | null;
  /** The sources this run reads, each with how far reading it got. */
  sources: OnboardingSourceStatus[];
  /** What is known so far, long before the report. A whole snapshot, never merged. */
  evidence: OnboardingEvidence | null;
  /** Documents the run could not read. */
  skippedDocumentIds: string[];
  /** Set when the run was cancelled or replaced: it will not produce a report. */
  stopReason: OnboardingPreviewStopReason | null;
  brandProfile: AgentBrandProfile | null;
  voice: BrandVoice | null;
  audience: TargetAudience | null;
  business: BusinessSummary | null;
  website: WebsiteSummary | null;
  strategy: BrandStrategy | null;
  guidelines: BrandGuidelines | null;
  readiness: ReadinessAnalysis | null;
  firstImpression: FirstImpression | null;
  understanding: UnderstandingBrief | null;
  latestSpark: AgentPreviewSpark | null;
  sectionStatus: Record<PreviewSection, SectionStatus>;
  audits: AgentPreviewAudits;
  auditStatus: AgentPreviewAuditStatus;
  citations: Record<string, unknown>;
  result: OnboardingPreviewWorkflowResult | null;
};

function makeIdleSectionStatus(): Record<PreviewSection, SectionStatus> {
  const entries = previewSectionSchema.options.map(
    (section) => [section, 'idle' as SectionStatus] as const,
  );
  return Object.fromEntries(entries) as Record<PreviewSection, SectionStatus>;
}

export function emptyBuckets(): AgentPreviewBuckets {
  return {
    runId: null,
    sources: [],
    evidence: null,
    skippedDocumentIds: [],
    stopReason: null,
    brandProfile: null,
    voice: null,
    audience: null,
    business: null,
    website: null,
    strategy: null,
    guidelines: null,
    readiness: null,
    firstImpression: null,
    understanding: null,
    latestSpark: null,
    sectionStatus: makeIdleSectionStatus(),
    audits: {},
    auditStatus: {},
    citations: {},
    result: null,
  };
}

export type AgentPreviewInput = {
  brandId: string;
  userId: string;
  brandName: string;
  websiteUrl: string;
  intake?: OnboardingIntake | null;
  description?: string | null;
  instagramProfile?: InstagramProfile | null;
  facebookProfile?: FacebookPageProfile | null;
  documentIds?: string[];
  inputKey?: string;
  voiceTags: string[];
  scrape?: ScrapeResult | null;
  /** The run reads the intake's links itself, so no scrape has to finish first. */
  readSources?: boolean;
  resumeRunId?: string | null;
  /** Continue `resumeRunId` from what this client already holds. Without it, replay it all. */
  resumeFrom?: Pick<AgentPreviewCheckpoint, 'lastSeq' | 'buckets'>;
  onRunId?: (runId: string | null) => void;
  /** Called when something worth keeping has been handled, with the event to resume after. */
  onCheckpoint?: (checkpoint: AgentPreviewCheckpoint) => void;
  onUpdate: (next: AgentPreviewBuckets) => void;
};

/** Results and the last event they include. They only make sense together. */
export type AgentPreviewCheckpoint = {
  runId: string;
  inputKey?: string;
  lastSeq: number;
  buckets: AgentPreviewBuckets;
};

export type AgentPreviewOutcome = {
  inputKey?: string;
  runId: string | null;
  buckets: AgentPreviewBuckets;
};

function settleRunning(buckets: AgentPreviewBuckets, settled: SectionStatus): void {
  const next = { ...buckets.sectionStatus };
  for (const section of previewSectionSchema.options) {
    if (next[section] === 'running') next[section] = settled;
  }
  buckets.sectionStatus = next;
}

function flipRunningToError(buckets: AgentPreviewBuckets): void {
  settleRunning(buckets, 'error');
}

function adoptEvidence(buckets: AgentPreviewBuckets, evidence: OnboardingEvidence): void {
  if (buckets.evidence && evidence.revision <= buckets.evidence.revision) return;
  buckets.evidence = evidence;
}

function upsertSource(
  sources: OnboardingSourceStatus[],
  source: OnboardingSourceStatus,
): OnboardingSourceStatus[] {
  return sources.some((known) => known.id === source.id)
    ? sources.map((known) => (known.id === source.id ? source : known))
    : [...sources, source];
}

const SECTION_BUCKET = {
  brand_profile: 'brandProfile',
  voice: 'voice',
  audience: 'audience',
  website: 'website',
  business: 'business',
  strategy: 'strategy',
  guidelines: 'guidelines',
  readiness: 'readiness',
  first_impression: 'firstImpression',
} as const satisfies Record<PreviewSection, keyof AgentPreviewBuckets>;

function applyEnrichProseSection(
  buckets: AgentPreviewBuckets,
  section: PreviewSection,
  data: unknown,
): void {
  switch (section) {
    case 'brand_profile':
      buckets.brandProfile = data as AgentBrandProfile;
      break;
    case 'voice':
      buckets.voice = data as BrandVoice;
      break;
    case 'audience':
      buckets.audience = data as TargetAudience;
      break;
    case 'website':
      buckets.website = data as WebsiteSummary | null;
      break;
    case 'business':
      buckets.business = data as BusinessSummary | null;
      break;
    case 'strategy':
      buckets.strategy = data as BrandStrategy | null;
      break;
    case 'guidelines':
      buckets.guidelines = data as BrandGuidelines | null;
      break;
    case 'readiness':
      buckets.readiness = data as ReadinessAnalysis;
      break;
    case 'first_impression':
      buckets.firstImpression = data as FirstImpression;
      break;
  }
}

/**
 * THE MERGE RULE — see app/agents-ts/onboarding/src/brand_report/frontend.md §4.
 *
 * `complete` fires when the report is renderable, not when work is done. The
 * `result` snapshot can lag the per-section `data` events we've already merged
 * into buckets, and `result.audits`/`first_impression` may be partial. Trust
 * partial state per-field; let `result` fill only what's missing.
 */
export function mergeCompleteResult(
  buckets: AgentPreviewBuckets,
  result: OnboardingPreviewWorkflowResult,
): void {
  buckets.brandProfile ??= result.brand_profile ?? null;
  buckets.readiness ??= result.readiness ?? null;
  buckets.firstImpression ??= result.first_impression ?? null;
  buckets.understanding ??= result.understanding ?? null;

  const structured = result.structured as
    | {
        brand_voice?: BrandVoice;
        target_audience?: TargetAudience;
        business?: BusinessSummary;
        website?: WebsiteSummary | null;
        strategy?: BrandStrategy | null;
        guidelines?: BrandGuidelines | null;
      }
    | undefined;
  buckets.voice ??= structured?.brand_voice ?? null;
  buckets.audience ??= structured?.target_audience ?? null;
  buckets.business ??= structured?.business ?? null;
  buckets.strategy ??= structured?.strategy ?? null;
  buckets.guidelines ??= structured?.guidelines ?? null;
  if (buckets.website === null && structured?.website !== undefined) {
    buckets.website = structured.website;
  }

  if (result.audits) {
    buckets.audits = { ...result.audits, ...buckets.audits };
    const merged: AgentPreviewAuditStatus = { ...buckets.auditStatus };
    for (const k of Object.keys(result.audits) as AuditKey[]) {
      if (merged[k] === undefined) merged[k] = 'available';
    }
    buckets.auditStatus = merged;
  }

  const resultCitations = (result as { citations?: Record<string, unknown> }).citations;
  if (resultCitations) {
    buckets.citations = { ...resultCitations, ...buckets.citations };
  }

  buckets.result = result;
}

// Seed a fresh bucket set from a persisted run snapshot (the returning-user /
// completed-or-partial path, where there is no live stream to replay). Routes
// through mergeCompleteResult so the scorer-lane outputs (per-section audits +
// readiness) — which now land on the snapshot rather than the live `complete`
// — are surfaced, not dropped.
export function seedBucketsFromSnapshot(
  result: OnboardingPreviewWorkflowResult,
): AgentPreviewBuckets {
  const buckets = emptyBuckets();
  mergeCompleteResult(buckets, result);
  return buckets;
}

export function makeEventHandler(buckets: AgentPreviewBuckets, dispatch: () => void) {
  return (event: OnboardingPreviewEvent) => {
    switch (event.type) {
      case 'run':
        buckets.runId = event.runId;
        if (event.skippedDocumentIds) buckets.skippedDocumentIds = event.skippedDocumentIds;
        break;
      case 'source':
        buckets.sources = upsertSource(buckets.sources, event.source);
        break;
      case 'evidence':
        adoptEvidence(buckets, event.evidence);
        break;
      case 'stopped':
        buckets.stopReason = event.reason;
        settleRunning(buckets, 'idle');
        break;
      case 'brand_profile':
        buckets.brandProfile = event.payload;
        break;
      case 'voice':
        buckets.voice = event.payload;
        break;
      case 'audience':
        buckets.audience = event.payload;
        break;
      case 'business':
        buckets.business = event.payload;
        break;
      case 'website':
        buckets.website = event.payload;
        break;
      case 'strategy':
        buckets.strategy = event.payload;
        break;
      case 'guidelines':
        buckets.guidelines = event.payload;
        break;
      case 'readiness':
        buckets.readiness = event.payload;
        break;
      case 'first_impression':
        buckets.firstImpression = event.payload;
        break;
      case 'status':
        buckets.sectionStatus = { ...buckets.sectionStatus, [event.section]: event.status };
        break;
      case 'spark':
        buckets.latestSpark = { section: event.section, label: event.label };
        break;
      // `stream` deltas are the model's structured output mid-generation — half-written
      // JSON, never prose. They keep the watchdog alive upstream and are otherwise
      // dropped here (the default branch), so nothing can render or persist them.
      case 'enrich':
        if (event.section.startsWith('audit.')) {
          const key = event.section.slice('audit.'.length) as AuditKey;
          if (event.data === null) {
            buckets.auditStatus = { ...buckets.auditStatus, [key]: 'unavailable' };
          } else {
            buckets.audits = { ...buckets.audits, [key]: event.data };
            buckets.auditStatus = { ...buckets.auditStatus, [key]: 'available' };
          }
        } else {
          applyEnrichProseSection(buckets, event.section as PreviewSection, event.data);
        }
        break;
      case 'complete':
        if (event.result) mergeCompleteResult(buckets, event.result);
        if (event.status === 'error') flipRunningToError(buckets);
        break;
      case 'error':
        flipRunningToError(buckets);
        break;
      default:
        return;
    }
    dispatch();
  };
}

const SILENCE_THRESHOLD_MS = 30_000;
const WATCHDOG_INTERVAL_MS = 5_000;

function seedBucketsFromResult(
  buckets: AgentPreviewBuckets,
  result: OnboardingPreviewWorkflowResult,
  dispatch: () => void,
): void {
  mergeCompleteResult(buckets, result);
  const next = { ...buckets.sectionStatus };
  for (const section of previewSectionSchema.options) {
    if (next[section] !== 'idle' && next[section] !== 'running') continue;
    // A section the finished run has nothing for did not succeed, whatever the run's status.
    if (buckets[SECTION_BUCKET[section]] !== null) next[section] = 'done';
    else next[section] = next[section] === 'running' ? 'error' : 'skipped';
  }
  buckets.sectionStatus = next;
  dispatch();
}

/** Reconnects in a row that brought no new event before the run is given up on. */
const MAX_RECONNECT_ATTEMPTS = 10;
const RECONNECT_BASE_DELAY_MS = 1_000;
const RECONNECT_MAX_DELAY_MS = 10_000;

export function reconnectDelayMs(attempt: number, error?: unknown): number {
  if (error instanceof PreviewRateLimitedError) return error.retryAfterSeconds * 1_000;
  return Math.min(RECONNECT_BASE_DELAY_MS * 2 ** (attempt - 1), RECONNECT_MAX_DELAY_MS);
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

/** Events that leave something worth resuming from, unlike a progress label or a delta. */
const MILESTONE_EVENTS: ReadonlySet<OnboardingPreviewEvent['type']> = new Set([
  'source',
  'evidence',
  'brand_profile',
  'voice',
  'audience',
  'business',
  'website',
  'strategy',
  'guidelines',
  'readiness',
  'first_impression',
  'enrich',
  'complete',
] as const);

/**
 * Follows one preview run to its end. The run lives on the Backend: a dropped connection, a
 * lost event or a restart is picked up again from the last event handled here, and aborting
 * `signal` stops listening at once (use cancelOnboardingPreview to stop the run itself).
 */
export async function runAgentPreview(
  input: AgentPreviewInput,
  signal: AbortSignal,
): Promise<AgentPreviewOutcome> {
  const buckets = input.resumeFrom ? { ...input.resumeFrom.buckets } : emptyBuckets();
  const dispatch = () => {
    if (!signal.aborted) input.onUpdate({ ...buckets });
  };
  const reducer = makeEventHandler(buckets, dispatch);

  let runId: string | null = input.resumeRunId ?? null;
  let lastEventAt = Date.now();
  let lastSeq = input.resumeFrom?.lastSeq ?? 0;
  // Source states up to here came from the stored checkpoint; replaying the events behind
  // them would show finished sources as being read again.
  let sourcesKnownThrough = 0;
  let sawTerminal = false;
  let milestonePending = false;
  let attempt = 0;
  // A gap the stream still has after one re-read is real: the missing event was never stored.
  let gapAcceptedAfter: number | null = null;
  let watchdogResolved = false;
  let needsReconnect = false;
  let activeController = new AbortController();
  let watchdogTimer: ReturnType<typeof setInterval> | null = null;

  const handleEvent = (event: OnboardingPreviewEvent) => {
    if (signal.aborted) return;
    // A ping proves the connection is open, not that the run is alive: the Backend keeps
    // pinging a run whose worker died. Only real events hold off the status check.
    if (event.type !== 'ping') lastEventAt = Date.now();
    if (event.type === 'complete' || event.type === 'error' || event.type === 'stopped')
      sawTerminal = true;
    if (event.type === 'source' && (event.seq ?? Infinity) <= sourcesKnownThrough) return;
    if (MILESTONE_EVENTS.has(event.type)) milestonePending = true;
    reducer(event);
  };
  const onSequence = (n: number) => {
    if (signal.aborted || n <= lastSeq) return;
    lastSeq = n;
    attempt = 0;
    if (!milestonePending || !runId) return;
    milestonePending = false;
    input.onCheckpoint?.({ runId, inputKey: input.inputKey, lastSeq, buckets: { ...buckets } });
  };

  const onCallerAbort = () => activeController.abort();
  if (signal.aborted) activeController.abort();
  else signal.addEventListener('abort', onCallerAbort, { once: true });

  const seedFromCheckpoint = (checkpoint: OnboardingPreviewCheckpoint | null | undefined) => {
    if (!checkpoint || checkpoint.last_seq < lastSeq) return;
    if (checkpoint.sources.length > 0) {
      buckets.sources = checkpoint.sources;
      sourcesKnownThrough = checkpoint.last_seq;
    }
    if (checkpoint.evidence) adoptEvidence(buckets, checkpoint.evidence);
    dispatch();
  };

  // Asks the Backend where the run stands. A finished run seeds the cards from its
  // snapshot and settles; a running run that is ahead of us asks for a reconnect.
  const syncWithStatus = async (): Promise<'settled' | 'running' | 'gone' | 'unknown'> => {
    if (!runId) return 'gone';
    let snap: Awaited<ReturnType<typeof fetchPreviewStatus>>;
    try {
      snap = await fetchPreviewStatus(runId);
    } catch (error) {
      return isRecoverablePreviewError(error) ? 'unknown' : 'gone';
    }
    if (!snap) return 'gone';
    if (snap.status === 'running') {
      if (snap.lastSeq != null && snap.lastSeq > lastSeq) {
        void trackPreviewReconnect(runId, snap.lastSeq, lastSeq);
        needsReconnect = true;
      }
      return 'running';
    }
    void trackPreviewRecovery(runId, snap.status);
    seedFromCheckpoint(snap.checkpoint);
    if (snap.result) {
      seedBucketsFromResult(buckets, snap.result, dispatch);
    }
    if (snap.checkpoint?.stop_reason) {
      reducer({ type: 'stopped', reason: snap.checkpoint.stop_reason });
    } else if (snap.error) {
      reducer({ type: 'error', message: snap.error.message });
    } else if (snap.status === 'failed') {
      reducer({ type: 'error', message: 'Preview run failed.' });
    }
    watchdogResolved = true;
    return 'settled';
  };

  const tick = async () => {
    if (!runId) return;
    if (buckets.result) return;
    if (Date.now() - lastEventAt < SILENCE_THRESHOLD_MS) return;
    const outcome = await syncWithStatus();
    if (outcome === 'settled' || needsReconnect) activeController.abort();
  };

  const startWatchdog = () => {
    if (watchdogTimer) return;
    watchdogTimer = setInterval(() => {
      void tick();
    }, WATCHDOG_INTERVAL_MS);
  };

  try {
    if (runId) {
      input.onRunId?.(runId);
      handleEvent({ type: 'run', runId, reused: true });
      // What the run already knows shows at once; the replayed events then fill in the rest.
      const stored = await fetchPreviewStatus(runId).catch(() => null);
      seedFromCheckpoint(stored?.checkpoint);
    }
    startWatchdog();

    while (true) {
      if (signal.aborted) throw new Error('Preview aborted');
      needsReconnect = false;
      if (activeController.signal.aborted && !watchdogResolved) {
        activeController = new AbortController();
      }

      try {
        const stream = {
          onEvent: handleEvent,
          onSequence,
          signal: activeController.signal,
          detectGaps: { acceptedAfter: gapAcceptedAfter },
        };
        if (runId) {
          await resumeOnboardingPreview(runId, {
            ...stream,
            lastEventId: lastSeq > 0 ? lastSeq : undefined,
          });
        } else {
          const result = await runOnboardingPreview({
            payload: {
              brandProfile: {
                id: input.brandId,
                brand_name: input.brandName || 'Untitled brand',
                website_url: input.websiteUrl || undefined,
                description: input.description || input.intake?.description || undefined,
              },
              runContext: {
                user_id: input.userId,
                brand_id: input.brandId,
                brand_name: input.brandName || 'Untitled brand',
                created_at: new Date().toISOString(),
                platform_urls: input.websiteUrl ? [input.websiteUrl] : [],
                integrated_platforms: [],
                brand_voice_tags: input.voiceTags,
                integration_account_ids: [],
              },
              scrape: input.scrape ?? null,
              intake: input.intake,
              instagram_profile: input.instagramProfile,
              facebook_profile: input.facebookProfile,
              document_ids: input.documentIds,
              ...(input.readSources ? { read_sources: true } : {}),
            },
            ...stream,
            onRunId: (next) => {
              runId = next;
              if (!signal.aborted) input.onRunId?.(next);
            },
          });
          if (!runId && result.runId) runId = result.runId;
        }
        // The stream ended. Without a last event the connection dropped (a proxy timeout, a
        // Backend deploy) while the run may go on: ask where it stands, and pick it up from
        // the last event if it is still running.
        if (sawTerminal || watchdogResolved) break;
        const standing = await syncWithStatus();
        if (standing === 'settled' || standing === 'gone') break;
        if (attempt >= MAX_RECONNECT_ATTEMPTS) {
          throw new Error('The connection to this analysis was lost. Reload to pick it up again.');
        }
        attempt += 1;
        await pause(reconnectDelayMs(attempt), signal);
      } catch (error) {
        if (watchdogResolved) break;
        if (signal.aborted || !runId || attempt >= MAX_RECONNECT_ATTEMPTS) throw error;
        if (error instanceof PreviewSequenceGapError) {
          gapAcceptedAfter = error.lastSequence;
          attempt += 1;
          continue;
        }
        if (needsReconnect) {
          attempt += 1;
          continue;
        }
        if (!isRecoverablePreviewError(error)) throw error;
        // The report is already here, so losing the connection behind it is not a failure.
        const standing = await syncWithStatus();
        if (standing === 'settled' || (sawTerminal && standing !== 'running')) break;
        if (standing === 'gone') throw error;
        attempt += 1;
        await pause(reconnectDelayMs(attempt, error), signal);
      }
    }

    // The run is over. A section still `running` now will never finish (it timed out
    // or its lane died with the run), and a card waiting on it would draft for ever.
    if (previewSectionSchema.options.some((s) => buckets.sectionStatus[s] === 'running')) {
      flipRunningToError(buckets);
      dispatch();
    }

    if (buckets.stopReason) throw new PreviewStoppedError(buckets.stopReason);
    if (!hasAnyBucket(buckets)) {
      throw new Error('Brand analysis returned no data. Please retry.');
    }

    return { inputKey: input.inputKey, runId, buckets };
  } catch (error) {
    // The cards that arrived stay; the ones still drafting will not finish.
    if (
      !signal.aborted &&
      previewSectionSchema.options.some((s) => buckets.sectionStatus[s] === 'running')
    ) {
      flipRunningToError(buckets);
      dispatch();
    }
    throw error;
  } finally {
    if (watchdogTimer) clearInterval(watchdogTimer);
    signal.removeEventListener('abort', onCallerAbort);
    activeController.abort();
  }
}

/** The job holds the live buckets while it runs, and the outcome that wraps them once done. */
export function bucketsOf(data: unknown): AgentPreviewBuckets | null {
  if (!data || typeof data !== 'object') return null;
  return 'buckets' in data
    ? (data as { buckets: AgentPreviewBuckets }).buckets
    : (data as AgentPreviewBuckets);
}

function hasAnyBucket(b: AgentPreviewBuckets): boolean {
  return Boolean(
    b.voice ||
      b.audience ||
      b.business ||
      b.website ||
      b.readiness ||
      b.brandProfile ||
      b.firstImpression ||
      b.evidence?.usable,
  );
}

async function loadLatestCompletedBuckets(brandId: string): Promise<AgentPreviewBuckets | null> {
  try {
    const latest = await fetchPreviewLatest(brandId);
    if (latest?.status !== 'completed' && latest?.status !== 'partial') return null;
    const snapshot = await fetchPreviewSnapshot(latest.run_id);
    return snapshot?.result ? seedBucketsFromSnapshot(snapshot.result) : null;
  } catch {
    return null;
  }
}

/**
 * What the cards show when a request was refused before any run existed. Clearing them for
 * the attempt must not cost the person results they already have: keep the previous ones,
 * else the brand's latest completed run, else mark every section failed so each card says so.
 */
export async function resultsAfterRejectedRun(
  previous: AgentPreviewBuckets | null,
  brandId: string,
): Promise<AgentPreviewBuckets> {
  if (previous && hasAnyBucket(previous)) return previous;
  const latest = await loadLatestCompletedBuckets(brandId);
  if (latest && hasAnyBucket(latest)) return latest;
  const failed = emptyBuckets();
  for (const section of previewSectionSchema.options) failed.sectionStatus[section] = 'error';
  return failed;
}
