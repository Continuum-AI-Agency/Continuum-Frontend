import { ApiError } from '@/lib/api/errors';
import type { WorkflowText } from '../../utils/workflowUiFailure';

/**
 * Backend codes as sentences a human can act on, in the user's language.
 *
 * The publishing routes answer `{ error: 'draft_changed' }`, and the node used to render
 * that string verbatim — so the user's feedback for a lost optimistic-concurrency race
 * was the literal text `draft_changed`, with no hint that re-picking the draft fixes it.
 */
const DRAFT_WRITE_MESSAGES: Record<string, (t: WorkflowText) => string> = {
  draft_not_found: (t) => t('draftWriteNotFound'),
  draft_changed: (t) => t('draftWriteChanged'),
  draft_is_not_editable: (t) => t('draftWriteNotEditable'),
  draft_format_mismatch: (t) => t('draftWriteFormatMismatch'),
  draft_write_failed: (t) => t('draftWriteFailed'),
  platform_required: (t) => t('draftWritePlatform'),
  account_not_candidate: (t) => t('draftWritePlatform'),
  day_required: (t) => t('draftWriteDay'),
  invalid_target: (t) => t('draftWriteDay'),
  caption_too_long: (t) => t('draftWriteCaption'),
  asset_unavailable: (t) => t('draftWriteMedia'),
  forbidden: (t) => t('draftWriteForbidden'),
};

/** `invalid_payload` names the refused field in its `details`; the user is told which one. */
const INVALID_FIELD_MESSAGES: Record<string, (t: WorkflowText) => string> = {
  caption: (t) => t('draftWriteCaption'),
  dayId: (t) => t('draftWriteDay'),
  timeOfDay: (t) => t('draftWriteTime'),
  assets: (t) => t('draftWriteMedia'),
  format: (t) => t('draftWriteFormatMismatch'),
  platform: (t) => t('draftWritePlatform'),
  platformAccountId: (t) => t('draftWritePlatform'),
};

const BACKEND_CODE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;

function invalidFields(details: unknown): string[] {
  if (!Array.isArray(details)) return [];
  const fields = details.flatMap((issue: { path?: unknown } | null) => {
    const field = Array.isArray(issue?.path) ? issue.path[0] : undefined;
    return typeof field === 'string' ? [field] : [];
  });
  return [...new Set(fields)];
}

export function describeDraftWriteError(cause: unknown, t: WorkflowText): string {
  const payload = cause instanceof ApiError ? cause.payload : undefined;
  const message = cause instanceof Error ? cause.message : '';
  const code = typeof payload?.error === 'string' ? payload.error : message;

  if (code === 'invalid_payload') {
    const fields = invalidFields(payload?.details);
    const known = fields.flatMap((field) => INVALID_FIELD_MESSAGES[field]?.(t) ?? []);
    if (known.length > 0) return [...new Set(known)].join(' ');
    return fields.length > 0
      ? t('draftWriteField', { field: fields.join(', ') })
      : t('draftWriteUnknown');
  }
  if (Object.hasOwn(DRAFT_WRITE_MESSAGES, code)) return DRAFT_WRITE_MESSAGES[code](t);
  // A code nobody wrote a sentence for is still not something to show a person.
  return message && !BACKEND_CODE.test(message) ? message : t('draftWriteUnknown');
}
