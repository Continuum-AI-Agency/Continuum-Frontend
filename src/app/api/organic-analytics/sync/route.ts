// Sync status for one organic account: when its analytics were last fetched from the provider
// and the last sync failure still open for it, so the metrics header can say "Last synced …" and
// name a dead connection instead of showing empty numbers. The response schema lives in
// ./syncStatusSchema (it moves to packages/contracts/src/analytics/organicSync.ts).

import { NextResponse } from 'next/server';
import { organicEdgeErrorResponse } from '@/lib/organic-metrics/edgeErrorResponse';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  organicSyncStatusRequestSchema,
  organicSyncStatusResponseSchema,
} from './syncStatusSchema';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = organicSyncStatusRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session?.access_token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { data, error } = await supabase.functions.invoke('organic-reporting/sync-status', {
      body: parsed.data,
    });

    if (error) {
      return organicEdgeErrorResponse(error, 'Failed to fetch organic sync status');
    }

    const status = organicSyncStatusResponseSchema.safeParse(data);
    if (!status.success) {
      return NextResponse.json(
        { error: 'Organic sync status had an unexpected shape' },
        { status: 502 },
      );
    }
    return NextResponse.json(status.data);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load organic sync status';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
