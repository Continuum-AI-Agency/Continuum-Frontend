import {
  type AttachOrganicCanvasCreativeRequest,
  attachOrganicCanvasCreativeResponseSchema,
  type OrganicCanvasPublishIntent,
  type OrganicCanvasScheduleRequest,
  organicCanvasPublishIntentSchema,
  organicCanvasScheduleReceiptSchema,
  type OrganicCanvasDraftWriteRequest,
  type OrganicCanvasDraftWriteResponse,
  type OrganicCanvasTargetSearchRequest,
  type OrganicCanvasTargetSearchResponse,
  organicCanvasDraftWriteResponseSchema,
  organicCanvasTargetSearchResponseSchema,
  type PaidCanvasAdCreateRequest,
  type PaidCanvasAdCreateResponse,
  paidCanvasAdCreateResponseSchema,
  type PaidCanvasCreativeReplacementRequest,
  type PaidCanvasCreativeReplacementResponse,
  type PaidCanvasTargetSearchRequest,
  type PaidCanvasTargetSearchResponse,
  paidCanvasCreativeReplacementResponseSchema,
  paidCanvasTargetSearchResponseSchema,
} from '@continuum/contracts';
import { getApiBaseUrl } from '@/lib/api/config';
import { http } from '@/lib/api/http';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';

const queryString = (input: Record<string, unknown>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  return params.toString();
};

/**
 * What `/publish-intent` reports: the verdict, the facts that will ACTUALLY be sent, and
 * the hash the backend binds a confirmation to. `intent_hash` is null when the draft is
 * not publishable — there is nothing legitimate to confirm.
 */
export type OrganicPublishIntent = OrganicCanvasPublishIntent;

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getBrowserAccessToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/** Approval is tied to this exact preview. Asking again would orphan the pending grant. */
export function waitingForPaidApproval(error: unknown): boolean {
  return error instanceof Error && error.message === 'APPROVAL_REQUIRED';
}

export const publishingApi = {
  searchOrganic(input: OrganicCanvasTargetSearchRequest) {
    return http.request<OrganicCanvasTargetSearchResponse>({
      path: `/api/ai-studio/publishing/organic/targets?${queryString(input)}`,
      schema: organicCanvasTargetSearchResponseSchema,
    });
  },
  /**
   * Create a Planner draft, or edit the one this node is bound to. An ok is not taken on
   * trust: the row written must be the one asked for, and a caption that was sent must be
   * on it when read back — a save that answered ok while writing nothing was reported as
   * saved, and the post went out empty-handed.
   */
  async writeOrganicDraft(input: OrganicCanvasDraftWriteRequest) {
    const result = await http.request<OrganicCanvasDraftWriteResponse>({
      path: '/api/ai-studio/publishing/organic/drafts',
      method: 'POST',
      body: input,
      schema: organicCanvasDraftWriteResponseSchema,
    });
    if (input.draftId && result.draftId !== input.draftId) {
      throw new Error(WRONG_DRAFT_SAVED_MESSAGE);
    }
    if (input.caption?.trim() && !(await draftHasSavedCaption(result.draftId))) {
      throw new Error(CAPTION_NOT_SAVED_MESSAGE);
    }
    return result;
  },
  attachOrganic(draftId: string, input: AttachOrganicCanvasCreativeRequest) {
    return http.request<import('@continuum/contracts').AttachOrganicCanvasCreativeResponse>({
      path: `/api/ai-studio/publishing/organic/drafts/${encodeURIComponent(draftId)}/creative`,
      method: 'POST',
      body: input,
      schema: attachOrganicCanvasCreativeResponseSchema,
    });
  },
  searchPaid(input: PaidCanvasTargetSearchRequest) {
    return http.request<PaidCanvasTargetSearchResponse>({
      path: `/api/ai-studio/publishing/paid/targets?${queryString(input)}`,
      schema: paidCanvasTargetSearchResponseSchema,
    });
  },
  createPausedAd(input: PaidCanvasAdCreateRequest) {
    return http.request<PaidCanvasAdCreateResponse>({
      path: '/api/ai-studio/publishing/paid/ads',
      method: 'POST',
      body: input,
      schema: paidCanvasAdCreateResponseSchema,
    });
  },
  replacePaid(input: PaidCanvasCreativeReplacementRequest) {
    return http.request<PaidCanvasCreativeReplacementResponse>({
      path: '/api/ai-studio/publishing/paid/replacements',
      method: 'POST',
      body: input,
      schema: paidCanvasCreativeReplacementResponseSchema,
    });
  },
};

// ---------------------------------------------------------------------------
// Publishing — the planner's own routes, unchanged
// ---------------------------------------------------------------------------
//
// These are the same three endpoints the Planner's publish button drives, called
// directly rather than through `usePublishDraft` (which is bound to the planner's
// Zustand store and its `OrganicCalendarDraft` shape). The ceremony is what matters and
// it is preserved exactly: ask what will be sent, show the human THAT, publish with the
// hash their confirmation was taken against.

export async function fetchOrganicPublishIntent(
  draftId: string,
  accountId?: string | null,
): Promise<OrganicPublishIntent | null> {
  try {
    return await http.request<OrganicPublishIntent>({
      path: `/api/organic/calendar/drafts/${encodeURIComponent(draftId)}/publish-intent`,
      method: 'POST',
      body: accountId ? { accountId } : {},
      schema: organicCanvasPublishIntentSchema,
    });
  } catch {
    return null;
  }
}

export const CAPTION_NOT_SAVED_MESSAGE =
  'The caption did not reach the planner draft. Save again, or open the draft in the planner to check it.';
export const WRONG_DRAFT_SAVED_MESSAGE =
  'The planner saved a different draft than the one picked here. Re-select the draft, then save again.';

/**
 * Whether the draft's row carries a caption, read back through publish-intent: read-only,
 * checked against brand access (a teammate's draft reads too, unlike the row GET), and it
 * reports the caption the post would actually go out with. A failed read is not a caption.
 */
export async function draftHasSavedCaption(draftId: string): Promise<boolean> {
  const intent = await fetchOrganicPublishIntent(draftId);
  const length = intent?.caption?.length;
  return typeof length === 'number' && length > 0;
}

/**
 * Publish. Raw `fetch` on purpose: the response is an SSE stream and `http.request`
 * parses JSON, which cannot consume it.
 *
 * NEVER retried automatically, here or anywhere: a publish is not idempotent, and a
 * network error says nothing about whether the post went out — the request may have
 * succeeded and only the response been lost. The user retries deliberately.
 */
export async function publishOrganicDraft(args: {
  draftId: string;
  body: Record<string, unknown>;
}): Promise<ReadableStream<Uint8Array> | null> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/organic/calendar/drafts/${encodeURIComponent(args.draftId)}/publish`,
    { method: 'POST', headers: await authHeaders(), body: JSON.stringify(args.body) },
  );
  if (response.status === 401) throw new Error('Your session expired. Sign in and try again.');
  return response.body;
}

export async function scheduleOrganicDraft(
  draftId: string,
  body: OrganicCanvasScheduleRequest,
): Promise<void> {
  const receipt = await http.request<{ draftId: string; scheduledAt: string; status: 'scheduled' }>(
    {
      path: `/api/organic/calendar/drafts/${encodeURIComponent(draftId)}/schedule-confirmed`,
      method: 'POST',
      body,
      schema: organicCanvasScheduleReceiptSchema,
    },
  );
  if (receipt.draftId !== draftId || receipt.scheduledAt !== body.scheduledAt) {
    throw new Error('The schedule receipt did not match the reviewed post.');
  }
}
