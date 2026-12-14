// Client seam for Library asset comments: the Backend's comment routes (LIBRARY_API.comment*)
// plus the threading and display logic shared by the realtime merge and the sidebar. A row maps
// to a comment in @continuum/contracts, the same mapping the Backend routes and the share page use.

import {
  type AssetTiming,
  assetTimingSchema,
  type CommentExportFormat,
  type CommentReaction,
  type CreateCommentRequest,
  commentReactionListResponseSchema,
  type DeleteCommentRequest,
  LIBRARY_API,
  libraryApiPath,
  libraryCommentAttachmentsResponseSchema,
  listCommentsResponseSchema,
  type MediaComment,
  mediaCommentSchema,
  type PatchCommentMetadataRequest,
  type TimelineStart,
  type UpdateCommentRequest,
} from '@continuum/contracts';
import type { z } from 'zod';
import { downloadBackendFile } from '@/lib/api/download';
import { http } from '@/lib/api/http';
import { LONG_OPERATION_TIMEOUT_MS } from '@/lib/api/timeout';
import {
  createAssetCommentOperation,
  deleteAssetCommentOperation,
  updateAssetCommentOperation,
} from '@/lib/library/creativeOperations';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export type { CommentAuthor, MediaCommentRow } from '@continuum/contracts';
export { commentRowToMediaComment, displayNameFromEmail } from '@continuum/contracts';

export function initialsFor(name: string | null | undefined): string {
  if (!name) return '?';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]?.charAt(0) ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.charAt(0) ?? '') : '';
  const initials = `${first}${last}`.toUpperCase();
  return initials || '?';
}

export type CommentThread = { root: MediaComment; replies: MediaComment[] };

export type CommentThreadGroups = { open: CommentThread[]; resolved: CommentThread[] };

// Top-level comments become thread roots (createdAt ascending, newest last);
// replies nest one level under their parent. A reply whose parent is missing
// (deleted upstream) is promoted to a root so it never silently disappears.
export function buildCommentThreads(comments: MediaComment[]): CommentThreadGroups {
  const byCreated = [...comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const rootIds = new Set(byCreated.filter((c) => !c.parentCommentId).map((c) => c.id));
  const threads = new Map<string, CommentThread>();

  for (const comment of byCreated) {
    const parentId = comment.parentCommentId;
    if (!parentId || !rootIds.has(parentId)) {
      threads.set(comment.id, { root: comment, replies: [] });
    }
  }
  for (const comment of byCreated) {
    const parentId = comment.parentCommentId;
    if (parentId && rootIds.has(parentId)) {
      threads.get(parentId)?.replies.push(comment);
    }
  }

  const all = Array.from(threads.values());
  return {
    open: all.filter((t) => !t.root.resolvedAt),
    resolved: all.filter((t) => Boolean(t.root.resolvedAt)),
  };
}

// Insert-or-replace by id, keeping createdAt order stable for equal ids.
export function upsertComment(list: MediaComment[], incoming: MediaComment): MediaComment[] {
  const index = list.findIndex((c) => c.id === incoming.id);
  if (index === -1) return [...list, incoming];
  const next = [...list];
  next[index] = incoming;
  return next;
}

export type AssetCommentsSnapshot = {
  comments: MediaComment[];
  // The version the asset's file currently comes from, so a caller can tell a
  // comment written on what it is showing from one written on a superseded cut.
  // Null only while the asset's v1 row has not been materialized yet.
  headVersionId: string | null;
};

export async function listCommentsWithVersion(
  brandId: string,
  assetId: string,
): Promise<AssetCommentsSnapshot> {
  const parsed = await http.request<z.infer<typeof listCommentsResponseSchema>>({
    path: libraryApiPath(LIBRARY_API.comments, { brandId, assetId }),
    schema: listCommentsResponseSchema,
  });
  return { comments: parsed.comments, headVersionId: parsed.headVersionId ?? null };
}

export async function listComments(brandId: string, assetId: string): Promise<MediaComment[]> {
  const snapshot = await listCommentsWithVersion(brandId, assetId);
  return snapshot.comments;
}

export async function createComment(input: CreateCommentRequest): Promise<MediaComment> {
  return createAssetCommentOperation(createSupabaseBrowserClient(), {
    ...input,
    idempotencyKey: input.idempotencyKey ?? crypto.randomUUID(),
  });
}

export async function updateComment(input: UpdateCommentRequest): Promise<MediaComment> {
  return updateAssetCommentOperation(createSupabaseBrowserClient(), input);
}

export async function deleteComment(input: DeleteCommentRequest): Promise<void> {
  await deleteAssetCommentOperation(createSupabaseBrowserClient(), input);
}

// The lock toggle and attachments. The Creative Operations create path does not
// carry either yet, so a new comment is created first and then patched here; the
// column default ('internal') means a failed patch can only ever hide a comment
// from share recipients, never expose one.
export async function patchCommentMetadata(
  input: PatchCommentMetadataRequest,
): Promise<MediaComment> {
  return http.request<z.infer<typeof mediaCommentSchema>>({
    path: LIBRARY_API.commentMetadata,
    method: 'PATCH',
    body: input,
    schema: mediaCommentSchema,
  });
}

export type CommentAttachmentPreview = {
  assetId: string;
  kind: 'image' | 'video' | 'audio' | 'file';
  name: string;
  mimeType: string | null;
  url: string | null;
  thumbnailUrl: string | null;
};

export async function listCommentAttachmentPreviews(
  brandId: string,
  assetIds: string[],
): Promise<CommentAttachmentPreview[]> {
  if (assetIds.length === 0) return [];
  const { attachments } = await http.request<
    z.infer<typeof libraryCommentAttachmentsResponseSchema>
  >({
    path: libraryApiPath(LIBRARY_API.commentAttachments, { brandId, ids: assetIds.join(',') }),
    schema: libraryCommentAttachmentsResponseSchema,
  });
  return attachments;
}

// The version's timed comments as an editing-app marker file, saved under the name the Backend gives.
export function downloadCommentExport(params: {
  brandId: string;
  assetId: string;
  versionId: string | null;
  format: CommentExportFormat;
  timeline?: TimelineStart;
}): Promise<void> {
  return downloadBackendFile(
    libraryApiPath(LIBRARY_API.commentExport, {
      brandId: params.brandId,
      assetId: params.assetId,
      format: params.format,
      ...(params.versionId ? { versionId: params.versionId } : {}),
      ...(params.timeline ? { timeline: params.timeline } : {}),
    }),
  );
}

export async function fetchAssetTiming(params: {
  brandId: string;
  assetId: string;
  versionId: string | null;
}): Promise<AssetTiming> {
  return http.request<z.infer<typeof assetTimingSchema>>({
    path: libraryApiPath(LIBRARY_API.commentTiming, {
      brandId: params.brandId,
      assetId: params.assetId,
      ...(params.versionId ? { versionId: params.versionId } : {}),
    }),
    schema: assetTimingSchema,
    // The Backend reads the frame rate from the file's own packets before it answers.
    timeoutMs: LONG_OPERATION_TIMEOUT_MS,
  });
}

// The companion editor view: a compact, chrome-free comment list meant to sit
// beside the NLE (app/open/review/[assetId]).
export function editorViewHref(params: {
  brandId: string;
  assetId: string;
  versionId: string | null;
}): string {
  const query = new URLSearchParams({ brandId: params.brandId });
  if (params.versionId) query.set('versionId', params.versionId);
  return `/open/review/${params.assetId}?${query.toString()}`;
}

// Emoji reactions, read and written as the caller under the table's RLS. Realtime keeps the
// list live afterwards.
export async function listCommentReactions(
  brandId: string,
  assetId: string,
): Promise<CommentReaction[]> {
  const { reactions } = await http.request<z.infer<typeof commentReactionListResponseSchema>>({
    path: libraryApiPath(LIBRARY_API.commentReactions, { brandId, assetId }),
    schema: commentReactionListResponseSchema,
  });
  return reactions;
}

export async function setCommentReaction(input: {
  brandId: string;
  commentId: string;
  emoji: string;
  on: boolean;
}): Promise<void> {
  await http.request({
    path: LIBRARY_API.commentReactions,
    method: input.on ? 'POST' : 'DELETE',
    body: { brandId: input.brandId, commentId: input.commentId, emoji: input.emoji },
  });
}

export type ReactionSummary = { emoji: string; count: number; mine: boolean };

// Per comment, emoji in order of first use, with whether the viewer is among them.
export function summarizeReactions(
  reactions: readonly CommentReaction[],
  currentUserId: string | null,
): Map<string, ReactionSummary[]> {
  const byComment = new Map<string, Map<string, ReactionSummary>>();
  for (const reaction of reactions) {
    const emojis = byComment.get(reaction.commentId) ?? new Map<string, ReactionSummary>();
    const summary = emojis.get(reaction.emoji) ?? { emoji: reaction.emoji, count: 0, mine: false };
    summary.count += 1;
    summary.mine ||= reaction.userId === currentUserId;
    emojis.set(reaction.emoji, summary);
    byComment.set(reaction.commentId, emojis);
  }
  return new Map([...byComment].map(([id, emojis]) => [id, [...emojis.values()]]));
}
