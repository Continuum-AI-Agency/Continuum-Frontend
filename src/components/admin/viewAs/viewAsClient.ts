// Browser half of admin "View as": the response contract of supabase/functions/admin-view-as
// (validated with Zod at the boundary, since the edge function cannot import @continuum/contracts),
// the brand list it picks from, and the reason-carrying impersonation request.

import { z } from 'zod';
import { readEdgeError } from '@/lib/supabase/edgeErrorMessage';

const viewMediaSchema = z.object({
  kind: z.enum(['image', 'video']),
  role: z.enum(['asset', 'cover', 'storyboard']),
  url: z.string().url().nullable(),
  missing: z.boolean(),
  /** A link stored on the customer's draft, not one of our objects: never loaded inline. */
  external: z.boolean(),
});

const viewDraftSchema = z.object({
  id: z.string(),
  day: z.string().nullable(),
  scheduledAt: z.string().nullable(),
  platform: z.string().nullable(),
  status: z.string(),
  mediaStage: z.string().nullable(),
  title: z.string().nullable(),
  caption: z.string(),
  hashtags: z.array(z.string()),
  media: z.array(viewMediaSchema),
});

export const viewAsWeekSchema = z.object({
  requestId: z.string(),
  brand: z.object({ id: z.string(), name: z.string().nullable(), timeZone: z.string() }),
  week: z.object({
    start: z.string(),
    endExclusive: z.string(),
    days: z.array(z.string()).length(7),
  }),
  drafts: z.array(viewDraftSchema),
  truncated: z.boolean(),
  mediaSigningFailedBuckets: z.array(z.string()),
});

export type ViewAsWeek = z.infer<typeof viewAsWeekSchema>;
export type ViewAsDraft = z.infer<typeof viewDraftSchema>;
export type ViewAsMedia = z.infer<typeof viewMediaSchema>;

export type ViewAsBrand = { id: string; name: string };

/** Only `functions.invoke` is used, so tests pass a fake with just that. */
export type EdgeInvoker = {
  functions: {
    invoke: (
      name: string,
      options: { method?: 'POST'; body: Record<string, unknown> },
    ) => Promise<{ data: unknown; error: unknown }>;
  };
};

export type ViewAsResult =
  | { ok: true; week: ViewAsWeek }
  | { ok: false; message: string; status: number | null };

export async function loadViewAsWeek(
  client: EdgeInvoker,
  input: { brandId: string; reason: string; weekStart: string | null },
): Promise<ViewAsResult> {
  const { data, error } = await client.functions.invoke('admin-view-as', {
    method: 'POST',
    body: {
      brandId: input.brandId,
      reason: input.reason,
      ...(input.weekStart ? { weekStart: input.weekStart } : {}),
    },
  });
  if (error) {
    const { message, status } = await readEdgeError(error, 'View-as request failed');
    return { ok: false, message, status };
  }
  const parsed = viewAsWeekSchema.safeParse(data);
  if (!parsed.success) {
    console.error('[ViewAs] unexpected admin-view-as response', parsed.error.issues);
    return { ok: false, message: 'Unexpected response from admin-view-as', status: null };
  }
  return { ok: true, week: parsed.data };
}

const brandPageSchema = z.object({
  brands: z.array(z.object({ id: z.string(), brand_name: z.string().nullable().optional() })),
  pagination: z
    .object({ has_more: z.boolean().optional(), next_offset: z.number().nullable().optional() })
    .optional(),
});

/** The admin brand list the Brands tab already reads (admin-workflow-library list_brands). */
export async function listViewAsBrands(client: EdgeInvoker): Promise<ViewAsBrand[]> {
  const brands: ViewAsBrand[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const { data, error } = await client.functions.invoke('admin-workflow-library', {
      method: 'POST',
      body: { action: 'list_brands', limit: 1000, offset },
    });
    if (error) {
      const { message } = await readEdgeError(error, 'Brand list request failed');
      throw new Error(message, { cause: error });
    }
    const page = brandPageSchema.parse(data);
    brands.push(...page.brands.map((b) => ({ id: b.id, name: b.brand_name ?? b.id })));
    const next = page.pagination?.has_more ? (page.pagination.next_offset ?? null) : null;
    if (next !== null && next <= offset) throw new Error('Brand pagination did not advance');
    offset = next;
  }
  return brands.sort((a, b) => a.name.localeCompare(b.name));
}

/** A one-time sign-in link as the target user; impersonate-user needs no reason. */
export async function requestImpersonationLink(
  client: EdgeInvoker,
  input: { targetUserId: string },
): Promise<{ ok: true; link: string } | { ok: false; message: string }> {
  const { data, error } = await client.functions.invoke('impersonate-user', {
    method: 'POST',
    body: { target_id: input.targetUserId },
  });
  if (error) {
    const { message } = await readEdgeError(error, 'Unable to generate link.');
    return { ok: false, message };
  }
  const parsed = z.object({ tokenHash: z.string().min(1) }).safeParse(data);
  if (!parsed.success) return { ok: false, message: 'Failed to generate link' };
  // This app redeems the token itself (app/auth/impersonate/route.ts), on the host staff use.
  const link = new URL('/auth/impersonate', window.location.origin);
  link.searchParams.set('token_hash', parsed.data.tokenHash);
  return { ok: true, link: link.href };
}

/** Monday-anchored week arithmetic on YYYY-MM-DD strings, as the edge function computes it. */
export function shiftWeek(weekStart: string, weeks: number): string {
  const [y, m, d] = weekStart.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + weeks * 7)).toISOString().slice(0, 10);
}
