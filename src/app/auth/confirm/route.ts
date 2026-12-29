import { type NextRequest, NextResponse } from 'next/server';
import { restoreAccountLocale } from '@/i18n/server';
import { claimsIdentityOf } from '@/lib/auth/claims';
import { startOwnSession } from '@/lib/auth/ownSession.server';
import { resolveAuthRedirectPath } from '@/lib/auth/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = request.nextUrl.origin;
  const tokenHash = request.nextUrl.searchParams.get('token_hash');
  const redirectTo = request.nextUrl.searchParams.get('redirect_to');
  let next = '/dashboard';

  if (redirectTo) {
    try {
      const callback = new URL(redirectTo);
      if (callback.origin === origin && callback.pathname === '/auth/callback') {
        next = resolveAuthRedirectPath({
          requestedRedirect: callback.searchParams.get('next') ?? undefined,
          siteUrl: origin,
        });
      }
    } catch {
      // An invalid or unrelated redirect falls back to the dashboard.
    }
  }

  if (!tokenHash) {
    return NextResponse.redirect(new URL('/login?error=auth_callback_failed', origin));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (!error) {
    await startOwnSession(data?.user);
    return NextResponse.redirect(new URL(next, origin));
  }

  // The link is single-use. A second open (in-app browser then the real one, a
  // double click) or an older email after a resend gets "One-time token not found".
  // If this browser already holds the session, the user is in: carry on.
  const user = await claimsIdentityOf(supabase);
  if (user) {
    await restoreAccountLocale(user.user_metadata);
    return NextResponse.redirect(new URL(next, origin));
  }

  console.error('[AUTH_CONFIRM] Failed to verify email link:', error.message);
  return NextResponse.redirect(new URL('/login?error=link_used', origin));
}
