import {
  type OrganicDeliveryCheckError,
  type OrganicDeliveryCheckRequest,
  type OrganicDeliveryCheckResponse,
  organicDeliveryCheckErrorSchema,
  organicDeliveryCheckResponseSchema,
} from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';

/**
 * «Ya salió» / «Publicar de nuevo» for a send that ended unconfirmed. The Backend reads the
 * platform before it writes anything (`POST /api/organic/calendar/drafts/:id/delivery-check`).
 */
export const deliveryCheckPath = (draftId: string): string =>
  `/api/organic/calendar/drafts/${encodeURIComponent(draftId)}/delivery-check`;

export function postDeliveryCheck(
  draftId: string,
  body: OrganicDeliveryCheckRequest,
): Promise<OrganicDeliveryCheckResponse> {
  return http.request({
    path: deliveryCheckPath(draftId),
    method: 'POST',
    body,
    schema: organicDeliveryCheckResponseSchema,
  });
}

/** The Backend's coded refusal, or null for anything else (network, 500). */
export function deliveryCheckRefusal(error: unknown): OrganicDeliveryCheckError['error'] | null {
  if (!(error instanceof ApiError)) return null;
  return organicDeliveryCheckErrorSchema.safeParse(error.payload).data?.error ?? null;
}

export type DeliveryCheckErrorKey =
  | 'deliveryCheckNotOnPlatform'
  | 'deliveryCheckStillProcessing'
  | 'deliveryCheckStale'
  | 'deliveryCheckFailed';

/** The `organic` catalog key for what went wrong, said as what to do next. */
export function deliveryCheckErrorKey(error: unknown): DeliveryCheckErrorKey {
  switch (deliveryCheckRefusal(error)) {
    case 'not_on_platform':
      return 'deliveryCheckNotOnPlatform';
    case 'still_processing':
      return 'deliveryCheckStillProcessing';
    case 'stale_state':
    case 'not_unconfirmed':
    case 'invalid_state':
      return 'deliveryCheckStale';
    default:
      return 'deliveryCheckFailed';
  }
}
