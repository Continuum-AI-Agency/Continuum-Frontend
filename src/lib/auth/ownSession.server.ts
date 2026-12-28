import 'server-only';

import { cookies } from 'next/headers';
import { restoreAccountLocale } from '@/i18n/server';
import { IMPERSONATION_COOKIE } from './impersonation';

/**
 * What every ordinary sign-in does once its session exists. The marker goes because an impersonated
 * session that ended without Sign out leaves it behind, and it would label this person's own
 * session as someone else's.
 */
export async function startOwnSession(
  user: { user_metadata?: Record<string, unknown> } | null | undefined,
): Promise<void> {
  if (user) await restoreAccountLocale(user.user_metadata);
  (await cookies()).delete(IMPERSONATION_COOKIE);
}
