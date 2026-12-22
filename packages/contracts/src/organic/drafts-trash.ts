import { z } from 'zod';

/**
 * Planner draft Trash: a deleted draft is set aside (organic_calendar_drafts.deleted_at),
 * hidden from every planner, MCP and publish read, and purged for good 30 days later by a
 * daily cron. Restore never restarts publication. An approved or scheduled post returns as a draft.
 *
 * "Clear drafts" trashes DRAFTS only: unpublished rows whose status is draft, placeholder or
 * failed. Approved and scheduled posts are not drafts, and published posts are never trashed.
 *
 * The Backend routes (`/api/organic/calendar/drafts/{trash,restore,clear/preview,clear}`) and
 * the planner's Trash view and Clear drafts dialog share these envelopes.
 */

export const DRAFT_TRASH_RETENTION_DAYS = 30;

/** The statuses "Clear drafts" may trash. Anything else is a post, not a draft. */
export const CLEARABLE_DRAFT_STATUSES = ['draft', 'placeholder', 'failed'] as const;

/** Statuses that are never trashed, by any path. */
export const UNTRASHABLE_DRAFT_STATUSES = ['published', 'publishing'] as const;

/** When a draft trashed at `deletedAtIso` is purged (ISO), or null for an unreadable stamp. */
export function draftTrashPurgeAt(deletedAtIso: string): string | null {
  const deletedAt = Date.parse(deletedAtIso);
  if (Number.isNaN(deletedAt)) return null;
  return new Date(deletedAt + DRAFT_TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

const draftIdsSchema = z.array(z.string().uuid()).min(1).max(500);

export const draftClearFilterSchema = z
  .object({
    /** Inclusive lower bound on scheduled_date (ISO date or instant). */
    from: z.string().min(1).optional(),
    /** Inclusive upper bound on scheduled_date (ISO date or instant). */
    to: z.string().min(1).optional(),
    platforms: z.array(z.string().min(1)).max(20).optional(),
    draftIds: z.array(z.string().uuid()).max(500).optional(),
  })
  .strict();
export type DraftClearFilterInput = z.infer<typeof draftClearFilterSchema>;

export const clearableDraftSchema = z.object({
  id: z.string(),
  platform: z.string().nullable(),
  scheduled_date: z.string().nullable(),
  status: z.string(),
  caption: z.string().nullable(),
});
export type ClearableDraftRow = z.infer<typeof clearableDraftSchema>;

export const trashedDraftSchema = clearableDraftSchema.extend({
  deleted_at: z.string(),
  deleted_by: z.string().nullable(),
  /** When the daily purge removes it for good. */
  purge_at: z.string().nullable(),
});
export type TrashedDraft = z.infer<typeof trashedDraftSchema>;

// ─── Trash one or more drafts (the planner's Delete) ─────────────────────────

export const trashDraftsRequestSchema = z
  .object({ brandId: z.string().uuid(), draftIds: draftIdsSchema })
  .strict();
export type TrashDraftsRequest = z.infer<typeof trashDraftsRequestSchema>;

export const trashDraftsResponseSchema = z.object({
  trashed: z.array(z.string()),
  /**
   * `published`: published or publishing, never trashed. `not_found`: not one of this brand's
   * live drafts. `not_a_draft` (Clear drafts only): approved or scheduled since the preview.
   */
  refused: z.array(
    z.object({ id: z.string(), reason: z.enum(['published', 'not_found', 'not_a_draft']) }),
  ),
  retentionDays: z.number().int(),
});
export type TrashDraftsResponse = z.infer<typeof trashDraftsResponseSchema>;

// ─── Restore ─────────────────────────────────────────────────────────────────

export const restoreDraftsRequestSchema = z
  .object({ brandId: z.string().uuid(), draftIds: draftIdsSchema })
  .strict();
export type RestoreDraftsRequest = z.infer<typeof restoreDraftsRequestSchema>;

export const restoreDraftsResponseSchema = z.object({ restored: z.array(z.string()) });
export type RestoreDraftsResponse = z.infer<typeof restoreDraftsResponseSchema>;

// ─── List Trash ──────────────────────────────────────────────────────────────

export const listTrashQuerySchema = z.object({
  brandId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
export type ListTrashQuery = z.infer<typeof listTrashQuerySchema>;

export const listTrashResponseSchema = z.object({
  drafts: z.array(trashedDraftSchema),
  retentionDays: z.number().int(),
});
export type ListTrashResponse = z.infer<typeof listTrashResponseSchema>;

// ─── Clear drafts: preview, then confirm ─────────────────────────────────────

export const clearDraftsPreviewRequestSchema = z
  .object({ brandId: z.string().uuid(), filter: draftClearFilterSchema.default({}) })
  .strict();
export type ClearDraftsPreviewRequest = z.infer<typeof clearDraftsPreviewRequestSchema>;

export const clearDraftsPreviewResponseSchema = z.object({
  count: z.number().int(),
  drafts: z.array(clearableDraftSchema),
});
export type ClearDraftsPreviewResponse = z.infer<typeof clearDraftsPreviewResponseSchema>;

/**
 * Confirm trashes the drafts the person saw in the preview: `draftIds` from the preview,
 * re-checked against `filter` on the server, so a draft approved or scheduled since the
 * preview is left alone.
 */
export const clearDraftsConfirmRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    filter: draftClearFilterSchema.default({}),
    draftIds: draftIdsSchema,
  })
  .strict();
export type ClearDraftsConfirmRequest = z.infer<typeof clearDraftsConfirmRequestSchema>;

export const clearDraftsConfirmResponseSchema = trashDraftsResponseSchema;
export type ClearDraftsConfirmResponse = z.infer<typeof clearDraftsConfirmResponseSchema>;
