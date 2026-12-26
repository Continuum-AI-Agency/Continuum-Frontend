/**
 * The content trace: one post's path through the platform, in order. Where its media came from,
 * what changed on the draft and who approved it, what was sent to the platform, and what the
 * platform answered.
 *
 * `GET /api/organic/calendar/drafts/:id/trace` returns it; the planner and MCP
 * (`planner_query action=trace`) read the same response. Nothing here is a credential: requests
 * are recorded with tokens, signatures and media bytes already removed.
 */
import { z } from 'zod';
import { mediaSourceSchema } from '../media/asset';
import { aiLabelOutcomeSchema, publishFormatSchema, publishPlatformSchema } from './publishing';

/** Why an asset counts as generative or not. Lets a person check the label instead of trusting it. */
export const aiVerdictReasonSchema = z.enum([
  /** A model made these pixels, frames or sound. */
  'generated',
  /** An edit or a composition with a generative asset among its inputs. */
  'made_from_generated',
  /** An edit or a composition of the brand's own files only. */
  'made_from_own_files',
  /** Uploaded or imported: no generation step on record. */
  'own_file',
  /** The Library cannot say which step made it, in a folder only our tools write to. */
  'assumed_generated',
  /** Media the Library has no record of, sent from a URL. */
  'no_record',
]);
export type AiVerdictReason = z.infer<typeof aiVerdictReasonSchema>;

/** One Library asset in a post's ancestry. */
export const contentTraceAssetSchema = z.object({
  assetId: z.string(),
  title: z.string().nullable(),
  kind: z.string(),
  source: mediaSourceSchema.or(z.string()),
  /** The step that made it: `creative_studio`, `video_editor_export`… Null for an upload. */
  operation: z.string().nullable(),
  model: z.string().nullable(),
  generative: z.boolean(),
  reason: aiVerdictReasonSchema,
  createdAt: z.string().nullable(),
  /** The assets it was made from; each is in the same list when the brand still has it. */
  madeFrom: z.array(z.string()),
});
export type ContentTraceAsset = z.infer<typeof contentTraceAssetSchema>;

/** One published item, judged. */
export const aiVerdictItemSchema = z.object({
  position: z.number().int().min(0),
  kind: z.enum(['image', 'video']),
  assetId: z.string().nullable(),
  generative: z.boolean(),
  reason: aiVerdictReasonSchema,
  /** The generative asset that decided it: the item itself, or the ancestor it was made from. */
  because: z.string().nullable(),
});
export type AiVerdictItem = z.infer<typeof aiVerdictItemSchema>;

/** One provider request as it was sent, redacted, and how the platform answered. */
export const sentRequestSchema = z.object({
  method: z.string(),
  /** Host and path. The query string is dropped: it carries tokens and signatures. */
  endpoint: z.string(),
  /** The fields sent. Tokens are removed and media bytes are replaced by their size. */
  fields: z.unknown(),
  /** Null when no answer came back (a timeout, a dropped connection). */
  httpStatus: z.number().nullable(),
  /** The ids and error the platform answered with; never the whole body. */
  answer: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).nullable(),
  /** Identical status polls are recorded once, with how many were made. */
  times: z.number().int().min(1),
  at: z.string(),
});
export type SentRequest = z.infer<typeof sentRequestSchema>;

export const draftChangeFieldSchema = z.enum([
  'copy',
  'media',
  'publish_options',
  'format',
  'platform',
  'account',
  'schedule',
]);
export type DraftChangeField = z.infer<typeof draftChangeFieldSchema>;

const at = z.string();
const sender = {
  /** Groups everything one publish attempt did. */
  publishId: z.string(),
  platform: publishPlatformSchema,
};

export const contentTraceStepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('draft_created'), at, status: z.string() }),
  z.object({ kind: z.literal('draft_changed'), at, fields: z.array(draftChangeFieldSchema) }),
  z.object({
    kind: z.literal('status_changed'),
    at,
    from: z.string().nullable(),
    to: z.string(),
  }),
  z.object({
    kind: z.literal('person_acted'),
    at,
    action: z.enum(['approved', 'cancelled', 'trashed', 'restored']),
    actorId: z.string().nullable(),
    actorName: z.string().nullable(),
    source: z.string(),
  }),
  z.object({
    kind: z.literal('ai_judged'),
    at,
    ...sender,
    generative: z.boolean(),
    /** Null when the platform takes no label from us on this format. */
    label: z.boolean().nullable(),
    items: z.array(aiVerdictItemSchema),
  }),
  z.object({ kind: z.literal('sent'), at, ...sender, requests: z.array(sentRequestSchema) }),
  z.object({
    kind: z.literal('published'),
    at,
    platform: publishPlatformSchema,
    format: publishFormatSchema.or(z.string()),
    postId: z.string(),
    accountId: z.string().nullable(),
    caption: z.string().nullable(),
  }),
  z.object({ kind: z.literal('ai_label'), at, ...sender, outcome: aiLabelOutcomeSchema }),
  z.object({
    kind: z.literal('failed'),
    at,
    platform: publishPlatformSchema.or(z.string()),
    code: z.string().nullable(),
    message: z.string().nullable(),
  }),
]);
export type ContentTraceStep = z.infer<typeof contentTraceStepSchema>;

export const contentTraceResponseSchema = z.object({
  draftId: z.string(),
  platform: z.string().nullable(),
  /** The media the post publishes now (or published), with everything it was made from. */
  assets: z.array(contentTraceAssetSchema),
  /** Oldest first. */
  steps: z.array(contentTraceStepSchema),
  /**
   * When recording began for this draft. Steps before it come from older records, which kept
   * neither edits nor the requests sent. Null when nothing has been recorded yet.
   */
  recordedSince: z.string().nullable(),
});
export type ContentTraceResponse = z.infer<typeof contentTraceResponseSchema>;
