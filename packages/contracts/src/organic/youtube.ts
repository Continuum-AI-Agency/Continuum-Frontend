import { z } from 'zod';

export const youtubePrivacyStatusSchema = z.enum(['public', 'unlisted', 'private']);

/** The metadata reviewed by the user and sent unchanged to YouTube. */
export const youtubePublishMetadataSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((value) => !/[<>]/.test(value), 'YouTube titles cannot contain < or >'),
    privacyStatus: youtubePrivacyStatusSchema,
    selfDeclaredMadeForKids: z.boolean(),
    containsSyntheticMedia: z.boolean(),
  })
  .strict();
export type YouTubePublishMetadata = z.infer<typeof youtubePublishMetadataSchema>;
export const youtubePublishOptionsSchema = youtubePublishMetadataSchema.partial();

export const youtubePostingIssueSchema = z.enum([
  'reconnect_required',
  'upload_permission_missing',
]);
export type YouTubePostingIssue = z.infer<typeof youtubePostingIssueSchema>;

/** Null means older connection metadata did not retain Google's granted scopes. */
export function hasYouTubeUploadScope(scopes: unknown): boolean | null {
  const granted = Array.isArray(scopes)
    ? scopes.flatMap((scope) => (typeof scope === 'string' ? scope.split(/[\s,]+/) : []))
    : typeof scopes === 'string'
      ? scopes.split(/[\s,]+/)
      : [];
  if (granted.length === 0) return null;
  return ['youtube.upload', 'youtube', 'youtubepartner', 'youtube.force-ssl'].some((scope) =>
    granted.includes(`https://www.googleapis.com/auth/${scope}`),
  );
}
