import { describe, expect, it, mock } from 'bun:test';
import { RenderStepTimeoutError, runRenderStep, TimelineRenderStepError } from './renderSteps';

const hang = () => new Promise<never>(() => undefined);

describe('runRenderStep', () => {
  it('times out a hung attempt, retries once, then fails naming the step', async () => {
    const attempt = mock(hang);
    const onAttemptFailed = mock(() => undefined);

    const failure = await runRenderStep('prepare', attempt, { idleMs: 10, onAttemptFailed }).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(TimelineRenderStepError);
    expect((failure as TimelineRenderStepError).step).toBe('prepare');
    expect((failure as TimelineRenderStepError).timedOut).toBe(true);
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(onAttemptFailed).toHaveBeenCalledTimes(2);
    expect(onAttemptFailed.mock.calls[0]?.[0]).toMatchObject({ step: 'prepare', attempt: 1 });
    expect((onAttemptFailed.mock.calls[1]?.[0] as { error: unknown }).error).toBeInstanceOf(
      RenderStepTimeoutError,
    );
  });

  it('aborts the timed-out attempt and succeeds on the retry', async () => {
    const signals: AbortSignal[] = [];
    const attempt = mock((signal: AbortSignal) => {
      signals.push(signal);
      return signals.length === 1 ? hang() : Promise.resolve('ok');
    });

    await expect(runRenderStep('render', attempt, { idleMs: 10 })).resolves.toBe('ok');
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
  });

  it('treats progress as liveness: an attempt that keeps reporting is never cut', async () => {
    const attempt = mock(
      (_signal: AbortSignal, alive: () => void) =>
        new Promise<string>((resolve) => {
          let ticks = 0;
          const timer = setInterval(() => {
            alive();
            ticks += 1;
            if (ticks === 6) {
              clearInterval(timer);
              resolve('done');
            }
          }, 5);
        }),
    );

    await expect(runRenderStep('render', attempt, { idleMs: 15 })).resolves.toBe('done');
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it('fails a rejecting attempt at once, without a retry', async () => {
    const attempt = mock(() => Promise.reject(new Error('Audio item a1: no connected source')));
    const onAttemptFailed = mock(() => undefined);

    const failure = await runRenderStep('prepare', attempt, {
      idleMs: 1_000,
      onAttemptFailed,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TimelineRenderStepError);
    expect((failure as TimelineRenderStepError).timedOut).toBe(false);
    expect((failure as Error).message).toBe('Audio item a1: no connected source');
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(onAttemptFailed).toHaveBeenCalledTimes(1);
  });

  it('rejects at once with the abort when the render is stopped, and never reports it', async () => {
    const controller = new AbortController();
    const onAttemptFailed = mock(() => undefined);
    const running = runRenderStep('render', hang, {
      idleMs: 1_000,
      signal: controller.signal,
      onAttemptFailed,
    });
    controller.abort();

    const failure = await running.catch((error: unknown) => error);
    expect((failure as Error).name).toBe('AbortError');
    expect(onAttemptFailed).not.toHaveBeenCalled();
  });
});
