/**
 * A write that reaches an ad platform is two calls (owner decision, 2027-01-01): a preview
 * that returns a confirm token valid for ten minutes, then the same request with that token.
 * The Backend asks for an admin when the write activates something, raises a budget past the
 * brand's cap, or the brand has an approval chain, and says so on the preview.
 *
 * A preview that needs an admin stops here. Its token is only good for an admin, so confirming
 * it would only be refused, and nothing is written. The refusal is an ApiError whose payload
 * carries the Backend's code (`needs_admin`), so `uiErrorSentence` shows the reader's own copy.
 *
 * A first answer that is no preview is the write itself: a Backend without the rule wrote it.
 * A Backend older still refuses the preview's `mode` key (its request schemas are strict, 400
 * `invalid_payload`); that one gets the plain request once, which is how it always wrote, so
 * this Frontend can ship before the Backend that asks for the confirm.
 */

import { z } from 'zod';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';
import type { RequestOptions } from '@/lib/api/http.types';

const adWritePreviewSchema = z.object({
  mode: z.literal('preview'),
  confirm_token: z.string().min(1),
  expires_at: z.string().optional(),
  needs_admin: z.boolean(),
  reasons: z.array(z.string()).default([]),
});

export type AdWritePreview = z.infer<typeof adWritePreviewSchema>;

type AdWriteOptions<TResponse> = Pick<RequestOptions<TResponse>, 'path' | 'schema' | 'signal'> & {
  body: object;
};

/** The 400 a strict request schema gives for a key it does not know, naming `mode`. */
function refusesPreviewKey(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 400) return false;
  const details = error.payload?.details;
  if (error.payload?.error !== 'invalid_payload' || !Array.isArray(details)) return false;
  return details.some((issue: unknown) => {
    const { code, keys } = (issue ?? {}) as { code?: unknown; keys?: unknown };
    return code === 'unrecognized_keys' && Array.isArray(keys) && keys.includes('mode');
  });
}

export async function confirmedAdWrite<TResponse = unknown>(
  options: AdWriteOptions<TResponse>,
): Promise<TResponse> {
  const { path, body, schema, signal } = options;
  let first: unknown;
  try {
    first = await http.request<unknown>({
      path,
      method: 'POST',
      body: { ...body, mode: 'preview' },
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (!refusesPreviewKey(error)) throw error;
    return http.request<TResponse>({
      path,
      method: 'POST',
      body,
      schema,
      cache: 'no-store',
      signal,
    });
  }
  const preview = adWritePreviewSchema.safeParse(first);
  if (!preview.success) return schema ? schema.parse(first) : (first as TResponse);

  if (preview.data.needs_admin) {
    // The message is only a fallback for a caller that prints it raw; the code carries the copy.
    throw new ApiError('An admin of the brand approves this change.', 403, undefined, {
      error: 'needs_admin',
      reasons: preview.data.reasons,
    });
  }

  return http.request<TResponse>({
    path,
    method: 'POST',
    body: { ...body, confirmToken: preview.data.confirm_token },
    schema,
    cache: 'no-store',
    signal,
  });
}
