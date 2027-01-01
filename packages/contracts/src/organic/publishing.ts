/**
 * Canonical vocabulary for publishing an organic calendar draft to a social platform.
 *
 * Both sides import from here: the Backend publisher emits `PublishEvent` over SSE,
 * the Frontend `usePublishDraft` hook interprets it. Post format stays platform-neutral
 * (`POST | REEL | CAROUSEL | STORY`) because every existing consumer already speaks it —
 * `content_json.content.format`, `slot_data`, the `post_type` CHECK constraint, and the
 * planner's `inferPostType`. Per-platform native shapes are derived from
 * `PLATFORM_CAPABILITIES` at the boundary rather than fanned out into the type system.
 */
import { z } from 'zod';

/**
 * The organic platform vocabulary — defined ONCE, here.
 *
 * Every organic surface narrows a platform string against this enum: the calendar and
 * planner (`App/organic/schemas.ts`), the MCP tool surface (`App/mcp/shared/platformEnums.ts`),
 * and the legacy weekly-grid path. Those are derivations, not second opinions; the vocabulary
 * had drifted into four disagreeing member lists before this became the single source.
 *
 * It answers "can this platform appear on a calendar", which is a strictly WIDER question
 * than "can we publish to it" — see `publishPlatformSchema`.
 */
export const organicPlatformSchema = z.enum([
  'instagram',
  'facebook',
  'linkedin',
  'tiktok',
  'youtube',
  'threads',
  'x',
]);
export type OrganicPlatform = z.infer<typeof organicPlatformSchema>;

/**
 * The GENERATABLE subset: the platforms the calendar and planner can actually write for.
 *
 * Narrower than the canonical vocabulary because content generation is per-platform prompt
 * work, not a loop — `App/organic/creation/agents/platformRegistry.ts` carries a strategist /
 * creative / copywriter / hashtag / visual / audio prompt set for exactly these five, and a
 * placement on a platform with no prompt set has nothing to generate from.
 *
 * Threads sits outside it: a brand can CONNECT it (which is why it stays in the canonical
 * vocabulary and the MCP read surface keeps serving it) but nothing can compose a post for it.
 * Widen this only together with a prompt set in `platformRegistry.ts`.
 */
export const organicGeneratablePlatformSchema = organicPlatformSchema.extract([
  'instagram',
  'facebook',
  'linkedin',
  'tiktok',
  'youtube',
  'x',
]);
export type OrganicGeneratablePlatform = z.infer<typeof organicGeneratablePlatformSchema>;

/**
 * The PUBLISHABLE subset: the platforms with a working publisher behind them.
 *
 * The narrowest of the three, and derived with `.extract` so a member leaving the canonical
 * vocabulary breaks this line at compile time instead of drifting into a rival definition.
 *
 * The nesting is `publishable ⊆ generatable ⊆ canonical`, and each step is a different
 * capability with a different owner:
 *
 *   canonical    — the platform has a name the system understands and can hold an integration
 *   generatable  — …and `platformRegistry.ts` can compose a post for it
 *   publishable  — …and `publisherRegistry.ts` can send that post
 *
 * Threads generates nothing and publishes nothing; it stays canonical because live
 * integrations exist for it. Flattening these would break in one direction or the other —
 * widening this enum makes an unpublishable platform look publishable, narrowing the canonical
 * one erases platforms that already hold live integrations.
 *
 * Widen this ONLY by shipping a publisher and registering it in `publisherRegistry.ts`.
 */
export const publishPlatformSchema = organicPlatformSchema.extract([
  'instagram',
  'facebook',
  'linkedin',
  'tiktok',
  'youtube',
  'x',
]);
export type PublishPlatform = z.infer<typeof publishPlatformSchema>;

/**
 * STORY is an Instagram Story: one image or video, no caption, gone after 24h. Only Instagram
 * publishes it; every other platform refuses it at the boundary with `unsupported_format`.
 */
export const publishFormatSchema = z.enum(['POST', 'REEL', 'CAROUSEL', 'STORY']);
export type PublishFormat = z.infer<typeof publishFormatSchema>;

/** Match generator-written and user-written format strings at the boundary. */
/**
 * How a platform ingests media.
 *
 * `url`   — the platform fetches a publicly reachable URL we hand it (Instagram, Facebook,
 *           TikTok). TikTok additionally rejects URLs on domains the developer app has not
 *           verified, so ours are served through `mediaProxy.ts`.
 * `bytes` — the platform refuses URLs and requires us to upload the raw file (LinkedIn,
 *           YouTube, X).
 */
export type PublishMediaTransport = 'url' | 'bytes';

/**
 * The caption a platform will actually accept. `maxLength` counts the assembled
 * caption (body + hashtag block); `maxHashtags` counts the tag ARRAY, never a regex
 * over prose, so a legitimate `#word` in the body is never stripped.
 */
export interface CaptionCapability {
  readonly maxLength: number;
  readonly maxHashtags: number;
}

/**
 * Which optional per-publish options (`publishOptions` on the publish body) a platform's API
 * can actually honour. The publisher refuses an unsupported `firstComment` or `thumbnail`
 * rather than dropping text a person wrote; `aiGeneratedLabel` is a disclosure, sent wherever
 * the platform has a field for it.
 */
export interface PublishOptionCapability {
  /** An account-authored comment posted right after the post goes live. */
  readonly firstComment: boolean;
  /** A chosen video cover by image URL. Video (REEL) posts only. */
  readonly thumbnailUrl: boolean;
  /** A chosen video cover by frame offset in ms. Video (REEL) posts only. */
  readonly thumbnailOffset: boolean;
  /**
   * The formats whose publish call has a documented field for a native "AI-generated" label.
   * Empty where the platform has none: the publish plan then says so (`ai_label_unavailable`).
   */
  readonly aiGeneratedLabel: readonly PublishFormat[];
  /**
   * A native commercial-content disclosure for a brand promoting itself (TikTok's "Your brand",
   * shown as "Promotional content"). Every format.
   */
  readonly promotionalLabel: boolean;
  /** A trial reel, shown to non-followers first. Video (REEL) posts only. */
  readonly trialReel: boolean;
  /** Whether an Instagram reel also appears in the main profile grid and feed. */
  readonly shareToFeed: boolean;
}

export interface PlatformCapability {
  readonly formats: Readonly<Record<PublishFormat, boolean>>;
  /** `videoSlides`: a carousel slide may be a video. Only Instagram mixes the two. */
  readonly carousel: { readonly min: number; readonly max: number; readonly videoSlides: boolean };
  /** A POST with no media publishes as a text-only post (Facebook feed, LinkedIn commentary). */
  readonly textPost: boolean;
  readonly mediaTransport: PublishMediaTransport;
  readonly caption: CaptionCapability;
  readonly publishOptions: PublishOptionCapability;
}

export const PLATFORM_CAPABILITIES: Readonly<Record<PublishPlatform, PlatformCapability>> = {
  instagram: {
    formats: { POST: true, REEL: true, CAROUSEL: true, STORY: true },
    carousel: { min: 2, max: 10, videoSlides: true },
    textPost: false,
    mediaTransport: 'url',
    // Instagram Content Publishing API.
    caption: { maxLength: 2200, maxHashtags: 30 },
    // POST /{ig-media-id}/comments (needs instagram_manage_comments); reel container
    // `cover_url` / `thumb_offset`. `is_ai_generated` on the media container (every API version,
    // since 2026-06-22) shows "AI info"; Graph refuses it on a carousel's CHILD containers, so a
    // carousel sets it on the parent only.
    publishOptions: {
      firstComment: true,
      thumbnailUrl: true,
      thumbnailOffset: true,
      aiGeneratedLabel: ['POST', 'REEL', 'CAROUSEL', 'STORY'],
      promotionalLabel: false,
      trialReel: true,
      shareToFeed: true,
    },
  },
  facebook: {
    formats: { POST: true, REEL: true, CAROUSEL: true, STORY: false },
    carousel: { min: 2, max: 10, videoSlides: false },
    // POST /{page-id}/feed with a message and no attached media.
    textPost: true,
    mediaTransport: 'url',
    // Facebook's message field is effectively unbounded at the post level (63,206).
    caption: { maxLength: 63206, maxHashtags: 30 },
    // POST /{post-id}/comments with the Page token. Reel covers are a separate upload
    // (`/{video-id}/thumbnails`) that is not wired. `is_ai_generated` is a field of the reel's
    // finish call and of a Page post EDIT, so a photo or album is labelled right after it posts.
    publishOptions: {
      firstComment: true,
      thumbnailUrl: false,
      thumbnailOffset: false,
      aiGeneratedLabel: ['POST', 'REEL', 'CAROUSEL'],
      promotionalLabel: false,
      trialReel: false,
      shareToFeed: false,
    },
  },
  linkedin: {
    // REEL maps to a native video post; CAROUSEL maps to a native multiImage post.
    formats: { POST: true, REEL: true, CAROUSEL: true, STORY: false },
    carousel: { min: 2, max: 20, videoSlides: false },
    // POST /rest/posts with commentary and no content.
    textPost: true,
    mediaTransport: 'bytes',
    // LinkedIn ugcPost commentary.
    caption: { maxLength: 3000, maxHashtags: 30 },
    // The Posts API has no AI field. LinkedIn shows its "CR" mark from C2PA credentials inside the
    // uploaded file (docs/provenance/2026-12-17-measurement.md: our Gemini stills carry them).
    publishOptions: {
      firstComment: false,
      thumbnailUrl: false,
      thumbnailOffset: false,
      aiGeneratedLabel: [],
      promotionalLabel: false,
      trialReel: false,
      shareToFeed: false,
    },
  },
  youtube: {
    // YouTube has no photo or carousel surface at all: a video IS the post. POST and CAROUSEL
    // are refused at the boundary with `unsupported_format` rather than mapped onto something
    // that would upload a still image as a one-frame video.
    formats: { POST: false, REEL: true, CAROUSEL: false, STORY: false },
    // Unreachable while CAROUSEL is false; kept so the shape stays total over PublishFormat.
    carousel: { min: 0, max: 0, videoSlides: false },
    textPost: false,
    // YouTube will not fetch a URL — `videos.insert` is a resumable upload of the bytes,
    // the same posture as LinkedIn and unlike every URL-pull platform here.
    mediaTransport: 'bytes',
    // The video DESCRIPTION. The title is a separate, shorter field the publisher derives —
    // see `youtubePublisher.ts`. YouTube ignores tags past the first 15 in a description.
    caption: { maxLength: 5000, maxHashtags: 15 },
    // `status.containsSyntheticMedia` on `videos.insert`.
    publishOptions: {
      firstComment: false,
      thumbnailUrl: false,
      thumbnailOffset: false,
      aiGeneratedLabel: ['REEL'],
      promotionalLabel: false,
      trialReel: false,
      shareToFeed: false,
    },
  },
  tiktok: {
    // REEL is the native shape (a video). POST is a single-image photo post and CAROUSEL a
    // multi-image photo post, both via /post/publish/content/init with media_type=PHOTO.
    formats: { POST: true, REEL: true, CAROUSEL: true, STORY: false },
    // TikTok photo posts accept up to 35 images.
    carousel: { min: 2, max: 35, videoSlides: false },
    textPost: false,
    // URL-pull for EVERY format. The Business Organic API (business-api.tiktok.com/open_api/v1.3,
    // the client we actually ship) has no FILE_UPLOAD route and no chunking on either endpoint —
    // `video_url` and `photo_images` are both fetched by TikTok. See the header of
    // `App/organic/publishing/tiktok/client.ts`. TikTok rejects URLs on unverified domains with
    // `url_ownership_unverified`, so every format goes out through `mediaProxy.ts`.
    mediaTransport: 'url',
    // TikTok caps the video caption ("title") at 2,200 UTF-16 runes.
    caption: { maxLength: 2200, maxHashtags: 30 },
    // `/business/video/publish/`: `custom_thumbnail_url`, `post_info.thumbnail_offset` and
    // `post_info.is_ai_generated`. The photo endpoint has none of the three, and the
    // Accounts API has no comment-create route.
    publishOptions: {
      firstComment: false,
      thumbnailUrl: true,
      thumbnailOffset: true,
      aiGeneratedLabel: ['REEL'],
      promotionalLabel: true,
      trialReel: false,
      shareToFeed: false,
    },
  },
  x: {
    // POST = text with up to 4 images; CAROUSEL = 2–4 images on one post; REEL = one video.
    // Every X call is metered against the brand's prepaid X wallet (`x:post_create`, or
    // `x:post_create_url` at $0.20 when the text carries a link) — see `xPublisher.ts`.
    formats: { POST: true, REEL: true, CAROUSEL: true, STORY: false },
    carousel: { min: 2, max: 4, videoSlides: false },
    // A POST with no staged image is a text-only post (`xPublisher.ts`).
    textPost: true,
    // POST /2/media/upload (initialize / append / finalize): X never fetches a URL.
    mediaTransport: 'bytes',
    // ponytail: plain-length check; X counts a link as 23 and CJK/emoji as 2, so weight it
    // (twitter-text) if real captions get clipped.
    caption: { maxLength: 280, maxHashtags: 3 },
    // `made_with_ai` on POST /2/tweets: "the tweet contains AI-generated media".
    publishOptions: {
      firstComment: false,
      thumbnailUrl: false,
      thumbnailOffset: false,
      aiGeneratedLabel: ['POST', 'REEL', 'CAROUSEL'],
      promotionalLabel: false,
      trialReel: false,
      shareToFeed: false,
    },
  },
};

/**
 * The transport a specific platform+format pair uses. Every platform is currently uniform
 * across formats, so `format` is accepted and ignored — it stays in the signature because a
 * per-format split is a real possibility (TikTok had one until its client moved to the
 * Business Organic API) and callers should not have to change shape to get it back.
 */
export function mediaTransportFor(
  platform: PublishPlatform,
  _format: PublishFormat,
): PublishMediaTransport {
  return PLATFORM_CAPABILITIES[platform].mediaTransport;
}

export function supportsFormat(platform: PublishPlatform, format: PublishFormat): boolean {
  return PLATFORM_CAPABILITIES[platform].formats[format];
}

/** Whether publishing `format` on `platform` can carry a native "AI-generated" label. */
export function supportsAiLabel(platform: PublishPlatform, format: PublishFormat): boolean {
  return PLATFORM_CAPABILITIES[platform].publishOptions.aiGeneratedLabel.includes(format);
}

export function carouselLimits(platform: PublishPlatform): {
  min: number;
  max: number;
  videoSlides: boolean;
} {
  return PLATFORM_CAPABILITIES[platform].carousel;
}

export function captionLimits(platform: PublishPlatform): {
  maxLength: number;
  maxHashtags: number;
} {
  return PLATFORM_CAPABILITIES[platform].caption;
}

/**
 * The widest caption any supported platform accepts. Wire schemas parse before the
 * platform is resolved, so they bound on this and leave the exact per-platform limit to
 * the write paths and the publish gate, which know the destination and refuse.
 */
export const CAPTION_MAX_ANY_PLATFORM: number = Math.max(
  ...Object.values(PLATFORM_CAPABILITIES).map((capability) => capability.caption.maxLength),
);

/**
 * Narrow a free-form platform string to a known publish platform. Planner drafts and
 * preview components carry `string`, so this is the one place that decides what counts.
 */
export function toPublishPlatform(value: string | null | undefined): PublishPlatform | null {
  const parsed = publishPlatformSchema.safeParse((value ?? '').trim().toLowerCase());
  return parsed.success ? parsed.data : null;
}

/**
 * What became of a requested first comment. The post is already live when the comment is
 * attempted, so a failure here never fails the publish — it is reported (and recorded as a
 * `first_comment_failed` publish attempt) instead.
 */
export const firstCommentOutcomeSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('posted'), commentId: z.string() }),
  z.object({ status: z.literal('failed'), error: z.string() }),
]);
export type FirstCommentOutcome = z.infer<typeof firstCommentOutcomeSchema>;

/**
 * What became of the AI label on a post that needed one. `sent` went out with the publish call;
 * `added` was set by an edit right after it (Facebook photos and albums). `failed` means the post
 * is live WITHOUT its label, so a person must turn it on in the platform's own app.
 */
export const aiLabelOutcomeSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('sent') }),
  z.object({ status: z.literal('added') }),
  z.object({ status: z.literal('failed'), error: z.string() }),
]);
export type AiLabelOutcome = z.infer<typeof aiLabelOutcomeSchema>;

export const publishResultSchema = z.object({
  postId: z.string(),
  format: publishFormatSchema,
  platform: publishPlatformSchema,
  accountId: z.string(),
  firstComment: firstCommentOutcomeSchema.optional(),
  /** Absent when the post needed no AI label, or its platform has no field for one. */
  aiLabel: aiLabelOutcomeSchema.optional(),
});
export type PublishResult = z.infer<typeof publishResultSchema>;

export const publishErrorCodeSchema = z.enum([
  'already_published',
  'not_found',
  'token_expired',
  'rate_limited',
  'media_processing_error',
  'media_staging_failed',
  // Raised when a `bytes`-transport platform (LinkedIn) fails to upload the asset.
  'media_upload_failed',
  'api_error',
  'validation_error',
  // Compliance gate reasons (see assertPublishable):
  'quality_failed',
  // No account is bound to the draft and none could be resolved for its platform. Drafts are
  // written before an account is chosen, so this is the ordinary "nothing connected yet" state
  // — the publish is the stage that needs one.
  'account_missing',
  // The caller expected another account than the draft's stamp: what the UI showed is stale.
  'account_mismatch',
  'media_missing',
  // A file outside the platform's documented limits (format, size, duration, frame rate), found
  // before anything was sent: the person changes the file (publisher `mediaPreflight.ts`).
  'media_out_of_spec',
  // The draft resolved to no caption at all. A platform accepts a container with no caption
  // param and posts it blank, so this fails closed rather than publishing an empty post.
  'caption_missing',
  // The caption the plan would send is shorter than the one it was built from (body + hashtags
  // over the platform's limit). Refused, never cut.
  'caption_too_long',
  'hyperframe_mp4_not_ready',
  // The draft's format is not offered by its platform.
  'unsupported_format',
  // The caption states figures the claim guard recorded as `data_needed` — the system flagged
  // them as unsourced and the caption publishes them as fact. Fails closed rather than ship them.
  'unverified_claims',
  // A carousel block exists but not one slide carries headline/body/overlayText. The generator
  // used to pad these from the internal brief; it now emits nothing and this blocks instead.
  'slide_copy_missing',
  // Human-in-the-loop gate reasons (see publishGate.ts). These are not faults — they mean the
  // publish is waiting on a person, so the surface must prompt rather than report an error.
  //
  // `confirmation_required` — no confirmation accompanied the publish.
  // `confirmation_stale`    — a confirmation was given, but the caption/account/platform/format
  //                            changed since, so it no longer describes what would go out.
  // `not_approved`          — the draft reached the publisher having never been approved.
  'confirmation_required',
  'confirmation_stale',
  'not_approved',
  // The brand's prepaid X API wallet is empty and X auto-billing is off (or at its cap).
  // Terminal for the scheduled publish: the owner buys X credits, then reschedules.
  'credits_exhausted',
  // A newer agent plan in the same chat replaced this unapproved draft (superseded_at); terminal.
  'superseded',
  // A person moved this draft to Trash (deleted_at); it publishes again only once restored.
  'trashed',
  // A post whose only media is a video: a post sends an image, so the person chooses between
  // publishing it as a Reel and changing the file. Never converted on its own (`formatChoice`).
  'format_choice_needed',
  // An Instagram feed image outside 4:5 … 1.91:1. Instagram refuses it (36003), so it never goes.
  'media_aspect_out_of_range',
  // The brand is locked for non-payment (billing.payment_lock): nothing publishes until it pays.
  // The post is kept (a scheduled one stays scheduled); not a fault of the post.
  'payment_required',
  'unknown',
]);
export type PublishErrorCode = z.infer<typeof publishErrorCodeSchema>;

/**
 * Why a scheduled publish stopped, said to the brand: `content_json.publishFailure` on the failed
 * draft, beside the provider's own `publishError` (kept for support, never shown). `reason` is one
 * sentence in the brand's content language (`locale`) that names what to do; `action` is the
 * shortcut a surface can offer for it. The kinds follow the planner's own failure kinds, so a
 * surface that already reads `publishError` maps one onto the other.
 */
export const publishFailureKindSchema = z.enum([
  // The login is dead (expired, revoked, refused): reconnect the platform.
  'connection_expired',
  // Meta refuses this account publishing (Instagram Login, or publishing not allowed): reconnect with Facebook.
  'meta_permission',
  // No account is chosen, or the chosen one is not the brand's.
  'account_missing',
  // The platform's own posting limit: reschedule later.
  'rate_limited',
  // The platform refused the file (format, size, aspect ratio).
  'media',
  // The draft cannot go out as it is (no media for its format, a reposted video).
  'not_ready',
  // The send failed without saying whether the post landed: check the account first.
  'unconfirmed',
  // The post's only media is a video: the person picks Reel or another file (`choices`).
  'format_choice',
  // The platform failed on its own side: a temporary fault that outlasted the retries, or a
  // refusal it does not explain. Nothing on the post needs fixing: reschedule it.
  'platform_error',
]);
export type PublishFailureKind = z.infer<typeof publishFailureKindSchema>;

export const publishFailureActionSchema = z.enum([
  'reconnect',
  'reconnect_facebook',
  'integrations',
  'reschedule',
  'edit',
  'check_account',
  // Offer the notice's `choices` (publish as a Reel, or change the file).
  'choose_format',
  // Change the image (or video) the post sends.
  'replace_media',
]);
export type PublishFailureAction = z.infer<typeof publishFailureActionSchema>;

/**
 * What a person can do with a post whose only media is a video. Nothing is chosen for them: the
 * draft waits in `format_choice_needed` until one of these is applied
 * (`POST /api/organic/calendar/drafts/:id/format-choice`).
 *   `publish_as_reel` — the same video, published as the platform's Reel (video post).
 *   `replace_media`   — another file (an image, or several for a carousel) for the post.
 */
export const publishFormatChoiceOptionSchema = z.enum(['publish_as_reel', 'replace_media']);
export type PublishFormatChoiceOption = z.infer<typeof publishFormatChoiceOptionSchema>;

export const publishFailureNoticeSchema = z.object({
  kind: publishFailureKindSchema,
  action: publishFailureActionSchema,
  platform: publishPlatformSchema,
  locale: z.enum(['es', 'en']),
  reason: z.string().min(1),
  /** For `choose_format`: the options to offer, in order. */
  choices: z.array(publishFormatChoiceOptionSchema).optional(),
});
export type PublishFailureNotice = z.infer<typeof publishFailureNoticeSchema>;

/**
 * Progress stages. `container_created` / `polling` / `carousel_retry` are Meta's
 * asynchronous-container model; `upload_init` / `upload_chunk` / `finalize` are
 * LinkedIn's byte-upload model. A platform emits only the stages it actually has.
 */
export const publishStageSchema = z.enum([
  'container_created',
  'polling',
  'carousel_retry',
  'upload_init',
  'upload_chunk',
  'finalize',
]);
export type PublishStage = z.infer<typeof publishStageSchema>;

export const publishEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('started'),
    platform: publishPlatformSchema,
    format: publishFormatSchema,
  }),
  z.object({
    type: z.literal('processing'),
    platform: publishPlatformSchema,
    stage: publishStageSchema,
    containerId: z.string().optional(),
    attempt: z.number().optional(),
    itemIndex: z.number().optional(),
    statusCode: z.string().optional(),
  }),
  z.object({
    type: z.literal('published'),
    platform: publishPlatformSchema,
    postId: z.string(),
    format: publishFormatSchema,
    accountId: z.string(),
    firstComment: firstCommentOutcomeSchema.optional(),
    aiLabel: aiLabelOutcomeSchema.optional(),
  }),
  z.object({
    type: z.literal('failed'),
    error: z.string(),
    code: publishErrorCodeSchema,
  }),
]);
export type PublishEvent = z.infer<typeof publishEventSchema>;

export type PublishEventCallback = (event: PublishEvent) => void;
