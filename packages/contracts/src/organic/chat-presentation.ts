import { z } from 'zod';

// UI-only projection. provider IDs are stable keys, never display labels. Image bytes, CDN
// addresses and credentials have no representation here. A tile joins by chatMediaRefKey.
const metric = z
  .object({
    key: z.string().regex(/^[a-z][a-z_]{0,39}$/),
    value: z.number().finite(),
    unit: z.enum(['count', 'percent', 'seconds', 'ratio']).optional(),
  })
  .strict();
const metrics = z.array(metric).min(1).max(8).optional();
const display = z
  .string()
  .trim()
  .min(1)
  .max(96)
  .refine(
    (text) =>
      !/(?:https?|data|blob|javascript|file):|bearer\s|(?:api[_-]?key|token|secret|password|signature)\s*[:=]/i.test(
        text,
      ),
  );
const platform = z.enum(['instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x']).optional();
const account = display.refine((name) => !/^@?(?:\d+|[a-f\d-]{32,})$/i.test(name)).optional();
const date = z
  .string()
  .max(40)
  .refine((text) => /^\d{4}-\d\d-\d\d(?:[T ].*)?$/.test(text) && Number.isFinite(Date.parse(text)))
  .optional();
// Exact public post pages. Never accept an arbitrary destination on a social host.
export const organicPostPermalinkSchema = z
  .string()
  .max(512)
  .regex(
    /^https:\/\/(?:(?:www\.)?(?:instagram\.com\/(?:p|reel|tv)\/[\w-]+|tiktok\.com\/@[\w.-]+\/video\/\d+|youtube\.com\/(?:shorts\/[\w-]+|watch\?v=[\w-]+)|facebook\.com\/(?:[\w.-]+\/(?:posts|videos)\/|reel\/)[\w-]+|x\.com\/[\w-]+\/status\/\d+|linkedin\.com\/posts\/[\w-]+)|youtu\.be\/[\w-]+)\/?$/i,
  );
const post = z
  .object({
    id: z
      .string()
      .min(1)
      .max(160)
      .regex(/^[\w.:~-]+$/),
    platform,
    account,
    caption: z
      .string()
      .min(1)
      .max(240)
      .refine(
        (text) =>
          !/(?:https?|blob|data|javascript|file):|bearer\s|(?:api[_-]?key|token|secret|password|signature)\s*[:=]/i.test(
            text,
          ),
      )
      .optional(),
    at: date,
    status: display.optional(),
    format: display.optional(),
    permalink: organicPostPermalinkSchema.optional(),
    mediaKey: z
      .string()
      .max(220)
      .regex(/^(?:draft|platform|competitor):[\w.:~-]+$/)
      .optional(),
    trial: z.boolean().optional(),
    metrics,
  })
  .strict();
export const organicChatPresentationSchema = z
  .object({
    kind: z.enum(['planner', 'own', 'competitor', 'metrics']),
    platform,
    account,
    from: date,
    to: date,
    metrics,
    posts: z.array(post).min(1).max(8).optional(),
  })
  .strict()
  .refine((result) => !!(result.posts || result.metrics));
export type OrganicChatPresentation = z.infer<typeof organicChatPresentationSchema>;
