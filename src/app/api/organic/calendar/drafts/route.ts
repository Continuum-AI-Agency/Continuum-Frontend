import type { NextRequest } from 'next/server';

import { getApiBaseUrl } from '@/lib/api/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { proxyCalendarDrafts } from './proxy';

/** GET /api/organic/calendar/drafts?brandId=… — the Planner's drafts list, same-origin. */
export async function GET(request: NextRequest) {
  return proxyCalendarDrafts(request.nextUrl.searchParams, {
    apiBaseUrl: getApiBaseUrl(),
    fetchUpstream: (url, init) => fetch(url, init),
    getAccessToken: async () => {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.getSession();
      if (error) return null;
      return data.session?.access_token ?? null;
    },
  });
}
