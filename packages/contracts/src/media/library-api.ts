import { z } from 'zod';
import { transcriptSegmentSchema } from './asset';

/**
 * The Library's Backend routes. They answered under the Frontend's /api/library until the
 * Frontend's data path became one (plan W8): reads and writes now go to the Backend, which
 * runs them as the caller under RLS, and these paths are the one place either side names them.
 */
export const LIBRARY_API = {
  assetFields: '/api/media/library/asset-fields',
  assets: '/api/media/library/assets',
  assetsTrash: '/api/media/library/assets/trash',
  browse: '/api/media/library/browse',
  collections: '/api/media/library/collections',
  collectionItems: '/api/media/library/collections/items',
  collectionMembers: '/api/media/library/collections/members',
  comments: '/api/media/library/comments',
  commentAttachments: '/api/media/library/comments/attachments',
  commentExport: '/api/media/library/comments/export',
  commentMetadata: '/api/media/library/comments/metadata',
  commentReactions: '/api/media/library/comments/reactions',
  commentTiming: '/api/media/library/comments/timing',
  customFields: '/api/media/library/custom-fields',
  derived: '/api/media/library/derived',
  facets: '/api/media/library/facets',
  openInCanvas: '/api/media/library/open-in-canvas',
  performance: '/api/media/library/performance',
  ping: '/api/media/library/ping',
  playback: '/api/media/library/playback',
  registerCanvas: '/api/media/library/register-canvas',
  review: '/api/media/library/review',
  reviewLabels: '/api/media/library/review/labels',
  reviewReport: '/api/media/library/review/report',
  search: '/api/media/library/search',
  sign: '/api/media/library/sign',
  stills: '/api/media/library/stills',
  thumbnail: '/api/media/library/thumbnail',
  timelineDrafts: '/api/media/library/timeline-drafts',
  transcript: '/api/media/library/transcript',
  versions: '/api/media/library/versions',
  versionsSign: '/api/media/library/versions/sign',
} as const;

/** A path with its query string: the Library's GET routes take their inputs as query params. */
export function libraryApiPath(
  path: (typeof LIBRARY_API)[keyof typeof LIBRARY_API],
  params: Record<string, string>,
): string {
  return `${path}?${new URLSearchParams(params).toString()}`;
}

export const libraryTranscriptQuerySchema = z.object({
  brandId: z.string().uuid(),
  assetId: z.string().uuid(),
});
export type LibraryTranscriptQuery = z.infer<typeof libraryTranscriptQuerySchema>;

/**
 * One video or audio asset's spoken track. `transcript: null` (never transcribed) and
 * `transcript: ''` (analyzed, no speech) are distinct answers: the viewer words them differently.
 */
export const libraryTranscriptResponseSchema = z.object({
  assetId: z.string(),
  transcript: z.string().nullable(),
  transcriptSegments: z.array(transcriptSegmentSchema).nullable(),
  transcriptSource: z.string().nullable(),
  transcriptLanguage: z.string().nullable().optional(),
});
export type LibraryTranscriptResponse = z.infer<typeof libraryTranscriptResponseSchema>;
