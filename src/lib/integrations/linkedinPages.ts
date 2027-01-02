import {
  type LinkedInPagesRefresh,
  type LinkedInPagesRefreshError,
  LinkedInPagesRefreshErrorSchema,
  LinkedInPagesRefreshSchema,
} from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';

/**
 * LinkedIn Ads and LinkedIn Organic are two logins of one provider, and only the organic one
 * reaches Pages. The Backend marks it in the login's platform user id.
 */
export function isLinkedInOrganicLogin(connection: {
  provider: string;
  identity: string | null;
}): boolean {
  return connection.provider === 'linkedin' && Boolean(connection.identity?.endsWith(':organic'));
}

/** Asks LinkedIn again which Pages a saved login can post to, and saves the ones it finds. */
export async function refreshLinkedInPages(integrationId: string): Promise<LinkedInPagesRefresh> {
  return http.request({
    path: `/integrations/linkedin/connections/${encodeURIComponent(integrationId)}/pages/refresh`,
    method: 'POST',
    schema: LinkedInPagesRefreshSchema,
    cache: 'no-store',
  });
}

/** The Backend's own reason for not reading the Pages, or null when the failure is a general one. */
export function linkedInPagesFailure(error: unknown): LinkedInPagesRefreshError | null {
  const code = error instanceof ApiError ? error.payload?.error : undefined;
  const parsed = LinkedInPagesRefreshErrorSchema.safeParse(code);
  return parsed.success ? parsed.data : null;
}
