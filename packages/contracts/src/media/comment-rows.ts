import { z } from 'zod';
import {
  commentAnnotationSchema,
  commentAttachmentsSchema,
  commentMentionSchema,
  commentVisibilitySchema,
  type MediaComment,
  parseCommentHashtags,
} from './comments';

/**
 * A media.comments row as PostgREST selects and realtime postgres_changes payloads deliver it
 * (replica identity full). The Backend's comment routes, the Frontend's realtime merge and the
 * public share page all map it with commentRowToMediaComment, so the three cannot disagree.
 */
export type MediaCommentRow = {
  id: string;
  brand_id: string;
  asset_id: string;
  version_id: string | null;
  parent_comment_id: string | null;
  body: string;
  mentions?: unknown;
  annotation: unknown;
  attachments?: unknown;
  hashtags?: unknown;
  resolved_at: string | null;
  resolved_by: string | null;
  created_by: string | null;
  external_reviewer_session_id?: string | null;
  visibility?: 'internal' | 'shared' | 'external';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

/** media.comments stores only created_by; the display identity comes from the brand's members. */
export type CommentAuthor = { name: string | null; email: string | null };

// "jane.doe+work" -> "Jane Doe". Display-only; the email stays the identity.
export function displayNameFromEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const local = email.split('@')[0] ?? '';
  const words = local
    .split(/[._+-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return words.length > 0 ? words.join(' ') : null;
}

// A malformed annotation, mentions or attachments payload must never take the whole comment
// down with it — the comment degrades to un-annotated / un-tagged instead.
export function commentRowToMediaComment(
  row: MediaCommentRow,
  authors?: Map<string, CommentAuthor>,
): MediaComment {
  const parsedAnnotation = commentAnnotationSchema.safeParse(row.annotation);
  const parsedMentions = z.array(commentMentionSchema).default([]).safeParse(row.mentions);
  const parsedAttachments = commentAttachmentsSchema.default([]).safeParse(row.attachments);
  const parsedVisibility = commentVisibilitySchema.safeParse(row.visibility);
  const author = row.created_by ? authors?.get(row.created_by) : undefined;
  return {
    id: row.id,
    brandId: row.brand_id,
    assetId: row.asset_id,
    versionId: row.version_id,
    parentCommentId: row.parent_comment_id,
    body: row.body,
    mentions: parsedMentions.success ? parsedMentions.data : [],
    annotation: parsedAnnotation.success ? parsedAnnotation.data : null,
    attachments: parsedAttachments.success ? parsedAttachments.data : [],
    // The database derives them on write; a row selected without the column (or an
    // optimistic one) gets the same parse the trigger runs.
    hashtags: Array.isArray(row.hashtags)
      ? row.hashtags.filter((tag): tag is string => typeof tag === 'string' && tag.length > 0)
      : parseCommentHashtags(row.body),
    // Absent only on rows selected without the column; the column default is internal.
    visibility: parsedVisibility.success ? parsedVisibility.data : 'internal',
    resolvedAt: row.resolved_at,
    resolvedBy: row.resolved_by,
    createdBy: row.created_by,
    authorName: author?.name ?? displayNameFromEmail(author?.email) ?? null,
    authorEmail: author?.email ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
