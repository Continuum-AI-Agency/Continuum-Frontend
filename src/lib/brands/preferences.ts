import 'server-only';

import { claimsIdentityOf } from '@/lib/auth/claims';
import { describeSupabaseError } from '@/lib/billing/brandAccess.server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Makes a brand the caller's active one: one write, which a trigger also pins to this session.
 * RLS refuses a brand the caller is not on, so membership is not read first.
 */
export async function setActiveBrandPreference(brandId: string): Promise<void> {
  if (!brandId) {
    throw new Error('Brand id is required');
  }

  const supabase = await createSupabaseServerClient();
  const user = await claimsIdentityOf(supabase);
  if (!user) {
    throw new Error('Not authenticated');
  }

  const { error } = await supabase
    .schema('brand_profiles')
    .from('user_brand_preferences')
    .upsert(
      { user_id: user.id, active_brand_id: brandId, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );

  if (error) {
    throw new Error(`Could not switch the active brand: ${describeSupabaseError(error)}`, {
      cause: error,
    });
  }
}
