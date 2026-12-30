/** The Backend answered a preview request with an error status. */
export class PreviewRequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'PreviewRequestError';
    this.status = status;
  }
}

export class PreviewRateLimitedError extends Error {
  retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(`Preview rate limited; retry after ${retryAfterSeconds}s`);
    this.name = 'PreviewRateLimitedError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Numbered frames are contiguous, so a jump means some were lost on the way. */
export class PreviewSequenceGapError extends Error {
  readonly lastSequence: number;
  constructor(lastSequence: number, received: number) {
    super(`Preview stream jumped from event ${lastSequence} to ${received}`);
    this.name = 'PreviewSequenceGapError';
    this.lastSequence = lastSequence;
  }
}

/** The run ended on purpose: the customer cancelled it, or a newer run replaced it. */
export class PreviewStoppedError extends Error {
  readonly reason: 'cancelled' | 'superseded';
  constructor(reason: 'cancelled' | 'superseded') {
    super(`Preview run ${reason}`);
    this.name = 'PreviewStoppedError';
    this.reason = reason;
  }
}

/**
 * A run lives on when its connection drops, so everything but a refusal is worth another
 * look: a network failure, a busy answer, or a Backend that is restarting.
 */
export function isRecoverablePreviewError(error: unknown): boolean {
  if (error instanceof PreviewRequestError) return error.status >= 500 || error.status === 408;
  return true;
}
