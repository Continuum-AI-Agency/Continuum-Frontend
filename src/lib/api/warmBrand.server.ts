import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// Fire-and-forget warm: invokes the warm-brand-now Edge Function, which populates
// the same dashboard caches (organic analytics -> insights, paid metrics + insights,
// trend signals) that the value-report email reads. Calling this at onboarding
// completion means the report is full without waiting for the user to open the
// dashboard. warm-brand-now is lease-guarded and idempotent, so this is purely a
// lead-time optimization over the email worker's own defensive warm.
//
// Runs inside after(), once the request is over, so it must not touch the request:
// the cookie-bound server client calls connection(), which Next.js refuses there.
// The service-role client is request-free and warm-brand-now accepts its bearer;
// callers pass a brandId the user was already authorized for. Not a server action —
// a client-callable service-role warm of any brandId would be an open door.
export async function warmBrandNowServer(brandId: string): Promise<void> {
  const { error } = await createSupabaseAdminClient().functions.invoke('warm-brand-now', {
    body: { brandId },
  });

  if (error) {
    throw new Error(`warm-brand-now invoke failed: ${error.message}`);
  }
}
