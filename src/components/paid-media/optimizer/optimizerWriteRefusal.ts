/**
 * The optimizer's ad-platform writes ask for a brand admin (owner decision, 2027-01-01). The
 * database refuses a member with the message `needs_admin` (SQLSTATE 42501, the reasons in
 * `details`), and the optimizer edges answer 403 `{ error: 'needs_admin', reasons }`.
 *
 * Both become one error whose `code` the shared error copy reads (`uiErrorSentence` →
 * `adWriteNeedsAdmin`), so no screen reads the refusal as "this ad account isn't assigned to
 * this brand" (a bare 42501) or "couldn't reach the optimizer" (a bare 403).
 */

export const NEEDS_ADMIN = 'needs_admin';

export class OptimizerNeedsAdminError extends Error {
  readonly code = NEEDS_ADMIN;
  readonly reasons: string[];

  constructor(reasons: string[]) {
    // Only a fallback for a caller that prints the message raw; the code carries the copy.
    super('An admin of the brand approves this change.');
    this.name = 'OptimizerNeedsAdminError';
    this.reasons = reasons;
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/** The database's refusal, from a PostgREST error; null for any other error. */
export function rpcNeedsAdmin(error: unknown): OptimizerNeedsAdminError | null {
  if (!error || typeof error !== 'object') return null;
  const { message, details } = error as { message?: unknown; details?: unknown };
  if (message !== NEEDS_ADMIN) return null;
  return new OptimizerNeedsAdminError(
    typeof details === 'string' && details.length > 0 ? details.split('; ') : [],
  );
}

/** An edge's refusal, from supabase-js's FunctionsHttpError (the body is on `context`). */
export async function edgeNeedsAdmin(error: unknown): Promise<OptimizerNeedsAdminError | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!(context instanceof Response) || context.status !== 403) return null;
  try {
    const body = (await context.clone().json()) as { error?: unknown; reasons?: unknown };
    return body?.error === NEEDS_ADMIN ? new OptimizerNeedsAdminError(strings(body.reasons)) : null;
  } catch {
    return null;
  }
}
