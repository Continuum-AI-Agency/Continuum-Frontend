/**
 * The format choice a post waits on when its only media is a video (`PublishPlan.formatChoice`):
 * publish it as the platform's Reel, or change the file. A person picks; nothing converts on its
 * own, because the format is part of what was approved.
 *
 * `POST /api/organic/calendar/drafts/:id/format-choice` applies the pick through the same field
 * edit the planner uses (`format`, or `media`), so every key the publish reads moves together.
 * A draft that already stopped (`failed`) goes back to `draft` first and is approved again
 * before it publishes; a draft still `draft`, `approved` or `scheduled` keeps its status and
 * date, since the person's pick is the decision the post was waiting on.
 */
import { z } from 'zod';
import { plannerDraftMediaPatchSchema } from './planner-draft-edit';
import { publishFormatChoiceSchema } from './publish-plan';
import { publishFormatSchema } from './publishing';

const expectedUpdatedAt = z.string().nullable().optional();

export const organicFormatChoiceRequestSchema = z.discriminatedUnion('choice', [
  z
    .object({
      choice: z.literal('publish_as_reel'),
      /** The `updated_at` the caller last saw; a draft that moved on answers 409 `stale_state`. */
      expected_updated_at: expectedUpdatedAt,
    })
    .strict(),
  z
    .object({
      choice: z.literal('replace_media'),
      /** The new file(s), as the planner's media edit sends them. The format follows the media. */
      media: plannerDraftMediaPatchSchema,
      expected_updated_at: expectedUpdatedAt,
    })
    .strict(),
]);
export type OrganicFormatChoiceRequest = z.infer<typeof organicFormatChoiceRequestSchema>;

export const organicFormatChoiceResponseSchema = z.object({
  draft_id: z.string(),
  /** The draft's status after the pick. */
  status: z.string(),
  updated_at: z.string().nullable(),
  format: publishFormatSchema,
  /** Null once the pick cleared the choice. */
  formatChoice: publishFormatChoiceSchema.nullable(),
  publishable: z.boolean(),
  blockers: z.array(
    z.object({ reason: z.string(), message: z.string(), fix: z.string() }).passthrough(),
  ),
  /**
   * The draft is `draft` or `placeholder` and needs approval before it publishes. A draft that
   * had stopped (`failed`) goes back to `draft`, so it always reads true.
   */
  needs_approval: z.boolean(),
  /** The row as it now stands, so the planner reconciles its local draft without a refetch. */
  content_json: z.unknown().optional(),
  slot_data: z.unknown().optional(),
});
export type OrganicFormatChoiceResponse = z.infer<typeof organicFormatChoiceResponseSchema>;

/** Why the pick was refused. */
export const organicFormatChoiceErrorSchema = z.object({
  error: z.enum([
    'validation_error',
    // The draft does not wait on a format choice (any more): nothing was written.
    'no_format_choice',
    // The option is not one this draft offers (`formatChoice.options`).
    'choice_not_offered',
    // The draft moved on since the caller read it: read it again.
    'stale_state',
    // Published, in Trash, or replaced by a newer plan.
    'invalid_state',
    // The field edit that applies the pick refused it: no such draft, a target it cannot
    // place, or a write that did not land.
    'not_found',
    'invalid_target',
    'write_failed',
  ]),
  message: z.string().optional(),
});
export type OrganicFormatChoiceError = z.infer<typeof organicFormatChoiceErrorSchema>;
