import { z } from 'zod';
import { COMMENT_EXPORT_FORMATS, TIMELINE_STARTS } from './comment-export';
import { addCommentReactionRequestSchema, commentReactionSchema } from './comments';

// The Library's comment routes (LIBRARY_API.comments*). The comment verbs' bodies are the
// request schemas in ./comments; these are the query strings and the answers that had no
// schema while the routes were Next handlers.

/** GET comments. Loose ids on purpose, matching the request schemas the write verbs take. */
export const listCommentsQuerySchema = z.object({
  brandId: z.string().min(1),
  assetId: z.string().min(1),
});
export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;

/** The verbs' answer when nothing is left to return. */
export const commentOkResponseSchema = z.object({ ok: z.literal(true) });

export const commentReactionsQuerySchema = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid(),
});

/** POST and DELETE reactions: one emoji of the caller's on one comment. */
export const commentReactionMutationSchema = addCommentReactionRequestSchema.extend({
  brandId: z.string().uuid(),
});
export type CommentReactionMutation = z.infer<typeof commentReactionMutationSchema>;

export const commentReactionListResponseSchema = z.object({
  reactions: z.array(commentReactionSchema),
});

/** A repeat of a reaction already on record adds nothing and answers `reaction: null`. */
export const commentReactionAddResponseSchema = z.object({
  reaction: commentReactionSchema.nullable(),
});

/** GET timing: the version is the head when none is named. */
export const assetTimingQuerySchema = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid(),
  versionId: z.string().uuid().optional(),
});
export type AssetTimingQuery = z.infer<typeof assetTimingQuerySchema>;

/** GET export: the timed comments of one version as an editing-app marker file. */
export const commentExportQuerySchema = assetTimingQuerySchema.extend({
  format: z.enum(COMMENT_EXPORT_FORMATS),
  timeline: z.enum(TIMELINE_STARTS).default('hour'),
});
export type CommentExportQuery = z.input<typeof commentExportQuerySchema>;
