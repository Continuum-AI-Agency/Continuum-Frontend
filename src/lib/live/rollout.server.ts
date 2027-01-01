import 'server-only';

// Reads the Live rollout switch (rollout.ts) once per request. The row is readable by every
// signed-in member; a read that fails, or a database without the table yet, offers no old Inicio
// (the menu stays as it is today).

import { cache } from 'react';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type RolloutTable = {
  from(table: 'live_rollout'): {
    select(columns: 'classic_home_until'): {
      limit(n: number): PromiseLike<{
        data: Array<{ classic_home_until: string | null }> | null;
        error: unknown;
      }>;
    };
  };
};

async function readClassicHomeUntilOnce(): Promise<string | null> {
  try {
    const supabase = (await createSupabaseServerClient()) as unknown as RolloutTable;
    const { data, error } = await supabase
      .from('live_rollout')
      .select('classic_home_until')
      .limit(1);
    if (error) return null;
    return data?.[0]?.classic_home_until ?? null;
  } catch {
    return null;
  }
}

/** Until when the old Inicio stays in the menu (an ISO date), or null when it is not offered. */
export const readClassicHomeUntil = cache(readClassicHomeUntilOnce);
