import 'server-only';

import {
  GOOGLE_CONVERSIONS_ACCESS_ROUTE,
  type GoogleConversionsAccess,
  googleConversionsAccessSchema,
} from '@continuum/contracts';
import { httpServer } from '@/lib/api/http.server';

/**
 * Whether the brand's Google connection can send conversions, as the Backend judges it from the
 * scopes Google recorded at consent. A failed read shows no banner: the send path refuses on its
 * own and the conversions ledger names the reason, so silence here never hides a lost event.
 */
export async function fetchGoogleConversionsAccess(
  brandId: string,
): Promise<GoogleConversionsAccess | null> {
  try {
    return await httpServer.request({
      path: `${GOOGLE_CONVERSIONS_ACCESS_ROUTE}?brandId=${encodeURIComponent(brandId)}`,
      schema: googleConversionsAccessSchema,
      cache: 'no-store',
    });
  } catch (error) {
    console.error('[fetchGoogleConversionsAccess] failed', error);
    return null;
  }
}
