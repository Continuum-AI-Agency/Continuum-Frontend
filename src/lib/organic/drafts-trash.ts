// Planner draft Trash: the browser side of the Backend's /api/organic/agent/drafts/{trash,restore,clear}
// routes. A deleted draft goes to Trash for 30 days and returns without an active publishing schedule.
import {
  type ClearDraftsPreviewResponse,
  clearDraftsConfirmResponseSchema,
  clearDraftsPreviewResponseSchema,
  type DraftClearFilterInput,
  type ListTrashResponse,
  listTrashResponseSchema,
  type RestoreDraftsResponse,
  restoreDraftsResponseSchema,
  type TrashDraftsResponse,
  trashDraftsResponseSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

const BASE = '/api/organic/agent/drafts';

export function trashDrafts(brandId: string, draftIds: string[]): Promise<TrashDraftsResponse> {
  return request<TrashDraftsResponse>({
    path: `${BASE}/trash`,
    method: 'POST',
    body: { brandId, draftIds },
    schema: trashDraftsResponseSchema,
  });
}

export function restoreDrafts(brandId: string, draftIds: string[]): Promise<RestoreDraftsResponse> {
  return request<RestoreDraftsResponse>({
    path: `${BASE}/restore`,
    method: 'POST',
    body: { brandId, draftIds },
    schema: restoreDraftsResponseSchema,
  });
}

export function listTrashedDrafts(brandId: string, limit?: number): Promise<ListTrashResponse> {
  const params = new URLSearchParams({ brandId });
  if (limit) params.set('limit', String(limit));
  return request<ListTrashResponse>({
    path: `${BASE}/trash?${params}`,
    schema: listTrashResponseSchema,
  });
}

export function previewClearDrafts(
  brandId: string,
  filter: DraftClearFilterInput,
): Promise<ClearDraftsPreviewResponse> {
  return request<ClearDraftsPreviewResponse>({
    path: `${BASE}/clear/preview`,
    method: 'POST',
    body: { brandId, filter },
    schema: clearDraftsPreviewResponseSchema,
  });
}

export function confirmClearDrafts(
  brandId: string,
  filter: DraftClearFilterInput,
  draftIds: string[],
): Promise<TrashDraftsResponse> {
  return request<TrashDraftsResponse>({
    path: `${BASE}/clear`,
    method: 'POST',
    body: { brandId, filter, draftIds },
    schema: clearDraftsConfirmResponseSchema,
  });
}

/** Inclusive day range (YYYY-MM-DD) to the instant bounds the clear filter takes, in local time. */
export function dayRangeToClearBounds(
  fromDay: string | null,
  toDay: string | null,
): Pick<DraftClearFilterInput, 'from' | 'to'> {
  const bounds: Pick<DraftClearFilterInput, 'from' | 'to'> = {};
  if (fromDay) bounds.from = new Date(`${fromDay}T00:00:00`).toISOString();
  if (toDay) bounds.to = new Date(`${toDay}T23:59:59.999`).toISOString();
  return bounds;
}
