import 'server-only';

import { getFunctionsInvokeErrorMessage } from '@/lib/supabase/functions-errors';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type BrandInviteAction =
  | { action: 'create'; brandId: string; email: string; role: string; forceResend: boolean }
  | { action: 'accept'; brandId: string; token: string }
  | { action: 'remove_member'; brandId: string; userId?: string; email?: string }
  | { action: 'change_role'; brandId: string; userId: string; role: string }
  | { action: 'set_report_recipient'; brandId: string; userId: string; receives: boolean }
  | { action: 'revoke_invite'; brandId: string; inviteId: string };

/**
 * Every team and invite change goes through the `brand_invite` edge function: members and invites
 * are read-only to a signed-in user, so a write from here would match no row and look like success.
 */
export async function callBrandInvite<T = { ok: true }>(input: BrandInviteAction): Promise<T> {
  const supabase = await createSupabaseServerClient();
  // Passed explicitly: on a per-request client nothing has set the functions client's token, and
  // the call would go out anonymous.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Not authenticated');
  }

  const { data, error } = await supabase.functions.invoke<T>('brand_invite', {
    body: input,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) {
    const message = await getFunctionsInvokeErrorMessage(error);
    throw new Error(message ?? error.message ?? 'The team could not be changed', { cause: error });
  }
  return data as T;
}
