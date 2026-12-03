// A browser render of the Video Editor node has two client steps before anything reaches the
// server: `prepare` (save the canvas, download every source and audio track) and `render` (the
// splice worker encodes the MP4). Neither had a clock: a download that never answered, or a
// worker whose decoder wedged or was killed without an `error` event, left the node at its last
// percentage forever with nothing created server-side (a voice-over export parked at 28%).
// Each step now runs under a watchdog and gets one automatic retry; a step that still fails
// names itself, and every failed attempt is reported to PostHog.

export type TimelineRenderStep = 'prepare' | 'render';

/** `prepare` downloads whole source files, so it gets the long-operation budget; `render` is an
 *  idle bound — the worker reports progress many times a second while it is alive. */
export const RENDER_STEP_IDLE_MS: Record<TimelineRenderStep, number> = {
  prepare: 120_000,
  render: 60_000,
};

export class RenderStepTimeoutError extends Error {
  constructor(step: TimelineRenderStep, ms: number) {
    super(`The ${step} step made no progress for ${Math.round(ms / 1000)} s.`);
    this.name = 'TimeoutError';
  }
}

export class TimelineRenderStepError extends Error {
  readonly step: TimelineRenderStep;
  readonly timedOut: boolean;

  constructor(step: TimelineRenderStep, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'TimelineRenderStepError';
    this.step = step;
    this.timedOut = cause instanceof RenderStepTimeoutError;
  }
}

export type RenderStepAttempt<T> = (signal: AbortSignal, alive: () => void) => Promise<T>;

type RunRenderStepOptions = {
  /** The render's own signal: aborting it (Stop, unmount) is never retried or reported. */
  signal?: AbortSignal;
  idleMs?: number;
  onAttemptFailed?: (failure: {
    step: TimelineRenderStep;
    attempt: number;
    error: unknown;
  }) => void;
};

function runOnce<T>(
  step: TimelineRenderStep,
  attempt: RenderStepAttempt<T>,
  idleMs: number,
  parent?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', onParentAbort);
      settle();
    };
    // The attempt may ignore its signal (a plain fetch): it is abandoned, never awaited.
    function onParentAbort() {
      controller.abort(parent?.reason);
      finish(() => reject(new DOMException('Render stopped', 'AbortError')));
    }
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        controller.abort();
        finish(() => reject(new RenderStepTimeoutError(step, idleMs)));
      }, idleMs);
    };
    if (parent?.aborted) return onParentAbort();
    parent?.addEventListener('abort', onParentAbort, { once: true });
    arm();
    attempt(controller.signal, () => {
      if (!controller.signal.aborted) arm();
    }).then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(error)),
    );
  });
}

/**
 * Runs one render step: a timeout retries once, a rejection is final at once (a missing source
 * or an unsupported codec fails the same way twice, and a render costs minutes to repeat).
 * Throws `TimelineRenderStepError` naming the step, or the abort itself when `signal` fired.
 */
export async function runRenderStep<T>(
  step: TimelineRenderStep,
  attempt: RenderStepAttempt<T>,
  { signal, idleMs = RENDER_STEP_IDLE_MS[step], onAttemptFailed }: RunRenderStepOptions = {},
): Promise<T> {
  for (let attemptNumber = 1; ; attemptNumber += 1) {
    try {
      return await runOnce(step, attempt, idleMs, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      onAttemptFailed?.({ step, attempt: attemptNumber, error });
      if (!(error instanceof RenderStepTimeoutError) || attemptNumber >= 2) {
        throw new TimelineRenderStepError(step, error);
      }
    }
  }
}

/** One PostHog event per failed attempt. posthog-js loads lazily; before it has initialised the
 *  event is dropped, never queued (same contract as the billing funnel). */
export function reportRenderStepFailure(failure: {
  step: TimelineRenderStep;
  attempt: number;
  error: unknown;
}): void {
  if (typeof window === 'undefined') return;
  const props = {
    step: failure.step,
    attempt: failure.attempt,
    timed_out: failure.error instanceof RenderStepTimeoutError,
    error: (failure.error instanceof Error ? failure.error.message : String(failure.error)).slice(
      0,
      500,
    ),
  };
  void import('posthog-js')
    .then(({ default: posthog }) => posthog.capture('studio_render_step_failed', props))
    .catch((error: unknown) => console.warn('[studio-render] telemetry failed', props, error));
}
