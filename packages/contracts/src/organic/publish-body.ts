/**
 * The publish request body the planner POSTs to /api/organic/calendar/drafts/:id/publish,
 * and the format→postType mapping behind it.
 *
 * This is an FE→BE HTTP envelope, so it lives here and both sides import it: the planner
 * builds the body, the Backend parses it with `publishDraftBodySchema`, and the publish bench
 * drives this exact builder instead of a hand-shaped stand-in that can't drift with it.
 *
 * `resolvePublishFormat` exists because the mapping used to be written twice — case-
 * sensitively in the planner (`format === "Carousel"`) and case-insensitively in the
 * scheduled publisher (`format.includes("carousel")`). Generators write `"carousel"`,
 * so a carousel draft rendered as a carousel in the UI and published as a single image.
 * One mapping, matched loosely, is the fix.
 */
import { z } from 'zod';
import { buildPlatformCaption, type HashtagTiers } from '../media/instagram-caption';
import { trialGraduationStrategySchema } from '../trial-reels/index';
import { type PublishPlanDraft, type PublishPlanMedia, resolvePublishPlan } from './publish-plan';
import {
  CAPTION_MAX_ANY_PLATFORM,
  PLATFORM_CAPABILITIES,
  type PublishFormat,
  type PublishPlatform,
  publishPlatformSchema,
} from './publishing';

/**
 * Optional per-platform options for one publish. A publish body targets exactly one
 * platform, so this block IS that platform's options; what each platform can honour is
 * `PLATFORM_CAPABILITIES[platform].publishOptions`, checked by `unsupportedPublishOptions`.
 *
 * `aiGenerated` can only ever ADD the AI label. The publisher sets it on its own, from the
 * media's provenance, whenever the media came out of a generation pipeline — a caller cannot
 * switch that off by sending `false`.
 */
export const commercialContentSchema = z
  .object({ brandOrganic: z.boolean(), brandedContent: z.boolean() })
  .strict();
export type CommercialContent = z.infer<typeof commercialContentSchema>;

/**
 * TikTok's required wording before the post button (Content Sharing Guidelines, sections 3 and 4):
 * the label a disclosure adds, then the policies posting agrees to. Every TikTok post carries the
 * Music Usage Confirmation, disclosed or not; Paid partnership adds the Branded Content Policy.
 */
export function tiktokCommercialDisclosureText(
  content: CommercialContent | null | undefined,
): string {
  const branded = content?.brandedContent === true;
  const label = branded ? 'Paid partnership' : content?.brandOrganic ? 'Promotional content' : null;
  const policy = branded
    ? "TikTok's Branded Content Policy and Music Usage Confirmation"
    : "TikTok's Music Usage Confirmation";
  const agreement = `By posting, you agree to ${policy}.`;
  return label ? `Your post will be labeled "${label}". ${agreement}` : agreement;
}

export const publishOptionsSchema = z
  .object({
    /** Posted as the account's own comment right after the post goes live. */
    firstComment: z.string().trim().min(1).max(2200).optional(),
    /** The video cover: an image URL, or a frame of the video by offset in ms. */
    thumbnail: z
      .union([
        z.object({ url: z.string().url() }).strict(),
        z.object({ offsetMs: z.number().int().min(0) }).strict(),
      ])
      .optional(),
    aiGenerated: z.boolean().optional(),
    /** Instagram reels: false keeps the reel off the main profile grid and feed. Defaults to true. */
    shareToFeed: z.boolean().optional(),
    /**
     * Publish as an Instagram TRIAL reel: shown to non-followers only, then graduated to
     * followers by the owner in the app (MANUAL) or by Instagram on performance (SS_PERFORMANCE).
     * Irreversible at publish time: Graph takes `trial_params` on the container and has no way to
     * turn an ordinary reel into a trial afterwards.
     */
    trial: z.object({ graduationStrategy: trialGraduationStrategySchema }).strict().optional(),
    /**
     * TikTok commercial content disclosure. `brandOrganic`: promotes the account's own brand
     * ("Promotional content" label). `brandedContent`: a paid partnership ("Paid partnership"
     * label). Unset falls back to the brand's default, which is off. Other platforms ignore it.
     */
    commercialContent: commercialContentSchema.optional(),
  })
  .strict();
export type PublishOptions = z.infer<typeof publishOptionsSchema>;

/**
 * The options a user SAVED on a draft, one block per destination platform, held on
 * `content_json.publishOptions`. Keyed because a draft can target several platforms
 * until approve fans it out, and a first comment written for Instagram is not one for
 * TikTok. Every publish path picks its own platform's block (see `savedPublishOptions`).
 */
export const publishOptionsByPlatformSchema = z.partialRecord(
  publishPlatformSchema,
  publishOptionsSchema,
);
export type PublishOptionsByPlatform = z.infer<typeof publishOptionsByPlatformSchema>;

/** The block saved for `platform`, or undefined when there is none or it is malformed. */
export function savedPublishOptions(
  saved: unknown,
  platform: PublishPlatform,
): PublishOptions | undefined {
  const parsed = publishOptionsByPlatformSchema.safeParse(saved);
  return parsed.success ? parsed.data[platform] : undefined;
}

/**
 * The options in `options` that `platform` cannot honour for `format` — empty when all of
 * them can be. `aiGenerated` is never listed: it is a disclosure, sent where the platform has
 * a field for it, and asking for it on a platform without one is not an error.
 */
export function unsupportedPublishOptions(
  platform: PublishPlatform,
  format: PublishFormat,
  options: PublishOptions | null | undefined,
): Array<'firstComment' | 'thumbnail' | 'trial' | 'shareToFeed'> {
  const can = PLATFORM_CAPABILITIES[platform].publishOptions;
  const unsupported: Array<'firstComment' | 'thumbnail' | 'trial' | 'shareToFeed'> = [];
  // Graph has no comment edge on a story.
  if (options?.firstComment && !(can.firstComment && format !== 'STORY')) {
    unsupported.push('firstComment');
  }
  if (options?.trial && !(format === 'REEL' && can.trialReel)) unsupported.push('trial');
  if (options?.shareToFeed !== undefined && !(format === 'REEL' && can.shareToFeed)) {
    unsupported.push('shareToFeed');
  }
  const thumbnail = options?.thumbnail;
  if (thumbnail) {
    const supported =
      format === 'REEL' && ('url' in thumbnail ? can.thumbnailUrl : can.thumbnailOffset);
    if (!supported) unsupported.push('thumbnail');
  }
  return unsupported;
}

const carouselItemSchema = z
  .object({
    // https:// URLs and data: URIs (base64 images from the planner). A data: URI is uploaded
    // to the staging bucket before the platform call.
    imageUrl: z.string().min(1).optional(),
    videoUrl: z.string().url().optional(),
  })
  .refine((item) => item.imageUrl || item.videoUrl, {
    message: 'Each carousel item must have imageUrl or videoUrl',
  });

// The target fields shared by every publish body.
//
// The account is NOT a choice here: a persisted draft publishes to its own
// `platform_account_id`. `accountId` (and the legacy Instagram alias `igAccountId`) is the
// account the UI showed; the Backend refuses the publish (`account_mismatch`) when it differs
// from the stamp. They matter on their own only for an inline draft with no row.
const targetFields = {
  platform: publishPlatformSchema.optional(),
  accountId: z.string().min(1).optional(),
  igAccountId: z.string().min(1).optional(),
  brandId: z.string().uuid().optional(),
  /**
   * The `intent_hash` the caller was shown by `/publish-intent` and confirmed. It is bound to
   * the caption, account, platform and format the human reviewed, so a confirmation cannot be
   * redeemed for content the draft has since changed to. Required by the interactive publish
   * routes; absent on the cron and automations paths, whose approval was scheduling.
   */
  confirmationHash: z.string().min(1).optional(),
  /** First comment, chosen cover and AI label, gated per platform by the publisher. */
  publishOptions: publishOptionsSchema.optional(),
};

// `caption` is bounded by the WIDEST caption any platform accepts: the destination platform
// is not resolved until after this parses. The plan's `caption.text` is the wire string.
// Media is optional: a persisted draft publishes its own row's media, and missing media is
// refused by `checkPublishability`, not here.
const caption = z.string().max(CAPTION_MAX_ANY_PLATFORM).optional();

const postBodySchema = z.object({
  ...targetFields,
  postType: z.literal('POST'),
  imageUrl: z.string().url().optional(),
  caption,
});
const reelBodySchema = z.object({
  ...targetFields,
  postType: z.literal('REEL'),
  videoUrl: z.string().url().optional(),
  caption,
  shareToFeed: z.boolean().optional(),
  coverUrl: z.string().url().optional(),
});
// The per-platform maximum is enforced by the publisher against PLATFORM_CAPABILITIES
// (Instagram and Facebook cap at 10, LinkedIn at 20).
const carouselBodySchema = z.object({
  ...targetFields,
  postType: z.literal('CAROUSEL'),
  items: z.array(carouselItemSchema).min(2).max(20).optional(),
  caption,
});
// A story sends one image or video and no caption; the publisher drops a merged caption.
const storyBodySchema = z.object({
  ...targetFields,
  postType: z.literal('STORY'),
  imageUrl: z.string().url().optional(),
  videoUrl: z.string().url().optional(),
  caption,
});

/** `POST /api/organic/calendar/drafts/:id/publish`. */
export const publishDraftBodySchema = z.discriminatedUnion('postType', [
  postBodySchema,
  reelBodySchema,
  carouselBodySchema,
  storyBodySchema,
]);
export type PublishDraftBody = z.infer<typeof publishDraftBodySchema>;

const memberId = { id: z.string() };

/** One member of `POST /api/organic/calendar/drafts/bulk-publish`: a publish body plus its row id. */
export const bulkPublishItemSchema = z.discriminatedUnion('postType', [
  postBodySchema.extend(memberId),
  reelBodySchema.extend(memberId),
  carouselBodySchema.extend(memberId),
  storyBodySchema.extend(memberId),
]);
export type BulkPublishItem = z.infer<typeof bulkPublishItemSchema>;

/** The group publish: one item per member, each with its own `/publish-intent` hash. */
export const bulkPublishBodySchema = z.object({
  items: z.array(bulkPublishItemSchema).min(1).max(20),
});
export type BulkPublishBody = z.infer<typeof bulkPublishBodySchema>;

/** The draft fields the publish body is built from. The planner's richer draft satisfies it. */
export interface PublishableDraft {
  id: string;
  format?: string | null;
  captionPreview?: string | null;
  hashtags?: HashtagTiers | null;
  /**
   * Realized, durable media — including anything the user assigned in the planner.
   * Authoritative over `mediaSuggestion`, which is where headless generation writes.
   */
  publishingAssets?: ReadonlyArray<{
    role: string;
    kind: 'image' | 'video';
    slideIndex?: number;
    storageUrl: string;
  }> | null;
  mediaSuggestion?: {
    assets?: ReadonlyArray<{
      order?: number | null;
      assetUrl?: string | null;
      assetBase64?: string | null;
      mimeType?: string | null;
    }> | null;
  } | null;
}

interface PublishTarget {
  platform?: PublishPlatform;
  accountId?: string;
  brandId?: string;
  publishOptions?: PublishOptions;
}

interface PostPublishBody extends PublishTarget {
  postType: 'POST';
  placementId: string;
  imageUrl?: string;
  caption?: string;
}

interface ReelPublishBody extends PublishTarget {
  postType: 'REEL';
  placementId: string;
  videoUrl?: string;
  coverUrl?: string;
  caption?: string;
  shareToFeed: boolean;
}

export type CarouselPublishItem =
  | { imageUrl: string; videoUrl?: never }
  | { videoUrl: string; imageUrl?: never };

interface CarouselPublishBody extends PublishTarget {
  postType: 'CAROUSEL';
  placementId: string;
  items?: CarouselPublishItem[];
  caption?: string;
}

interface StoryPublishBody extends PublishTarget {
  postType: 'STORY';
  placementId: string;
  /** Exactly one of the two: video wins when both are assigned, as it does for a reel. */
  imageUrl?: string;
  videoUrl?: string;
  /** A story container has no caption field. */
  caption?: never;
}

export type PublishRequestBody =
  | PostPublishBody
  | ReelPublishBody
  | CarouselPublishBody
  | StoryPublishBody;

/**
 * The format a single stored value NAMES, or null when it names none.
 *
 * `null` is the load-bearing part. A draft carries the format under four different
 * keys and no row carries all four, so a reader has to walk them — and a walk needs
 * to tell "this value names no format" (the generator's literal `'Text'`, an empty
 * `content_json`) apart from "this value names a POST". Defaulting mid-walk is how
 * every MCP-created reel resolved as a plain post: the first key present won, even
 * when it named nothing.
 */
export function matchPublishFormat(format?: string | null): PublishFormat | null {
  const value = (format ?? '').trim().toLowerCase();
  if (!value) return null;
  if (value.includes('video') || value.includes('reel') || value.includes('hyperframe')) {
    return 'REEL';
  }
  if (value.includes('carousel')) return 'CAROUSEL';
  // Before the post group: "story post" is a story. "stories" does not contain "story".
  if (value.includes('story') || value.includes('stories')) return 'STORY';
  if (
    value.includes('post') ||
    value.includes('image') ||
    value.includes('photo') ||
    value.includes('static')
  ) {
    return 'POST';
  }
  return null;
}

/**
 * A draft's `format` is free-form prose from whichever generator wrote it — "carousel",
 * "Carousel", "FeedPost", "reel", "Hyperframe". Match loosely; never on exact case.
 *
 * Defaults to POST for a value that names nothing. Callers walking several keys want
 * `matchPublishFormat` instead, so the default cannot outrank a later key that answers.
 */
export function resolvePublishFormat(format?: string | null): PublishFormat {
  return matchPublishFormat(format) ?? 'POST';
}

export function isCarouselFormat(format?: string | null): boolean {
  return resolvePublishFormat(format) === 'CAROUSEL';
}

export function inferPostType(draft: PublishableDraft): PublishFormat {
  return resolvePublishFormat(draft.format);
}

/**
 * The caption as published: body text plus the hashtag block, clamped to the destination
 * platform's limits. `platform` defaults to Instagram — the tightest of the three — so a
 * caller that does not yet know its destination cannot over-report what will fit.
 */
export function buildFullCaption(
  draft: PublishableDraft,
  platform: PublishPlatform = 'instagram',
): string {
  return buildPlatformCaption(platform, draft.captionPreview, draft.hashtags);
}

/** The planner's draft as publish-plan input. Fields it does not carry read as absent. */
function planDraftOf(draft: PublishableDraft): PublishPlanDraft {
  const generated = draft.mediaSuggestion?.assets ?? [];
  return {
    id: draft.id,
    formats: [draft.format],
    caption: draft.captionPreview ?? null,
    hashtags: draft.hashtags ?? null,
    publishingAssets: (draft.publishingAssets ?? []).map((asset) => ({
      role: asset.role,
      kind: asset.kind,
      slideIndex: asset.slideIndex ?? null,
      assetId: null,
      bucket: null,
      storagePath: null,
      storageUrl: asset.storageUrl || null,
      mimeType: null,
      width: null,
      height: null,
    })),
    mediaSuggestion: generated.length
      ? {
          mediaStatus: null,
          url: null,
          assetUrl: null,
          signedUrl: null,
          assetBase64: null,
          bucket: null,
          mimeType: null,
          width: null,
          height: null,
          alt: null,
          assets: generated.map((asset) => ({
            order: asset.order ?? null,
            url: null,
            assetUrl: asset.assetUrl ?? null,
            signedUrl: null,
            assetBase64: asset.assetBase64 ?? null,
            bucket: null,
            mimeType: asset.mimeType ?? null,
            width: null,
            height: null,
          })),
          reel: null,
          hyperframe: null,
        }
      : null,
    savedPublishOptions: null,
  };
}

const mediaUrl = (media: PublishPlanMedia | undefined): string | undefined =>
  media?.url ?? undefined;

export function buildPublishBody(
  draft: PublishableDraft,
  platform: PublishPlatform | null,
  accountId: string | null,
  brandId: string | null,
  publishOptions?: PublishOptions | null,
): PublishRequestBody {
  // Instagram's limits when the destination is unknown: the tightest, so nothing over-reports.
  const plan = resolvePublishPlan({
    draft: planDraftOf(draft),
    platform: platform ?? 'instagram',
    account: { boundAccountId: accountId, accounts: null },
    publishOptions: publishOptions ?? null,
    mediaGenerated: null,
  });
  const caption = plan.caption.text ?? undefined;
  const [first] = plan.media;

  const target: PublishTarget = {
    ...(platform ? { platform } : {}),
    ...(accountId ? { accountId } : {}),
    ...(brandId ? { brandId } : {}),
    ...(publishOptions ? { publishOptions } : {}),
  };

  if (plan.format === 'REEL') {
    const coverUrl = plan.cover?.source === 'publishing_asset' ? plan.cover.url : null;
    return {
      postType: 'REEL',
      placementId: draft.id,
      ...(first ? { videoUrl: mediaUrl(first) } : {}),
      ...(coverUrl ? { coverUrl } : {}),
      caption,
      shareToFeed: plan.options.shareToFeed ?? true,
      ...target,
    };
  }

  if (plan.format === 'STORY') {
    const media = first
      ? first.kind === 'video'
        ? { videoUrl: mediaUrl(first) }
        : { imageUrl: mediaUrl(first) }
      : {};
    return { postType: 'STORY', placementId: draft.id, ...media, ...target };
  }

  if (plan.format === 'CAROUSEL') {
    const items = plan.media.flatMap((item) =>
      item.url ? [item.kind === 'video' ? { videoUrl: item.url } : { imageUrl: item.url }] : [],
    );
    return {
      postType: 'CAROUSEL',
      placementId: draft.id,
      // Preserve the selected media; the backend enforces the platform minimum.
      ...(items.length > 0 ? { items } : {}),
      caption,
      ...target,
    };
  }

  return {
    postType: 'POST',
    placementId: draft.id,
    ...(first ? { imageUrl: mediaUrl(first) } : {}),
    caption,
    ...target,
  };
}
