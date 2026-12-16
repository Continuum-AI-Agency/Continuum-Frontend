import { NextResponse } from 'next/server';
import { z } from 'zod';
import { organicEdgeErrorResponse } from '@/lib/organic-metrics/edgeErrorResponse';
import {
  organicAnalyticsScopeSchema,
  organicDateRangePresetSchema,
  organicMetricsResponseSchema,
} from '@/lib/schemas/organicMetrics';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const requestSchema = z.object({
  brandId: z.string().min(1),
  integrationAccountId: z.string().min(1),
  range: z
    .object({
      preset: organicDateRangePresetSchema,
      custom: z.object({ from: z.iso.date(), to: z.iso.date() }).optional(),
    })
    .refine(
      ({ preset, custom }) => preset !== 'custom' || (custom && custom.from <= custom.to),
      'Custom range requires ordered dates',
    ),
  forceRefresh: z.boolean().default(false),
  scope: organicAnalyticsScopeSchema.default('all'),
  selectedPostId: z.string().min(1).optional(),
  postsLimit: z.number().int().min(1).max(25).optional(),
  commentsLimit: z.number().int().min(1).max(50).optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session?.access_token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { scope, postsLimit } = parsed.data;
    const { data, error } = await supabase.functions.invoke('organic-reporting/analytics', {
      body: {
        ...parsed.data,
        platform: 'tiktok',
        // Gallery and report exports need a full page. KPI requests share the warmed defaults.
        postsLimit: postsLimit ?? (scope === 'posts' || scope === 'all' ? 25 : undefined),
      },
    });

    if (error) {
      return organicEdgeErrorResponse(error, 'Failed to fetch TikTok organic analytics');
    }

    // The shared schema also accepts legacy reports. This endpoint uses the account-scoped
    // reporting function, which echoes both IDs. Never serve an unverifiable cached report.
    const report = organicMetricsResponseSchema.safeParse(data);
    if (
      !report.success ||
      report.data.platform !== 'tiktok' ||
      report.data.brandId !== parsed.data.brandId ||
      report.data.integrationAccountId !== parsed.data.integrationAccountId
    ) {
      return NextResponse.json({ error: 'Invalid TikTok analytics response' }, { status: 502 });
    }
    return NextResponse.json(report.data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load TikTok organic analytics';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
