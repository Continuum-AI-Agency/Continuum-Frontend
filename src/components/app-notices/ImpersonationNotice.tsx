// A session opened through an impersonation link acts as the customer: every change lands in
// their account. The marker cookie (src/lib/auth/impersonation.ts) says so on the server, so the
// notice is decided there and stays for as long as that session does. It has no dismiss on
// purpose: forgetting whose account this is is the mistake it prevents.

import { IMPERSONATION_COOKIE, IMPERSONATION_COOKIE_VALUE } from '@/lib/auth/impersonation';

type CookieReader = { get(name: string): { value: string } | undefined };

export type ImpersonationNoticeCopy = {
  withEmail: (email: string) => string;
  withoutEmail: string;
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Whether this request is an impersonated session of the signed-in user. The marker has outlived
 * its session before (400-day cookie, kept across a later ordinary sign-in), which showed an admin
 * "viewing as" themselves; src/lib/auth/callback-handler.ts now clears it on an ordinary sign-in.
 * A marker that names a user id must name the signed-in user. The bare legacy value counts as
 * marked, and so does any other value without an id, as isImpersonationMarked treats it.
 */
export function isImpersonatingUser(cookieStore: CookieReader, userId: string | null): boolean {
  const value = cookieStore.get(IMPERSONATION_COOKIE)?.value;
  if (!value) return false;
  if (value === IMPERSONATION_COOKIE_VALUE) return true;
  const markedUserId = value.match(UUID)?.[0];
  if (!markedUserId) return true;
  return userId !== null && markedUserId.toLowerCase() === userId.toLowerCase();
}

export function ImpersonationNotice({
  cookieStore,
  userId,
  email,
  copy,
}: {
  cookieStore: CookieReader;
  userId: string | null;
  email: string | null;
  copy: ImpersonationNoticeCopy;
}) {
  if (!isImpersonatingUser(cookieStore, userId)) return null;

  return (
    <div
      role="status"
      data-slot="impersonation-notice"
      className="mx-3 mt-2 rounded-md border border-warning/50 bg-warning/10 px-2.5 py-1.5 text-xs font-medium text-foreground"
    >
      {email ? copy.withEmail(email) : copy.withoutEmail}
    </div>
  );
}
