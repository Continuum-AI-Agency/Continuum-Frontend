import { z } from 'zod';

// Date.parse alone rolls impossible dates (e.g. 2025-02-29) into the next month.
export function isOrganicMetricDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const time = Date.parse(day);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}

const point = z
  .object({ day: z.string().refine(isOrganicMetricDay), value: z.number().finite() })
  .strict();
const dailyPoints = z
  .array(point)
  .min(2)
  .max(31)
  .refine((points) => {
    const first = points[0];
    const last = points.at(-1);
    return (
      !!first &&
      !!last &&
      Date.parse(last.day) - Date.parse(first.day) <= 30 * 86_400_000 &&
      points.every((point, i) => i === 0 || point.day > (points[i - 1]?.day ?? ''))
    );
  });

// UI-only projection. provider IDs are stable keys, never display labels. Image bytes, CDN
// addresses and credentials have no representation here. A tile joins by chatMediaRefKey.
const metric = z
  .object({
    key: z.string().regex(/^[a-z][a-z_]{0,39}$/),
    value: z.number().finite(),
    unit: z.enum(['count', 'percent', 'seconds', 'ratio']).optional(),
    points: dailyPoints.optional(),
  })
  .strict()
  .refine(({ value, points }) => !points || points.at(-1)?.value === value);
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
    metrics: metrics.refine((values) => !values?.some((value) => value.points)),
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
  .refine((result) => !!(result.posts || result.metrics))
  .refine(
    ({ kind, metrics, to }) =>
      !metrics?.some(
        ({ points }) =>
          points && (kind !== 'metrics' || (to !== undefined && points.at(-1)?.day !== to)),
      ),
  );
export type OrganicChatPresentation = z.infer<typeof organicChatPresentationSchema>;
