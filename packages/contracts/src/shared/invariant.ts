// A runtime assertion for paths that ASSUME a state instead of validating it.
//
// Validation answers a caller ("that draft is not approved"); an invariant names a bug: the code
// already established the condition upstream (a claim, a quote, a guard), so reaching here
// without it means that upstream changed or broke. Throwing stops the money or data harm at the
// point it would happen, and `context` carries what a person needs to reconstruct it.
//
// No reporting here: contracts runs in the Frontend and the Backend alike, so each side's error
// tracker picks InvariantError up at its own boundary (the Backend attaches `context` to Sentry).

export class InvariantError extends Error {
  readonly context: Record<string, unknown>;

  constructor(message: string, context: Record<string, unknown> = {}) {
    super(message);
    this.name = 'InvariantError';
    this.context = context;
  }
}

export function invariant(
  condition: unknown,
  message: string,
  context?: Record<string, unknown>,
): asserts condition {
  if (!condition) throw new InvariantError(message, context);
}
