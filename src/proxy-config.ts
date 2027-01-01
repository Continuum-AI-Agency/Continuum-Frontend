import { externalPathname } from './i18n/paths';
import { normalizeInviteBrandId, normalizeInviteToken } from './lib/invites/params';
import { buildInviteCallbackPath } from './lib/invites/urls';

export function authRedirectTarget(url: { pathname: string; search: string }): string {
  return `${externalPathname(url.pathname)}${url.search}`;
}

// A signed-in user on /login is normally sent to the dashboard. An invite link
// that bounced through `buildInviteLoginRedirect` carries the invite on the
// query string, and redirecting to a bare /dashboard drops it — the invite is
// silently lost and even the outcome toast has nothing left to render. Send
// them to redemption instead.
export function authedAuthPageDestination(searchParams: URLSearchParams): string {
  const token = normalizeInviteToken(searchParams.get('token'));
  const brandId = normalizeInviteBrandId(searchParams.get('brand'));
  if (token && brandId) {
    return buildInviteCallbackPath(token, brandId, {
      otp: searchParams.get('otp'),
      type: searchParams.get('type'),
    });
  }
  return '/dashboard';
}

// Every folder under app/[locale]/(post-auth), plus the signed-in pages outside it. A page missing
// here still asks for a sign-in, but forgets where the person was going. proxy-config.test.ts reads
// the folders, so a new one cannot be left out.
const PROTECTED_SEGMENTS: ReadonlySet<string> = new Set([
  'admin',
  'ai-studio',
  'automations',
  'brand-profiles',
  'chat',
  'competitor-spy',
  'dashboard',
  'forge',
  'goals',
  'integrations',
  'jaina',
  'library',
  'onboarding',
  'open',
  'organic',
  'paid-media',
  'primitives',
  'scale',
  'settings',
  'studio',
  'watches',
]);

export function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_SEGMENTS.has(pathname.split('/')[1] ?? '');
}

export const config = {
  // Anonymous share pages receive locale routing; proxy.ts skips their auth handling.
  matcher: [
    '/((?!_next/static|_next/image|_vercel(?:/.*)?|favicon.ico|robots.txt|sitemap.xml|manifest.json|icon.png|apple-icon.png|socket\\.io(?:/.*)?|\\.well-known/appspecific(?:/.*)?|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|json|js|css|map)$).*)',
  ],
};
