import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { IMPERSONATION_COOKIE, IMPERSONATION_COOKIE_OPTIONS } from '@/lib/auth/impersonation';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Opens an impersonation link: redeems its one-time token on the server, marks the session as
 * impersonated and goes to the dashboard. The marker names the customer, so it stops applying by
 * itself when somebody else signs in to this browser.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = request.nextUrl.origin;
  const tokenHash = request.nextUrl.searchParams.get('token_hash');

  if (tokenHash) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
    if (!error && data.user) {
      (await cookies()).set(IMPERSONATION_COOKIE, data.user.id, IMPERSONATION_COOKIE_OPTIONS);
      return NextResponse.redirect(new URL('/dashboard', origin));
    }
    console.error('[impersonate] could not redeem the link:', error?.message ?? 'no user');
  }

  return NextResponse.redirect(new URL('/login?error=link_used', origin));
}
