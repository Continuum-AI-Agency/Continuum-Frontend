import 'server-only';

import { getClaimsIdentity } from '@/lib/auth/claims';
import { callBrandInvite } from '@/lib/invites/brandInvite.server';
import { buildInviteLoginRedirect } from '@/lib/invites/urls';
import { captureServerEvent } from '@/lib/posthog-server';

type FinalizeInviteResult =
  | { status: 'redirect'; path: string }
  | { status: 'accepted'; path: string };

/**
 * `team_member_invited` fires on create and nothing fired on accept, so the
 * funnel had a top and no bottom. That is why acceptances falling from ~8/month
 * to 1 went unnoticed for six weeks, and why 27 expired invites had to be found
 * by hand-written SQL.
 */
function trackInviteOutcome(
  userId: string,
  brandId: string,
  outcome: 'accepted' | 'failed',
  reason?: string,
): void {
  captureServerEvent({
    distinctId: userId,
    event: outcome === 'accepted' ? 'team_member_accepted' : 'team_member_accept_failed',
    properties: { brand_id: brandId, ...(reason ? { reason } : {}) },
  });
}

function inviteAcceptedPath(brandId: string): string {
  return `/dashboard?invite=accepted&welcome=brand:${brandId}`;
}

function inviteErrorPath(message: string): string {
  return `/dashboard?invite=error&message=${encodeURIComponent(message)}`;
}

export async function finalizeInviteAcceptance(
  token: string,
  brandId: string,
): Promise<FinalizeInviteResult> {
  const user = await getClaimsIdentity();
  if (!user) {
    return { status: 'redirect', path: buildInviteLoginRedirect(token, brandId) };
  }

  // Accepting also makes the brand this session's active one, and a member who opens the link
  // again is simply let in, so there is nothing to read or write after it.
  try {
    await callBrandInvite<{ brandId: string }>({ action: 'accept', token, brandId });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'invite_failed';
    trackInviteOutcome(user.id, brandId, 'failed', reason);
    return { status: 'redirect', path: inviteErrorPath(reason) };
  }
  trackInviteOutcome(user.id, brandId, 'accepted');
  return { status: 'accepted', path: inviteAcceptedPath(brandId) };
}
