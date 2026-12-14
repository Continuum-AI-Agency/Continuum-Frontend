// Browser fetchers for the review-workflow API. Responses are validated
// against the contracts schemas at the boundary.

import {
  LIBRARY_API,
  type ListReviewEventsResponse,
  type ListReviewStateLabelsResponse,
  libraryApiPath,
  listReviewEventsResponseSchema,
  listReviewStateLabelsResponseSchema,
  REVIEW_EDGE_FUNCTION,
  type RequestCollectionReviewResult,
  type ReviewCustomState,
  type ReviewEdgeRequest,
  type ReviewStateLabel,
  type ReviewTransitionRequest,
  type ReviewTransitionResponse,
  requestCollectionReviewResultSchema,
  resolveReviewStateLabels,
  reviewTransitionResponseSchema,
  type SetAssetReviewStateResult,
  setAssetReviewStateResultSchema,
  setReviewStateLabelsResultSchema,
} from '@continuum/contracts';
import type { z } from 'zod';
import { downloadBackendFile } from '@/lib/api/download';
import { http } from '@/lib/api/http';
import { transitionAssetReviewOperation } from '@/lib/library/creativeOperations';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export async function transitionReviewStatus(
  request: ReviewTransitionRequest,
): Promise<ReviewTransitionResponse> {
  const result = await transitionAssetReviewOperation(createSupabaseBrowserClient(), {
    ...request,
    idempotencyKey: crypto.randomUUID(),
  });
  return reviewTransitionResponseSchema.parse(result);
}

// The audit trail, newest first, and each version's own decided state.
export function listReviewEvents(params: {
  brandId: string;
  assetId: string;
}): Promise<ListReviewEventsResponse> {
  return http.request({
    path: libraryApiPath(LIBRARY_API.review, params),
    schema: listReviewEventsResponseSchema,
  });
}

export type BrandReviewStates = ListReviewStateLabelsResponse;

export function fetchReviewStateLabels(brandId: string): Promise<BrandReviewStates> {
  return http.request({
    path: libraryApiPath(LIBRARY_API.reviewLabels, { brandId, includeOrigins: '1' }),
    schema: listReviewStateLabelsResponseSchema,
  });
}

// Review writes run through the library-review edge function with the user's
// JWT: it verifies the caller and pins them as the dispatcher's actor.
async function invokeReviewEdge<T>(request: ReviewEdgeRequest, schema: z.ZodType<T>): Promise<T> {
  const { data, error } = await createSupabaseBrowserClient().functions.invoke(
    REVIEW_EDGE_FUNCTION,
    { body: request },
  );
  if (error) {
    const response = (error as { context?: unknown }).context;
    let detail: string | null = null;
    if (response instanceof Response) {
      try {
        const body = (await response.clone().json()) as { error?: unknown };
        if (typeof body.error === 'string') detail = body.error;
      } catch {
        // A platform failure may not send JSON; the invoke error names it instead.
      }
    }
    throw new Error(detail ?? error.message);
  }
  return schema.parse(data);
}

// The five labels and the brand's whole custom-state list in one write; a custom
// state left out of the list is deleted.
export async function saveReviewStateLabels(
  brandId: string,
  labels: ReviewStateLabel[],
  customStates: Array<Omit<ReviewCustomState, 'id'> & { id?: string }>,
): Promise<BrandReviewStates> {
  const result = await invokeReviewEdge(
    { action: 'set_review_state_labels', brandId, labels, customStates },
    setReviewStateLabelsResultSchema,
  );
  return {
    labels: Object.values(resolveReviewStateLabels(result.labels)).sort(
      (a, b) => a.position - b.position,
    ),
    customStates: result.customStates,
  };
}

// A base status or a custom state on the head, or on one older version.
export function setAssetReviewState(
  input: Omit<Extract<ReviewEdgeRequest, { action: 'set_asset_review_state' }>, 'action'>,
): Promise<SetAssetReviewStateResult> {
  return invokeReviewEdge(
    { action: 'set_asset_review_state', ...input },
    setAssetReviewStateResultSchema,
  );
}

export function requestCollectionReview(
  input: Omit<Extract<ReviewEdgeRequest, { action: 'request_collection_review' }>, 'action'>,
): Promise<RequestCollectionReviewResult> {
  return invokeReviewEdge(
    { action: 'request_collection_review', ...input },
    requestCollectionReviewResultSchema,
  );
}

// The approval audit as a CSV download: brand-wide, or narrowed to one collection or asset.
export function downloadApprovalReport(params: {
  brandId: string;
  collectionId?: string;
  assetId?: string;
}): Promise<void> {
  const query: Record<string, string> = { brandId: params.brandId };
  if (params.collectionId) query.collectionId = params.collectionId;
  if (params.assetId) query.assetId = params.assetId;
  return downloadBackendFile(libraryApiPath(LIBRARY_API.reviewReport, query));
}
