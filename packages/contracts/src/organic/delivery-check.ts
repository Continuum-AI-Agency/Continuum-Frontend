/**
 * How a person settles a send that ended unconfirmed (`publishFailure.kind === 'unconfirmed'`):
 * the platform call failed in a way that does not say whether the post landed, so the draft is
 * stamped `failed` and nothing retries it. The person opens the account, then answers:
 *
 *   `published`      «Ya salió»: the post is on the account.
 *   `not_published`  «Publicar de nuevo»: it is not, send it again.
 *
 * Either way the Backend reads the platform first when it can (TikTok's publish status, the
 * account's recent Instagram media or Facebook Page posts). What it finds wins over the answer:
 *   - found: the draft is stamped published with that post id, and nothing is sent again;
 *   - not found: «Ya salió» is refused (`not_on_platform`), «Publicar de nuevo» goes ahead;
 *   - the platform cannot be read (no reader for it, or the read failed): the person's answer
 *     decides, and the stamp records that a person said so (`deliveryConfirmation.by`).
 *
 * «Publicar de nuevo» never sends from here: it returns the draft to `approved` and the planner
 * runs its ordinary publish (intent, confirmation, publish), so every publish guard still applies.
 *
 * `POST /api/organic/calendar/drafts/:id/delivery-check`.
 */
import { z } from 'zod';

export const deliveryCheckAnswerSchema = z.enum(['published', 'not_published']);
export type DeliveryCheckAnswer = z.infer<typeof deliveryCheckAnswerSchema>;

/** What reading the platform said about the post. */
export const deliveryPlatformReadSchema = z.enum(['found', 'not_found', 'unavailable']);
export type DeliveryPlatformRead = z.infer<typeof deliveryPlatformReadSchema>;

export const organicDeliveryCheckRequestSchema = z
  .object({
    answer: deliveryCheckAnswerSchema,
    /** The `updated_at` the caller last saw; a draft that moved on answers 409 `stale_state`. */
    expected_updated_at: z.string().nullable().optional(),
  })
  .strict();
export type OrganicDeliveryCheckRequest = z.infer<typeof organicDeliveryCheckRequestSchema>;

/** Where the person answered: the planner (web) or an approved Ejecutar plan (Jaina's card). */
export const deliveryCheckSourceSchema = z.enum(['web', 'ejecutar']);
export type DeliveryCheckSource = z.infer<typeof deliveryCheckSourceSchema>;

/**
 * `content_json.deliveryConfirmation` on a draft settled this way: who said it is live (the
 * platform, by a read that found the post; or a person, when the platform could not be read),
 * when, and the post id when there is one. A published draft with no post id and no person's
 * word is still waiting on the platform's receipt.
 *
 * `userId` is the person who answered, `source` where they did, and `executionId` the Ejecutar
 * plan they approved when it came from one. Absent on rows settled before these were recorded.
 */
export const deliveryConfirmationSchema = z.object({
  by: z.enum(['platform', 'person']),
  at: z.string(),
  postId: z.string().nullable(),
  userId: z.string().nullable().optional(),
  source: deliveryCheckSourceSchema.optional(),
  executionId: z.string().nullable().optional(),
});
export type DeliveryConfirmation = z.infer<typeof deliveryConfirmationSchema>;

export const organicDeliveryCheckResponseSchema = z.object({
  draft_id: z.string(),
  status: z.string(),
  updated_at: z.string().nullable(),
  /**
   * `published`: stamped live (by the platform's read, or the person's word when it could not be
   * read). `already_live`: the person asked to send it again, but the platform shows it, so it was
   * stamped live and nothing is sent. `ready_to_publish`: the draft is `approved` again and the
   * planner publishes it through its ordinary flow.
   */
  outcome: z.enum(['published', 'already_live', 'ready_to_publish']),
  platform_read: deliveryPlatformReadSchema,
  platform_post_id: z.string().nullable(),
  /** The row as it now stands, so the planner reconciles its local draft without a refetch. */
  content_json: z.unknown().optional(),
});
export type OrganicDeliveryCheckResponse = z.infer<typeof organicDeliveryCheckResponseSchema>;

/** Why the answer was refused. Nothing was written in any of these. */
export const organicDeliveryCheckErrorSchema = z.object({
  error: z.enum([
    'validation_error',
    // The draft is not a send that ended unconfirmed.
    'not_unconfirmed',
    // «Ya salió», but the platform was read and the post is not there.
    'not_on_platform',
    // TikTok is still checking the earlier attempt, which may still publish: ask again later.
    'still_processing',
    // The draft moved on since the caller read it: read it again.
    'stale_state',
    // In Trash or replaced by a newer plan.
    'invalid_state',
    'not_found',
    'write_failed',
  ]),
  message: z.string().optional(),
  updated_at: z.string().nullable().optional(),
});
export type OrganicDeliveryCheckError = z.infer<typeof organicDeliveryCheckErrorSchema>;

/** The marker the publisher writes into `publishError` when a send may have landed. */
export const UNCONFIRMED_PUBLISH_MARKER = /may have published this post/i;

/** True for a `failed` draft whose last send ended unconfirmed. */
export function isUnconfirmedSend(draft: { status: string; content_json?: unknown }): boolean {
  if (draft.status !== 'failed') return false;
  const content = (draft.content_json ?? {}) as {
    publishError?: unknown;
    publishFailure?: { kind?: unknown } | null;
  };
  if (content.publishFailure?.kind === 'unconfirmed') return true;
  return (
    typeof content.publishError === 'string' &&
    UNCONFIRMED_PUBLISH_MARKER.test(content.publishError)
  );
}
