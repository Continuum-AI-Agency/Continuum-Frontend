import { z } from 'zod';
import { unsplashAttributionSchema, unsplashOrientationSchema } from '../media/unsplash';

// Re-runnable source nodes: `unsplashSearch` and `instagramPull`.
//
// A placed Unsplash photo or Instagram post is a fixed reference; these nodes are the
// re-runnable kind. Every run fetches fresh results on the server (a query → N photos; an
// Instagram account → its latest N posts) and files them on the node as a collection, so the
// nodes downstream fan out over them the way they fan out over a batch.
//
// The two differ in what they keep. An Unsplash photo is HOTLINKED, never stored: the API
// guidelines require `photo.urls.*` to be used as returned, so an item carries the url and
// its credit, and a generator reads the url at submission. An Instagram cover is stored in
// the brand Library, because the CDN url Graph returns expires.

/** One output: the collection of stills the last run fetched. */
export const SOURCE_NODE_IMAGE_OUTPUT_HANDLE = 'image';

/** The most a single run fetches. Unsplash's per-page cap is 30; Instagram's grid read is 50. */
export const SOURCE_NODE_MAX_COUNT = 24;
export const SOURCE_NODE_DEFAULT_COUNT = 6;

const countSchema = z
  .number()
  .int()
  .min(1)
  .max(SOURCE_NODE_MAX_COUNT)
  .default(SOURCE_NODE_DEFAULT_COUNT);

/** Not strict: node data also carries what a run filed onto it, and parsing keeps only these. */
export const unsplashSearchNodeDataSchema = z.object({
  query: z.string().trim().max(200).default(''),
  count: countSchema,
  orientation: unsplashOrientationSchema.optional(),
});
export type UnsplashSearchNodeData = z.infer<typeof unsplashSearchNodeDataSchema>;

/**
 * An empty `handle` pulls the brand's own connected Instagram account; a handle pulls that
 * public business or creator account through Graph business_discovery.
 */
export const instagramPullNodeDataSchema = z.object({
  handle: z.string().trim().max(120).default(''),
  count: countSchema,
});
export type InstagramPullNodeData = z.infer<typeof instagramPullNodeDataSchema>;

/** One item a run fetched, as the node shows it: a hotlinked url or a Library asset. */
export const sourceNodeItemSchema = z
  .object({
    /** Unsplash only: the hotlinked `regular` url a generator reads at submission. */
    url: z.string().url().optional(),
    /** Instagram only: the cover saved to the Library. */
    assetId: z.string().min(1).optional(),
    assetVersionId: z.string().min(1).optional(),
    /** A small preview for the node card: Unsplash's hotlinked `small` url, or the post cover. */
    thumbUrl: z.string().url(),
    /** Unsplash only: the photographer credit shown with the photo wherever it appears. */
    attribution: unsplashAttributionSchema.optional(),
    /** Instagram only: the post it came from. */
    permalink: z.string().url().optional(),
  })
  .strict()
  .refine((item) => Boolean(item.url ?? item.assetId), {
    message: 'a source item is a hotlinked url or a Library asset',
  });
export type SourceNodeItem = z.infer<typeof sourceNodeItemSchema>;

/** What a run files on the node beside its collection. */
export const sourceNodeRunSchema = z
  .object({
    ranAt: z.string().min(1),
    items: z.array(sourceNodeItemSchema).max(SOURCE_NODE_MAX_COUNT),
    /** Instagram only: the account the run actually read, e.g. the brand's own when no handle. */
    account: z.string().optional(),
  })
  .strict();
export type SourceNodeRun = z.infer<typeof sourceNodeRunSchema>;

/** The node-data key a run files its `SourceNodeRun` under. */
export const SOURCE_NODE_RUN_KEY = 'sourceRun';

export const readSourceNodeRun = (data: unknown): SourceNodeRun | null => {
  const run = (data as Record<string, unknown> | null | undefined)?.[SOURCE_NODE_RUN_KEY];
  const parsed = sourceNodeRunSchema.safeParse(run);
  return parsed.success ? parsed.data : null;
};

export const SOURCE_NODE_TYPES = ['unsplashSearch', 'instagramPull'] as const;
export type SourceNodeType = (typeof SOURCE_NODE_TYPES)[number];
export const isSourceNodeType = (type: unknown): type is SourceNodeType =>
  type === 'unsplashSearch' || type === 'instagramPull';
