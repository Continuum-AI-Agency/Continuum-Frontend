/**
 * The publish plan: exactly what a platform will receive for a draft, decided ONCE.
 *
 * Before this, three resolvers decided a draft's format (the publish-now body builder, the
 * scheduled publisher and the approve gate), staging picked media by its own precedence, the
 * preview picked media by another, and the caption was clamped where nobody could see it.
 * The preview could show a carousel the publisher sent as one image, tags the wire dropped,
 * and a network the row did not hold.
 *
 * `resolvePublishPlan` is pure and browser-safe. The planner preview renders the plan, the
 * readiness gate and the backend's approve/publish/scheduler gate all call
 * `checkPublishability(plan)`, and the backend publisher stages and sends the plan's media in
 * the plan's order — so what the user sees and what goes out cannot disagree.
 */
import { z } from 'zod';
import { publishFormatForAssetKinds } from '../media/attach';
import {
  assembleCaption,
  assemblePlatformCaption,
  type HashtagTiers,
} from '../media/instagram-caption';
import { youtubeCopyOf } from './caption-guard';
import { instagramMusicSchema } from './music';
import {
  matchPublishFormat,
  normalizeFormatSpelling,
  type PublishOptions,
  savedPublishOptions,
  unsupportedPublishOptions,
} from './publish-body';
import {
  PLATFORM_CAPABILITIES,
  type PublishFormat,
  type PublishPlatform,
  publishFormatChoiceOptionSchema,
  publishFormatSchema,
  publishPlatformSchema,
  supportsAiLabel,
  supportsFormat,
} from './publishing';

// ── Input ─────────────────────────────────────────────────────────────────────

/** A realized `publishingAssets` entry — what the planner writes when a user attaches media. */
export interface PublishPlanAsset {
  role: string;
  kind: 'image' | 'video';
  slideIndex: number | null;
  assetId: string | null;
  /**
   * The exact Library version this item is, when the writer pinned one (a placement, a canvas
   * render). Null is a legacy, unpinned item: only then may a reader fall back to the head.
   */
  assetVersionId: string | null;
  bucket: string | null;
  storagePath: string | null;
  storageUrl: string | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
}

export interface PublishPlanGeneratedSlide {
  order: number | null;
  url: string | null;
  assetUrl: string | null;
  signedUrl: string | null;
  assetBase64: string | null;
  bucket: string | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
}

/** The headless generation record (`creative.mediaSuggestion`), reduced to what can publish. */
export interface PublishPlanMediaSuggestion {
  mediaStatus: string | null;
  url: string | null;
  assetUrl: string | null;
  signedUrl: string | null;
  assetBase64: string | null;
  bucket: string | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  alt: string | null;
  assets: ReadonlyArray<PublishPlanGeneratedSlide>;
  reel: {
    url: string | null;
    bucket: string | null;
    signedUrl: string | null;
    thumbnailUrl: string | null;
    mimeType: string | null;
  } | null;
  hyperframe: {
    mp4Path: string | null;
    mp4Url: string | null;
    mp4Bucket: string | null;
    mp4Status: 'pending' | 'ready' | 'failed' | null;
    coverPath: string | null;
    coverImageUrl: string | null;
    bucket: string | null;
  } | null;
}

export interface PublishPlanDraft {
  id: string;
  /** Format spellings, freshest first. The first one that names a format wins. */
  formats: ReadonlyArray<string | null | undefined>;
  caption: string | null;
  /** YouTube's own title (`copy.title`). The caption's first line stands in only when absent. */
  youtubeTitle: string | null;
  /** YouTube's own description (`copy.description`). The caption stands in only when absent. */
  youtubeDescription: string | null;
  hashtags: HashtagTiers | null;
  publishingAssets: ReadonlyArray<PublishPlanAsset>;
  mediaSuggestion: PublishPlanMediaSuggestion | null;
  /** `content_json.publishOptions`: one saved block per destination platform. */
  savedPublishOptions: unknown;
}

/**
 * One account a brand can post to — what `GET /api/organic/publish-accounts` lists and the dry run
 * returns. `id` is the integration-account UUID, the id space of `platform_account_id`. Posting
 * asset types only (no ad accounts), de-duplicated by the platform's own account id.
 */
export const publishAccountCandidateSchema = z.object({
  id: z.string(),
  platform: publishPlatformSchema,
  handle: z.string().nullable(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  /** The connection's token expired or was revoked: shown, never selectable, never published to. */
  needsReauth: z.boolean(),
  /** The brand's default account for this platform: new drafts are stamped with it. */
  isDefault: z.boolean(),
  /**
   * The same account linked a second time (a "twin": connected through two logins), each link
   * with its own reconnect state. The list shows the account once; a draft stamped with a twin's
   * id is still THIS account — match a stamp against `id` or any alias id.
   */
  aliases: z.array(z.object({ id: z.string(), needsReauth: z.boolean() })).optional(),
  /**
   * LinkedIn only: a company Page (`organization`) or the connecting member's own personal
   * profile (`member`). Both take a post; a picker labels the member one as a personal profile.
   */
  kind: z.enum(['organization', 'member']).optional(),
});
export type PublishAccountCandidate = z.infer<typeof publishAccountCandidateSchema>;

/** What the account resolver reads of a candidate. A full `PublishAccountCandidate` fits. */
export interface PublishPlanAccountCandidate {
  /** Integration-account UUID — the id space of `platform_account_id`. */
  id: string;
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  needsReauth?: boolean;
  aliases?: ReadonlyArray<{ id: string; needsReauth: boolean }>;
}

/**
 * The candidate a stamp names — by its id or a twin's — and whether THAT link needs reconnecting:
 * a publish goes through the stamped link's own token, so a dead twin is dead even when the
 * account's other link is live.
 */
export function findStampedCandidate<T extends PublishPlanAccountCandidate>(
  accounts: ReadonlyArray<T>,
  stamp: string,
): { candidate: T; needsReauth: boolean } | null {
  for (const candidate of accounts) {
    if (candidate.id === stamp) return { candidate, needsReauth: candidate.needsReauth === true };
    const alias = candidate.aliases?.find((twin) => twin.id === stamp);
    if (alias) return { candidate, needsReauth: alias.needsReauth };
  }
  return null;
}

export interface PublishPlanAccountInput {
  /**
   * The draft's ONE stamp, `platform_account_id`. A publish goes to exactly this account: no
   * request names another, and nothing swaps it for "the brand's only account" at publish time.
   */
  boundAccountId: string | null;
  /**
   * The brand's candidates for the platform. Null means "not loaded" and trusts the stamp — a
   * backend gate always loads them.
   */
  accounts: ReadonlyArray<PublishPlanAccountCandidate> | null;
}

/** Media a non-persisted (inline) publish carried in its request. The lowest precedence. */
export interface PublishPlanRequestMedia {
  imageUrl: string | null;
  videoUrl: string | null;
  coverUrl: string | null;
  items: ReadonlyArray<{ imageUrl?: string; videoUrl?: string }>;
}

export interface PublishPlanInput {
  draft: PublishPlanDraft;
  platform: PublishPlatform;
  account: PublishPlanAccountInput;
  /** Options named for THIS publish; null takes the draft's saved block for the platform. */
  publishOptions: PublishOptions | null;
  /**
   * Whether the media came out of a generation pipeline (the backend reads the library's
   * provenance). Null derives it from the plan's own media sources.
   */
  mediaGenerated: boolean | null;
  /** Backend inline path only. */
  requestMedia?: PublishPlanRequestMedia | null;
}

// ── Output ────────────────────────────────────────────────────────────────────

export const publishPlanVerbSchema = z.enum(['post', 'text', 'reel', 'carousel', 'story']);
export type PublishPlanVerb = z.infer<typeof publishPlanVerbSchema>;

export const publishPlanMediaSourceSchema = z.enum([
  'publishing_asset',
  'generated',
  'reel',
  'hyperframe',
  'inline',
  'request',
]);

export const publishPlanMediaSchema = z.object({
  kind: z.enum(['image', 'video']),
  source: publishPlanMediaSourceSchema,
  assetId: z.string().nullable(),
  /**
   * The exact Library version sent, carried from the draft's pinned `publishingAssets` item. The
   * deployment ledger credits THIS version, never the head an upload made since. Null means the
   * item was never pinned (legacy). Defaults to null so a plan serialized before the field parses.
   */
  assetVersionId: z.string().nullable().default(null),
  bucket: z.string().nullable(),
  /** A durable object path. Staging signs `bucket` + `storagePath`; it wins over `url`. */
  storagePath: z.string().nullable(),
  /** A URL already held: the asset's signed URL, a generated URL, a data: URI, a request URL. */
  url: z.string().nullable(),
  mimeType: z.string().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  slideIndex: z.number().nullable(),
});
export type PublishPlanMedia = z.infer<typeof publishPlanMediaSchema>;

export const publishPlanCoverSchema = z.object({
  source: z.enum(['chosen_url', 'chosen_frame', 'hyperframe', 'publishing_asset', 'request']),
  url: z.string().nullable(),
  bucket: z.string().nullable(),
  storagePath: z.string().nullable(),
  offsetMs: z.number().nullable(),
});
export type PublishPlanCover = z.infer<typeof publishPlanCoverSchema>;

export const publishPlanAccountSchema = z.object({
  /**
   * `resolved` — the stamp is one of the brand's candidates and is connected.
   * `missing` — no account is chosen (or the brand has none connected).
   * `foreign` — the stamp is not one of the brand's candidates for this platform.
   * `needs_reauth` — the stamp is a candidate whose connection must be renewed.
   */
  status: z.enum(['resolved', 'missing', 'foreign', 'needs_reauth']),
  /** The stamp, whatever its status; null only when `missing`. */
  id: z.string().nullable(),
  handle: z.string().nullable(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  candidateCount: z.number().nullable(),
  /** Why it cannot publish, naming the account and the choices. Null when `resolved`. */
  message: z.string().nullable(),
});
export type PublishPlanAccount = z.infer<typeof publishPlanAccountSchema>;

export const publishPlanNoticeSchema = z.object({
  code: z.enum([
    'hashtags_dropped',
    'caption_not_sent',
    'media_not_sent',
    'aspect_out_of_range',
    'cover_platform_default',
    'platform_defaults',
    'ai_label_added',
    'ai_label_unavailable',
  ]),
  message: z.string(),
  target: z.enum(['caption', 'media', 'cover', 'options', 'account']),
});
export type PublishPlanNotice = z.infer<typeof publishPlanNoticeSchema>;

/**
 * A post that cannot go out until a person picks its format: its only media is a video, and a
 * post sends an image. The plan never converts it (the format is part of what was approved): it
 * names the choices, `checkPublishability` blocks it as `format_choice_needed`, and the choice is
 * applied by `POST /api/organic/calendar/drafts/:id/format-choice` (contracts `format-choice.ts`).
 *
 * Derived from the draft every time it is read, never stored: a draft that already failed at the
 * platform this way reads as needing the choice the moment this code is deployed.
 */
export const publishFormatChoiceSchema = z.object({
  reason: z.literal('video_only_post'),
  /** In the order to offer them. `publish_as_reel` only where the platform publishes Reels. */
  options: z.array(publishFormatChoiceOptionSchema).min(1),
});
export type PublishFormatChoice = z.infer<typeof publishFormatChoiceSchema>;

export const publishPlanSchema = z.object({
  draftId: z.string(),
  platform: publishPlatformSchema,
  format: publishFormatSchema,
  verb: publishPlanVerbSchema,
  account: publishPlanAccountSchema,
  caption: z.object({
    /** Exactly the wire string; null when nothing is sent. */
    text: z.string().nullable(),
    body: z.string(),
    keptHashtags: z.array(z.string()),
    droppedHashtags: z.array(z.string()),
    truncated: z.boolean(),
    truncatedAt: z.number().nullable(),
    limit: z.number(),
    hashtagLimit: z.number(),
    length: z.number(),
  }),
  /** In sent order. Empty for a text post, and for a draft whose media is not there yet. */
  media: z.array(publishPlanMediaSchema),
  /**
   * Why `media` is empty when it is: a generation in flight or a hyperframe still rendering.
   * Null otherwise.
   */
  mediaPending: z.enum(['generating', 'hyperframe_rendering']).nullable(),
  /** Only a cover the platform actually receives; null means the platform picks the frame. */
  cover: publishPlanCoverSchema.nullable(),
  options: z.object({
    firstComment: z.string().nullable(),
    trial: z.object({ graduationStrategy: z.enum(['MANUAL', 'SS_PERFORMANCE']) }).nullable(),
    shareToFeed: z.boolean().nullable(),
    audio: instagramMusicSchema.optional(),
    /**
     * The native "AI-generated" label: on when any item the post publishes is generative, or when
     * the user asked for it. Null when the platform has no field for it on this format, and on a
     * text post, which publishes no media.
     */
    aiGenerated: z.boolean().nullable(),
    altText: z.string().nullable(),
    youtube: z
      .object({
        title: z.string(),
        privacyStatus: z.literal('public'),
        selfDeclaredMadeForKids: z.literal(false),
      })
      .nullable(),
    tiktok: z
      .object({
        /**
         * Photo posts only; video posts carry none. Requested, not guaranteed: an account TikTok
         * restricts posts at the widest level it permits (`resolvePrivacyLevel`).
         */
        privacyLevel: z.literal('PUBLIC_TO_EVERYONE').nullable(),
        /** The "Your brand" disclosure: the saved choice, else `captionLooksPromotional`. */
        isBrandOrganic: z.boolean(),
        isBrandedContent: z.literal(false),
      })
      .nullable(),
  }),
  /**
   * Whether any published item is generative: the Library's record when it was read, else what the
   * plan's own media sources say. Defaults so a plan serialized before the field parses.
   */
  mediaGenerated: z.boolean().default(false),
  /** Every way what goes out differs from what the user typed or attached. */
  notices: z.array(publishPlanNoticeSchema),
  /** Options asked for that the platform cannot honour for this format. They block. */
  unsupportedOptions: z.array(
    z.enum(['firstComment', 'thumbnail', 'trial', 'shareToFeed', 'audio']),
  ),
  /** The draft's format spelling when it names no format we know. It blocks: never a silent feed post. */
  unresolvedFormat: z.string().nullable().optional(),
  /**
   * The draft's keys disagree: the distinct formats they name, and any word beside them that names
   * none (the latest choice cannot be proven). It blocks until the user picks.
   */
  formatConflict: z
    .object({ formats: z.array(publishFormatSchema), unreadable: z.array(z.string()) })
    .nullable()
    .optional(),
  /** Set when the post waits on a person's format choice (see `publishFormatChoiceSchema`). */
  formatChoice: publishFormatChoiceSchema.nullable().default(null),
});
export type PublishPlan = z.infer<typeof publishPlanSchema>;

export const publishPlanIssueSchema = z.object({
  reason: z.enum([
    'unsupported_format',
    'media_missing',
    'hyperframe_mp4_not_ready',
    'caption_missing',
    'caption_too_long',
    'account_missing',
    // The post's only media is a video: publish it as a Reel, or change the file.
    'format_choice_needed',
    // An Instagram feed image outside 4:5 … 1.91:1 (`instagramAspectIssue`).
    'media_aspect_out_of_range',
  ]),
  message: z.string(),
  fix: z.enum(['caption', 'media', 'account', 'format', 'cover', 'options']),
});
export type PublishPlanIssue = z.infer<typeof publishPlanIssueSchema>;

export interface PublishPlanVerdict {
  publishable: boolean;
  blockers: PublishPlanIssue[];
  warnings: PublishPlanIssue[];
}

// ── Row adapter ───────────────────────────────────────────────────────────────

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * The draft's format spellings, freshest first. Four writers spell it and no row carries all
 * four: the browser autosave + canvas attach (`slot_data.draftSnapshot.format`), the
 * generator (`content.format`, then `content.type` when format degraded to `'Text'`), and the
 * MCP stub (`slot_data.format`, written once at creation and never updated).
 *
 * `content.type` is the generator's raw post type, not a placement field ("short", "tweet"), so
 * it counts only when it names a format: an unreadable type is skipped, never an unknown format.
 */
const DRAFT_FORMAT_KEYS = [
  ['slot_data', 'draftSnapshot', 'format'],
  ['content_json', 'content', 'format'],
  ['content_json', 'content', 'type'],
  ['slot_data', 'format'],
] as const;
const POST_TYPE_KEY = DRAFT_FORMAT_KEYS[2];

type DraftFormatRow = { content_json?: unknown; slot_data?: unknown };

/** The spelling a key holds, or null when it holds none or (`content.type`) none we can read. */
function readFormatKey(
  row: DraftFormatRow,
  key: (typeof DRAFT_FORMAT_KEYS)[number],
): string | null {
  const [column, ...path] = key;
  const value = path.reduce<unknown>((parent, name) => asRecord(parent)[name], row[column]);
  if (typeof value !== 'string') return null;
  return key === POST_TYPE_KEY && !matchPublishFormat(value) ? null : value;
}

export function draftFormatCandidates(row: DraftFormatRow): string[] {
  return DRAFT_FORMAT_KEYS.flatMap((key) => readFormatKey(row, key) ?? []);
}

/**
 * The column patch that makes every format key `draftFormatCandidates` reads agree on `format`,
 * so `resolvePlacement` reads it back unconflicted. Writers that change a draft's format apply
 * it instead of writing one key and leaving the others to disagree.
 *
 * Only keys that disagree are rewritten: a key already naming `format` keeps its spelling
 * ("HyperFrame" is a reel that must stay a hyperframe). A missing key is never minted — a
 * format-only `draftSnapshot` would invent autosave state — except `content.format` when no
 * key would otherwise name the format at all.
 */
export function withPlacement(
  row: DraftFormatRow,
  format: PublishFormat,
): { content_json?: Record<string, unknown>; slot_data?: Record<string, unknown> } {
  const patch: { content_json?: Record<string, unknown>; slot_data?: Record<string, unknown> } = {};
  const write = ([column, ...path]: (typeof DRAFT_FORMAT_KEYS)[number]) => {
    const set = (value: unknown, [key, ...rest]: readonly string[]): Record<string, unknown> => ({
      ...asRecord(value),
      [key]: rest.length ? set(asRecord(value)[key], rest) : format,
    });
    patch[column] = set(patch[column] ?? row[column], path);
  };
  let named = false;
  for (const key of DRAFT_FORMAT_KEYS) {
    const value = readFormatKey(row, key);
    if (value === null) continue;
    if (matchPublishFormat(value) === format) named = true;
    else write(key);
  }
  if (!named && !patch.content_json) write(DRAFT_FORMAT_KEYS[1]);
  return patch;
}

/**
 * The account a draft row is bound to: `platform_account_id`, the one stamp. The copies older
 * writers left in `slot_data` (`platform.accountId`, `draftSnapshot.targetAccountId`) are never
 * read — three stamps read in three orders is how the preview and the publish disagreed.
 * `'unassigned'` is the planner's placeholder, not an account.
 */
export function boundAccountIdFromRow(row: {
  slot_data?: unknown;
  platform_account_id?: string | null;
}): string | null {
  return realAccountId(row.platform_account_id);
}

function realAccountId(value: unknown): string | null {
  return typeof value === 'string' && value !== '' && value !== 'unassigned' ? value : null;
}

function planAsset(raw: unknown): PublishPlanAsset | null {
  const a = asRecord(raw);
  if (a['kind'] !== 'image' && a['kind'] !== 'video') return null;
  return {
    role: str(a['role']) ?? 'primary',
    kind: a['kind'],
    slideIndex: num(a['slideIndex']),
    assetId: str(a['assetId']),
    assetVersionId: str(a['assetVersionId']),
    bucket: str(a['bucket']),
    storagePath: str(a['storagePath']),
    storageUrl: str(a['storageUrl']),
    mimeType: str(a['mimeType']),
    width: num(a['width']),
    height: num(a['height']),
  };
}

function planMediaSuggestion(raw: unknown): PublishPlanMediaSuggestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const ms = asRecord(raw);
  const reel = ms['reel'] ? asRecord(ms['reel']) : null;
  const hf = ms['hyperframe'] ? asRecord(ms['hyperframe']) : null;
  const mp4Status = hf?.['mp4Status'];
  return {
    mediaStatus: str(ms['mediaStatus']),
    url: str(ms['url']),
    assetUrl: str(ms['assetUrl']),
    signedUrl: str(ms['signedUrl']),
    assetBase64: str(ms['assetBase64']),
    bucket: str(ms['bucket']),
    mimeType: str(ms['mimeType']),
    width: num(ms['width']),
    height: num(ms['height']),
    alt: str(ms['alt']),
    assets: (Array.isArray(ms['assets']) ? ms['assets'] : []).map((value) => {
      const s = asRecord(value);
      return {
        order: num(s['order']),
        url: str(s['url']),
        assetUrl: str(s['assetUrl']),
        signedUrl: str(s['signedUrl']),
        assetBase64: str(s['assetBase64']),
        bucket: str(s['bucket']),
        mimeType: str(s['mimeType']),
        width: num(s['width']),
        height: num(s['height']),
      };
    }),
    reel: reel
      ? {
          url: str(reel['url']),
          bucket: str(reel['bucket']),
          signedUrl: str(reel['signedUrl']),
          thumbnailUrl: str(reel['thumbnailUrl']),
          mimeType: str(reel['mimeType']),
        }
      : null,
    hyperframe: hf
      ? {
          mp4Path: str(hf['mp4Path']),
          mp4Url: str(hf['mp4Url']),
          mp4Bucket: str(hf['mp4Bucket']),
          mp4Status:
            mp4Status === 'pending' || mp4Status === 'ready' || mp4Status === 'failed'
              ? mp4Status
              : null,
          coverPath: str(hf['coverPath']),
          coverImageUrl: str(hf['coverImageUrl']),
          bucket: str(hf['bucket']),
        }
      : null,
  };
}

/** A persisted `organic_calendar_drafts` row as plan input. */
export function publishPlanDraftFromRow(row: {
  id: string;
  content_json: unknown;
  slot_data: unknown;
}): PublishPlanDraft {
  const placement = asRecord(row.content_json);
  const copy = asRecord(placement['copy']);
  const hashtags = copy['hashtags'];
  const youtubeCopy = youtubeCopyOf(copy);
  return {
    id: row.id,
    formats: draftFormatCandidates(row),
    caption: typeof copy['caption'] === 'string' ? copy['caption'] : null,
    youtubeTitle: youtubeCopy.title,
    youtubeDescription: youtubeCopy.description,
    hashtags: hashtags && typeof hashtags === 'object' ? (hashtags as HashtagTiers) : null,
    publishingAssets: (Array.isArray(placement['publishingAssets'])
      ? placement['publishingAssets']
      : []
    ).flatMap((value) => planAsset(value) ?? []),
    mediaSuggestion: planMediaSuggestion(asRecord(placement['creative'])['mediaSuggestion']),
    savedPublishOptions: placement['publishOptions'] ?? null,
  };
}

// ── Resolver ──────────────────────────────────────────────────────────────────

const isUrl = (value: string): boolean => /^https?:\/\//i.test(value) || value.startsWith('data:');

/** Instagram refuses a feed image outside 4:5 … 1.91:1 (Graph 36003). */
export const INSTAGRAM_FEED_ASPECT = {
  min: 0.8,
  max: 1.91,
  minLabel: '4:5',
  maxLabel: '1.91:1',
} as const;

const YOUTUBE_TITLE_MAX = 100;

const PRICE_PATTERN =
  /[$€£]\s?\d|\b(?:cop|usd|mxn|ars|clp|pen|eur|brl|r\$|s\/)\s?\d|\d\s?(?:cop|usd|mxn|ars|clp|pen|eur|brl|soles?|pesos?|reales?|mil)\b/i;
const DIGIT_RUN = /\+?\d(?:[\s().-]{0,2}\d){6,}/g;

/**
 * Does this caption sell something: a price, or a phone number to buy through? TikTok expects a
 * post like that to carry its commercial-content disclosure. Two accounts were flagged in
 * December 2026 after posts with a price and a WhatsApp number went out undisclosed.
 *
 * A phone is 9+ digits, or 7+ after a "+". That covers Latin American mobiles and wa.me links.
 * Years, dates and year ranges like "2025-2026" stay under that count.
 */
export function captionLooksPromotional(caption: string): boolean {
  if (PRICE_PATTERN.test(caption)) return true;
  for (const run of caption.match(DIGIT_RUN) ?? []) {
    const digits = run.replace(/\D/g, '').length;
    if (digits >= 9 || (run.startsWith('+') && digits >= 7)) return true;
  }
  return false;
}

/**
 * YouTube's `snippet.title`: the caption's first non-empty line, `<`/`>` stripped (YouTube
 * rejects them), cut to 100 characters. Empty when the caption yields none.
 */
export function youtubeTitleFromCaption(caption: string): string {
  const firstLine = caption
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  const source = (firstLine ?? caption).trim().replace(/[<>]/g, '');
  return source.length > YOUTUBE_TITLE_MAX ? source.slice(0, YOUTUBE_TITLE_MAX).trimEnd() : source;
}

/**
 * The user's selection in slide order: by `slideIndex`, unindexed last, ties in array order. A
 * cover is never a slide. An item with no media source stays, so a carousel refuses it instead
 * of publishing a subset (Airtable 400).
 */
function orderedSelection(assets: ReadonlyArray<PublishPlanAsset>): PublishPlanAsset[] {
  return assets
    .map((asset, position) => ({ asset, position }))
    .filter(({ asset }) => asset.role !== 'cover')
    .sort(
      (a, b) =>
        (a.asset.slideIndex ?? Number.POSITIVE_INFINITY) -
          (b.asset.slideIndex ?? Number.POSITIVE_INFINITY) || a.position - b.position,
    )
    .map(({ asset }) => asset);
}

/** The selection's realized items: what a single-media pick chooses from. */
function orderedSlides(assets: ReadonlyArray<PublishPlanAsset>): PublishPlanAsset[] {
  return orderedSelection(assets).filter((asset) => asset.storagePath || asset.storageUrl);
}

function fromAsset(asset: PublishPlanAsset): PublishPlanMedia {
  return {
    kind: asset.kind,
    source: 'publishing_asset',
    assetId: asset.assetId,
    assetVersionId: asset.assetVersionId,
    bucket: asset.bucket,
    storagePath: asset.storagePath,
    url: asset.storageUrl,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    slideIndex: asset.slideIndex,
  };
}

function bare(
  kind: 'image' | 'video',
  source: PublishPlanMedia['source'],
  fields: Partial<PublishPlanMedia>,
): PublishPlanMedia {
  return {
    kind,
    source,
    assetId: null,
    assetVersionId: null,
    bucket: null,
    storagePath: null,
    url: null,
    mimeType: null,
    width: null,
    height: null,
    slideIndex: null,
    ...fields,
  };
}

/** A generated slot: `url` is the realized storage path after realize, else a URL. Base64 rides as a data: URI. */
function generatedMedia(
  kind: 'image' | 'video',
  slot: {
    url: string | null;
    assetUrl: string | null;
    signedUrl: string | null;
    assetBase64: string | null;
    bucket: string | null;
    mimeType: string | null;
    width: number | null;
    height: number | null;
  },
  slideIndex: number | null,
): PublishPlanMedia | null {
  const storagePath = slot.url && !isUrl(slot.url) ? slot.url : null;
  const url =
    slot.assetUrl ??
    slot.signedUrl ??
    (slot.url && isUrl(slot.url) ? slot.url : null) ??
    (slot.assetBase64 ? `data:${slot.mimeType ?? 'image/png'};base64,${slot.assetBase64}` : null);
  if (!storagePath && !url) return null;
  return bare(kind, storagePath || !slot.assetBase64 ? 'generated' : 'inline', {
    bucket: slot.bucket,
    storagePath,
    url,
    mimeType: slot.mimeType,
    width: slot.width,
    height: slot.height,
    slideIndex,
  });
}

interface MediaContext {
  slides: PublishPlanAsset[];
  /** Every selected slide, sourced or not: a carousel publishes this set or nothing. */
  selection: PublishPlanAsset[];
  ms: PublishPlanMediaSuggestion | null;
  /** A generation in flight: anything still on the record is a stale leftover. */
  generating: boolean;
  request: PublishPlanRequestMedia | null;
}

const VIDEO_FILE = /\.(mp4|mov|m4v|webm)(?:[?#]|$)/i;

/**
 * Does the suggestion hold a video (an uploaded clip, a generated reel)? Its MIME type decides;
 * without one, the file name does. A video read as a post's image went out to the image
 * endpoints: Instagram refused it (36001 "image format is not supported"), Facebook answered
 * "Invalid parameter" and TikTok photo mode failed to pull it.
 */
function suggestionIsVideo(ms: PublishPlanMediaSuggestion): boolean {
  if (ms.mimeType) return ms.mimeType.startsWith('video/');
  return [ms.assetUrl, ms.signedUrl, ms.url].some((value) => !!value && VIDEO_FILE.test(value));
}

/** The generated image a post sends: never a suggestion that holds a video. */
function generatedImage(ctx: MediaContext): PublishPlanMedia | null {
  if (!ctx.ms || ctx.generating || suggestionIsVideo(ctx.ms)) return null;
  return generatedMedia('image', ctx.ms, null);
}

/** A ready suggestion that holds a video: media the draft has, though a post cannot send it. */
function suggestedVideo(ctx: MediaContext): boolean {
  if (!ctx.ms || ctx.generating || !suggestionIsVideo(ctx.ms)) return false;
  return generatedMedia('video', ctx.ms, null) !== null;
}

type VideoPick = { media: PublishPlanMedia | null; pending: PublishPlan['mediaPending'] };

/** The one video a reel or story sends: an attached video, the rendered hyperframe, the reel record, the request. */
function pickVideo(ctx: MediaContext, isHyperframe: boolean): VideoPick {
  const attached = ctx.slides.find((asset) => asset.kind === 'video');
  if (attached) return { media: fromAsset(attached), pending: null };

  const hf = ctx.ms?.hyperframe;
  if (hf && (hf.mp4Path || hf.mp4Url || isHyperframe)) {
    if (hf.mp4Status === 'ready' && (hf.mp4Path || hf.mp4Url)) {
      return {
        media: bare('video', 'hyperframe', {
          bucket: hf.mp4Bucket ?? 'hyperframes-mp4',
          storagePath: hf.mp4Path,
          url: hf.mp4Url,
          mimeType: 'video/mp4',
        }),
        pending: null,
      };
    }
    if (isHyperframe) return { media: null, pending: 'hyperframe_rendering' };
  }

  const reel = ctx.ms?.reel;
  if (reel && !ctx.generating) {
    const path = reel.url ?? ctx.ms?.url ?? null;
    const media = generatedMedia(
      'video',
      {
        url: path,
        assetUrl: reel.signedUrl ?? ctx.ms?.assetUrl ?? null,
        signedUrl: ctx.ms?.signedUrl ?? null,
        assetBase64: null,
        bucket: reel.bucket ?? ctx.ms?.bucket ?? null,
        mimeType: reel.mimeType ?? ctx.ms?.mimeType ?? 'video/mp4',
        width: null,
        height: null,
      },
      null,
    );
    if (media) return { media: { ...media, source: 'reel' }, pending: null };
  }

  if (ctx.request?.videoUrl) {
    return { media: bare('video', 'request', { url: ctx.request.videoUrl }), pending: null };
  }
  return { media: null, pending: ctx.generating ? 'generating' : null };
}

function pickImage(ctx: MediaContext): { media: PublishPlanMedia | null; extra: number } {
  const images = ctx.slides.filter((asset) => asset.kind === 'image');
  const chosen = images.find((asset) => asset.role === 'primary') ?? images[0];
  if (chosen) return { media: fromAsset(chosen), extra: ctx.slides.length - 1 };
  const generated = generatedImage(ctx);
  if (generated) return { media: generated, extra: ctx.slides.length };
  if (ctx.request?.imageUrl) {
    return { media: bare('image', 'request', { url: ctx.request.imageUrl }), extra: 0 };
  }
  return { media: null, extra: ctx.slides.length };
}

function generatedSlides(ctx: MediaContext): PublishPlanMedia[] {
  if (!ctx.ms || ctx.generating) return [];
  return ctx.ms.assets
    .map((slide, position) => ({ slide, position }))
    .sort(
      (a, b) =>
        (a.slide.order ?? Number.POSITIVE_INFINITY) - (b.slide.order ?? Number.POSITIVE_INFINITY) ||
        a.position - b.position,
    )
    .flatMap(({ slide }, index) => {
      const kind = slide.mimeType?.startsWith('video/') ? 'video' : 'image';
      // A slide realized without its own bucket lives in the record's.
      const located = { ...slide, bucket: slide.bucket ?? ctx.ms?.bucket ?? null };
      return generatedMedia(kind, located, slide.order ?? index + 1) ?? [];
    });
}

/** A platform as people write it — messages reach the user verbatim. */
export const PUBLISH_PLATFORM_LABELS: Readonly<Record<PublishPlatform, string>> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  x: 'X',
};

const label = (platform: PublishPlatform): string => PUBLISH_PLATFORM_LABELS[platform];

/**
 * A format as people write it, on that platform: LinkedIn calls a reel a video post, and what
 * we publish there as a carousel is a multi-image post (LinkedIn's own "carousel" is a PDF
 * document, which the publisher does not send).
 */
export function publishFormatLabel(platform: PublishPlatform, format: PublishFormat): string {
  if (format === 'REEL' && platform === 'linkedin') return 'video post';
  if (format === 'CAROUSEL' && platform === 'linkedin') return 'multi-image post';
  if (format === 'REEL' && platform === 'youtube') return 'Short';
  if (format === 'REEL' && (platform === 'facebook' || platform === 'x' || platform === 'tiktok'))
    return 'video';
  return { POST: 'post', REEL: 'Reel', CAROUSEL: 'carousel', STORY: 'Story' }[format];
}

// Closest substitute first: a video idea stays video, a multi-image idea stays multi-image.
const FORMAT_SUBSTITUTES: Readonly<Record<PublishFormat, readonly PublishFormat[]>> = {
  STORY: ['REEL', 'POST', 'CAROUSEL'],
  REEL: ['STORY', 'POST', 'CAROUSEL'],
  CAROUSEL: ['POST', 'REEL', 'STORY'],
  POST: ['CAROUSEL', 'REEL', 'STORY'],
};

/** `format` when `platform` publishes it, else the nearest format it does publish. */
export function nearestSupportedFormat(
  platform: PublishPlatform,
  format: PublishFormat,
): PublishFormat {
  if (supportsFormat(platform, format)) return format;
  return (
    FORMAT_SUBSTITUTES[format].find((candidate) => supportsFormat(platform, candidate)) ?? 'REEL'
  );
}

/**
 * The one sentence for an unsupported platform+format pair, with what to do instead:
 * "LinkedIn doesn't publish Stories. Use a post, carousel or video post instead."
 */
export function unsupportedFormatMessage(platform: PublishPlatform, format: PublishFormat): string {
  const alternatives = publishFormatSchema.options
    .filter((candidate) => supportsFormat(platform, candidate))
    .map((candidate) => publishFormatLabel(platform, candidate));
  const list =
    alternatives.length > 1
      ? `${alternatives.slice(0, -1).join(', ')} or ${alternatives[alternatives.length - 1]}`
      : (alternatives[0] ?? 'another format');
  const article = /^[aeiou]/i.test(list) ? 'an' : 'a';
  const noun = publishFormatLabel(platform, format);
  const plural = noun === 'Story' ? 'Stories' : `${noun}s`;
  return `${label(platform)} doesn't publish ${plural}. Use ${article} ${list} instead.`;
}

// LinkedIn has neither shape under that name, and an agent that did not know it told users a
// LinkedIn reel or carousel could not be made. Both publish; these say what goes out instead.
const LINKEDIN_FORMAT_NOTICES: Partial<Record<PublishFormat, string>> = {
  REEL: 'LinkedIn has no Reels: this one publishes as a native LinkedIn video post.',
  CAROUSEL:
    'LinkedIn publishes this carousel as a multi-image post; a PDF document carousel is not supported.',
};

/**
 * What the user needs to hear about `format` on `platform`, or null: why it cannot publish
 * and what to use instead, or what a format LinkedIn names differently publishes as.
 */
export function publishFormatNotice(
  platform: PublishPlatform,
  format: PublishFormat,
): string | null {
  if (!supportsFormat(platform, format)) return unsupportedFormatMessage(platform, format);
  return platform === 'linkedin' ? (LINKEDIN_FORMAT_NOTICES[format] ?? null) : null;
}

/**
 * How an account is named to a person — never a UUID. A Facebook Page reads as its name.
 * Some providers store the handle with its '@' (YouTube's `@channel`), so one is stripped.
 */
export function publishAccountLabel(account: {
  handle: string | null;
  displayName: string | null;
}): string {
  const handle = account.handle?.replace(/^@/, '') || null;
  if (handle && handle !== account.displayName && account.handle !== account.displayName) {
    return `@${handle}`;
  }
  return account.displayName ?? handle ?? 'an unnamed account';
}

/** The one caption-too-long sentence: the writer, the verdict and the gate all say this. */
export function captionTooLongMessage(
  platform: PublishPlatform,
  maxLength: number,
  length: number,
): string {
  return `${label(platform)} captions are at most ${maxLength} characters, hashtags included — this one is ${length}`;
}

function choiceList(accounts: ReadonlyArray<PublishPlanAccountCandidate>): string {
  return accounts.map(publishAccountLabel).join(', ');
}

/**
 * The account a publish addresses: EXACTLY the draft's stamp, when it is one of the brand's
 * connected candidates for the platform. Nothing else is an answer — not a request's choice, not
 * the brand's only account (that is stamped at creation, never swapped in at publish), not a bare
 * platform id that cannot be checked. Every other case blocks with a message naming the accounts.
 */
export function resolvePublishPlanAccount(
  input: PublishPlanAccountInput,
  platform?: PublishPlatform,
): PublishPlanAccount {
  const name = platform ? label(platform) : 'this platform';
  const stamp = realAccountId(input.boundAccountId);
  const accounts = input.accounts;
  const usable = (accounts ?? []).filter((candidate) => !candidate.needsReauth);
  const base = {
    id: stamp,
    handle: null,
    displayName: null,
    avatarUrl: null,
    candidateCount: accounts?.length ?? null,
  };
  const choose =
    usable.length > 0
      ? `choose one of: ${choiceList(usable)}`
      : accounts && accounts.length > 0
        ? `reconnect ${name} first (${choiceList(accounts)} ${accounts.length === 1 ? 'needs' : 'need'} reconnecting)`
        : `connect ${name} first`;

  if (!stamp) {
    return {
      ...base,
      status: 'missing',
      // Unloaded candidates say nothing about what is connected, so the advice cannot be "connect".
      message: !accounts
        ? `Choose which ${name} account this draft posts to`
        : usable.length > 0
          ? `Choose which ${name} account this posts to: ${choiceList(usable)}`
          : `No ${name} account is chosen — ${choose}`,
    };
  }
  if (!accounts) return { ...base, status: 'resolved', message: null };

  const found = findStampedCandidate(accounts, stamp);
  if (!found) {
    return {
      ...base,
      status: 'foreign',
      message: `This draft is set to post to an account that is not one of this brand's connected ${name} accounts — ${choose}`,
    };
  }
  const { candidate } = found;
  const described = {
    ...base,
    handle: candidate.handle,
    displayName: candidate.displayName,
    avatarUrl: candidate.avatarUrl,
  };
  if (found.needsReauth) {
    return {
      ...described,
      status: 'needs_reauth',
      message: `${publishAccountLabel(candidate)} must be reconnected before it can post — reconnect ${name} in Settings${usable.length > 0 ? `, or ${choose}` : ''}`,
    };
  }
  return { ...described, status: 'resolved', message: null };
}

/** The generator's placeholder when it degraded the format; it names nothing, so it blocks nothing. */
const NEUTRAL_FORMAT_SPELLINGS = new Set(['', 'text']);

export type DraftPlacement =
  /** Every key that names a format names this one. */
  | { kind: 'format'; format: PublishFormat; isHyperframe: boolean }
  /**
   * The keys name different formats (distinct, freshest first), or an unreadable word sits beside
   * a real one; `format` is the freshest named.
   */
  | {
      kind: 'conflict';
      formats: PublishFormat[];
      unreadable: string[];
      format: PublishFormat;
      isHyperframe: boolean;
    }
  /** Nothing names a format, but a key holds a word we cannot read ("estado", a typo). */
  | { kind: 'unknown'; spelling: string }
  /** No key names anything: the media decides. */
  | { kind: 'blank' };

/**
 * The draft's placement across every format key (`draftFormatCandidates`, freshest first). Each
 * spelling goes through `matchPublishFormat`, so "reel", "video" and "HyperFrame" agree; a Story
 * in one key and a Post in another is a conflict for the user to settle, never the fresher key's
 * guess. So is a word naming no format beside one that does: which was the latest choice is
 * unprovable. `'Text'` and blanks name nothing and count for nothing.
 */
export function resolvePlacement(
  formats: ReadonlyArray<string | null | undefined>,
): DraftPlacement {
  const named = formats.flatMap((candidate) => {
    const format = matchPublishFormat(candidate);
    return format ? [{ format, candidate: candidate ?? '' }] : [];
  });
  // A spelling that names no format we know could be a story: never let it fall to the feed.
  const unreadable = [
    ...new Set(
      formats.flatMap((candidate) =>
        candidate &&
        !matchPublishFormat(candidate) &&
        !NEUTRAL_FORMAT_SPELLINGS.has(normalizeFormatSpelling(candidate))
          ? [candidate.trim()]
          : [],
      ),
    ),
  ];
  const [first] = named;
  if (first) {
    const distinct = [...new Set(named.map((entry) => entry.format))];
    const isHyperframe = first.candidate.toLowerCase().includes('hyperframe');
    return distinct.length > 1 || unreadable.length > 0
      ? { kind: 'conflict', formats: distinct, unreadable, format: first.format, isHyperframe }
      : { kind: 'format', format: first.format, isHyperframe };
  }
  return unreadable[0] ? { kind: 'unknown', spelling: unreadable[0] } : { kind: 'blank' };
}

/**
 * The format a draft that names none publishes as: what its media can publish as, by the attach
 * shaper's own rule (one video → reel, several items → carousel, otherwise a post). The user's
 * selection first, then the generated video, then the generated slides.
 */
function formatFromMedia(ctx: MediaContext): PublishFormat {
  if (ctx.selection.length > 0) return publishFormatForAssetKinds(ctx.selection.map((a) => a.kind));
  if (pickVideo(ctx, false).media) return 'REEL';
  return publishFormatForAssetKinds(generatedSlides(ctx).map((slide) => slide.kind));
}

function resolveFormat(
  formats: ReadonlyArray<string | null | undefined>,
  ctx: MediaContext,
): {
  format: PublishFormat;
  isHyperframe: boolean;
  unresolved: string | null;
  conflict: PublishPlan['formatConflict'];
} {
  const placement = resolvePlacement(formats);
  switch (placement.kind) {
    case 'format':
      return { ...placement, unresolved: null, conflict: null };
    case 'conflict': {
      const { formats: named, unreadable, ...resolved } = placement;
      return { ...resolved, unresolved: null, conflict: { formats: named, unreadable } };
    }
    case 'unknown':
      return {
        format: 'POST',
        isHyperframe: false,
        unresolved: placement.spelling,
        conflict: null,
      };
    case 'blank':
      return {
        format: formatFromMedia(ctx),
        isHyperframe: false,
        unresolved: null,
        conflict: null,
      };
  }
}

/** What to tell the user when a post has generative media and its platform takes no label from us. */
function aiLabelUnavailable(platform: PublishPlatform): string {
  return platform === 'linkedin'
    ? 'LinkedIn takes no AI label from other apps — it shows its own mark when the file carries content credentials'
    : `${label(platform)} takes no AI label from other apps on this format — turn on its AI-generated label in the ${label(platform)} app after it posts`;
}

/** Exactly what `input.platform` will receive for `input.draft`. Pure. */
export function resolvePublishPlan(input: PublishPlanInput): PublishPlan {
  const { draft, platform } = input;
  const capability = PLATFORM_CAPABILITIES[platform];
  const notices: PublishPlanNotice[] = [];
  const ms = draft.mediaSuggestion;
  const ctx: MediaContext = {
    slides: orderedSlides(draft.publishingAssets),
    selection: orderedSelection(draft.publishingAssets),
    ms,
    generating: ms?.mediaStatus === 'generating' || ms?.mediaStatus === 'pending',
    request: input.requestMedia ?? null,
  };
  const { format, isHyperframe, unresolved, conflict } = resolveFormat(draft.formats, ctx);

  // ── media ──
  let media: PublishPlanMedia[] = [];
  let mediaPending: PublishPlan['mediaPending'] = null;
  let formatChoice: PublishFormatChoice | null = null;
  let verb: PublishPlanVerb;
  if (format === 'REEL') {
    verb = 'reel';
    const pick = pickVideo(ctx, isHyperframe);
    media = pick.media ? [pick.media] : [];
    mediaPending = pick.pending;
  } else if (format === 'STORY') {
    verb = 'story';
    const video = pickVideo(ctx, isHyperframe);
    const image = video.media ? null : pickImage(ctx).media;
    media = video.media ? [video.media] : image ? [image] : [];
    mediaPending = media.length ? null : video.pending;
  } else if (format === 'CAROUSEL') {
    verb = 'carousel';
    const { min } = capability.carousel;
    const attached = ctx.selection.map(fromAsset);
    const generated = generatedSlides(ctx);
    const requested = (ctx.request?.items ?? []).flatMap((item) =>
      item.videoUrl
        ? [bare('video', 'request', { url: item.videoUrl })]
        : item.imageUrl
          ? [bare('image', 'request', { url: item.imageUrl })]
          : [],
    );
    // The user's selection wins even below the minimum: a reduced selection is published as
    // chosen or refused, never refilled from the generated slides (Airtable 396).
    if (attached.length > 0) {
      media = attached;
    } else if (generated.length >= min) {
      media = generated;
    } else if (requested.length > 0) {
      media = requested;
    } else {
      media = generated;
    }
    if (media.length === 0 && ctx.generating) mediaPending = 'generating';
  } else {
    const pick = pickImage(ctx);
    media = pick.media ? [pick.media] : [];
    if (pick.media && pick.extra > 0) {
      notices.push({
        code: 'media_not_sent',
        message: `A post sends one image — ${pick.extra} more attached ${pick.extra === 1 ? 'item is' : 'items are'} not posted. Switch to Carousel to post them all`,
        target: 'media',
      });
    }
    if (!pick.media && ctx.generating) mediaPending = 'generating';
    // Text only when the draft never had media. A video on a POST is a format to fix; an image
    // that failed to generate, or a selected item that lost its file, is a post missing its
    // image. Each is refused as `media_missing`, never sent as the caption alone.
    const hasVideo =
      ctx.selection.some((asset) => asset.kind === 'video') ||
      !!pickVideo(ctx, isHyperframe).media ||
      suggestedVideo(ctx);
    const nothingAttached = !pick.media && ctx.selection.length === 0 && !hasVideo;
    const mediaLost = ms?.mediaStatus === 'failed';
    verb = nothingAttached && !mediaLost && !mediaPending && capability.textPost ? 'text' : 'post';
    // The only media is a video: the person chooses, nothing converts it.
    if (!pick.media && !mediaPending && hasVideo) {
      formatChoice = {
        reason: 'video_only_post',
        options: supportsFormat(platform, 'REEL')
          ? ['publish_as_reel', 'replace_media']
          : ['replace_media'],
      };
    }
  }

  // An Instagram image outside 4:5 … 1.91:1 is no longer a notice: it blocks
  // (`checkPublishability` → `media_aspect_out_of_range`), so it never reaches Instagram.

  // ── caption ──
  // A YouTube draft's description is what goes out as its text; the caption stands in for it
  // only when the draft has none (every draft written before `copy.description` existed).
  const youtubeDescription = platform === 'youtube' ? draft.youtubeDescription : null;
  const assembled = assemblePlatformCaption(
    platform,
    youtubeDescription ?? draft.caption,
    draft.hashtags,
  );
  let text: string | null = assembled.text || null;
  if (verb === 'story') {
    if (text) {
      notices.push({
        code: 'caption_not_sent',
        message: 'A story has no caption — this text is not posted',
        target: 'caption',
      });
    }
    text = null;
  } else {
    if (assembled.droppedHashtags.length > 0) {
      notices.push({
        code: 'hashtags_dropped',
        message: `${assembled.droppedHashtags.length} hashtag${assembled.droppedHashtags.length === 1 ? ' is' : 's are'} not posted (${label(platform)} keeps ${assembled.hashtagLimit} within ${assembled.limit} characters): ${assembled.droppedHashtags.join(' ')}`,
        target: 'caption',
      });
    }
  }

  // ── options and cover ──
  const saved = savedPublishOptions(draft.savedPublishOptions, platform);
  const options: PublishOptions | undefined =
    input.publishOptions && saved?.audio
      ? { ...input.publishOptions, audio: saved.audio }
      : (input.publishOptions ?? saved);
  const unsupportedOptions = unsupportedPublishOptions(platform, format, options);
  const malformedAudio =
    'audio' in asRecord(asRecord(draft.savedPublishOptions)[platform]) && !saved?.audio;
  if (
    (malformedAudio ||
      (options?.audio && options.audio.accountId !== input.account.boundAccountId)) &&
    !unsupportedOptions.includes('audio')
  )
    unsupportedOptions.push('audio');
  const isReel = verb === 'reel';
  const chosen = isReel ? options?.thumbnail : undefined;
  let cover: PublishPlanCover | null = null;
  if (chosen && !unsupportedOptions.includes('thumbnail')) {
    cover =
      'url' in chosen
        ? { source: 'chosen_url', url: chosen.url, bucket: null, storagePath: null, offsetMs: null }
        : {
            source: 'chosen_frame',
            url: null,
            bucket: null,
            storagePath: null,
            offsetMs: chosen.offsetMs,
          };
  } else if (isReel && platform === 'instagram') {
    // Only Instagram takes a derived cover; TikTok sends a chosen one or none.
    const hf = ms?.hyperframe;
    const coverAsset = draft.publishingAssets.find(
      (asset) => asset.role === 'cover' && asset.kind === 'image',
    );
    if (hf?.coverPath) {
      cover = {
        source: 'hyperframe',
        url: hf.coverImageUrl,
        bucket: hf.bucket,
        storagePath: hf.coverPath,
        offsetMs: null,
      };
    } else if (coverAsset) {
      cover = {
        source: 'publishing_asset',
        url: coverAsset.storageUrl,
        bucket: coverAsset.bucket,
        storagePath: coverAsset.storagePath,
        offsetMs: null,
      };
    } else if (ctx.request?.coverUrl) {
      cover = {
        source: 'request',
        url: ctx.request.coverUrl,
        bucket: null,
        storagePath: null,
        offsetMs: null,
      };
    }
  }
  if (isReel && !cover && media.length > 0) {
    notices.push({
      code: 'cover_platform_default',
      message: `${label(platform)} picks the cover frame — the poster shown here is not sent`,
      target: 'cover',
    });
  }

  // Media a person uploaded onto the generation record is theirs, not a pipeline's.
  const generatedSources = new Set(['generated', 'reel', 'hyperframe', 'inline']);
  const mediaGenerated =
    input.mediaGenerated ??
    (draft.mediaSuggestion?.mediaStatus !== 'user_supplied' &&
      media.some((item) => generatedSources.has(item.source)));
  const needsAiLabel = verb !== 'text' && (options?.aiGenerated === true || mediaGenerated);
  const canLabelAi = verb !== 'text' && supportsAiLabel(platform, format);
  const aiGenerated = canLabelAi ? needsAiLabel : null;
  if (needsAiLabel) {
    notices.push(
      canLabelAi
        ? {
            code: 'ai_label_added',
            message: `${label(platform)} will show this post as AI-generated`,
            target: 'options',
          }
        : {
            code: 'ai_label_unavailable',
            message: aiLabelUnavailable(platform),
            target: 'options',
          },
    );
  }

  const youtube =
    platform === 'youtube'
      ? {
          // The draft's own title, cleaned and cut like a derived one; the caption's first line
          // only when it has none.
          title: draft.youtubeTitle
            ? youtubeTitleFromCaption(draft.youtubeTitle)
            : youtubeTitleFromCaption((youtubeDescription ? draft.caption : text) ?? ''),
          privacyStatus: 'public' as const,
          selfDeclaredMadeForKids: false as const,
        }
      : null;
  const tiktok =
    platform === 'tiktok'
      ? {
          privacyLevel: isReel ? null : ('PUBLIC_TO_EVERYONE' as const),
          isBrandOrganic: options?.promotional ?? captionLooksPromotional(text ?? ''),
          isBrandedContent: false as const,
        }
      : null;
  if (youtube) {
    notices.push({
      code: 'platform_defaults',
      message: `Posts to YouTube as public, not made for kids${youtube.title ? `, titled "${youtube.title}"` : ''}`,
      target: 'options',
    });
  }
  if (tiktok) {
    notices.push({
      code: 'platform_defaults',
      message: tiktok.isBrandOrganic
        ? 'Posts to TikTok publicly, labelled as promotional content (your brand)'
        : 'Posts to TikTok publicly, not labelled as promotional content',
      target: 'options',
    });
  }

  return {
    draftId: draft.id,
    platform,
    format,
    verb,
    account: resolvePublishPlanAccount(input.account, platform),
    caption: {
      text,
      body: assembled.body,
      keptHashtags: verb === 'story' ? [] : assembled.keptHashtags,
      droppedHashtags: verb === 'story' ? [] : assembled.droppedHashtags,
      truncated: verb !== 'story' && assembled.truncated,
      truncatedAt: verb === 'story' ? null : assembled.truncatedAt,
      limit: assembled.limit,
      hashtagLimit: assembled.hashtagLimit,
      length: text?.length ?? 0,
    },
    media,
    mediaPending,
    cover,
    options: {
      ...(options?.audio ? { audio: options.audio } : {}),
      firstComment: unsupportedOptions.includes('firstComment')
        ? null
        : (options?.firstComment ?? null),
      trial: isReel && !unsupportedOptions.includes('trial') ? (options?.trial ?? null) : null,
      shareToFeed:
        isReel && capability.publishOptions.shareToFeed ? (options?.shareToFeed ?? true) : null,
      aiGenerated,
      // The generator writes `alt` for the image it made; a user's own image never inherits it.
      // TikTok's photo API has no alt-text field; every other image post sends it.
      altText:
        verb === 'post' && platform !== 'tiktok' && media[0]?.source === 'generated'
          ? (ms?.alt ?? null)
          : null,
      youtube,
      tiktok,
    },
    mediaGenerated: verb !== 'text' && mediaGenerated,
    notices,
    unsupportedOptions,
    unresolvedFormat: unresolved,
    formatConflict: conflict,
    formatChoice,
  };
}

// ── Instagram aspect ratio ────────────────────────────────────────────────────

const COMMON_RATIOS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [4, 5],
  [5, 4],
  [3, 4],
  [4, 3],
  [2, 3],
  [3, 2],
  [9, 16],
  [16, 9],
  [1, 2],
  [2, 1],
  [3, 1],
  [1, 3],
];

/**
 * An image's proportion as people say it: "9:16", "16:9", "8:3"; the pixel size when no short
 * ratio is within 2 % ("701×1499").
 */
export function aspectRatioLabel(width: number, height: number): string {
  const ratio = width / height;
  const common = COMMON_RATIOS.find(([w, h]) => Math.abs(ratio / (w / h) - 1) <= 0.02);
  if (common) return `${common[0]}:${common[1]}`;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(Math.round(width), Math.round(height)) || 1;
  const [w, h] = [Math.round(width) / divisor, Math.round(height) / divisor];
  return w <= 32 && h <= 32 ? `${w}:${h}` : `${Math.round(width)}×${Math.round(height)}`;
}

export interface InstagramAspectIssue {
  /** 1-based position in what the post sends (a carousel slide; 1 for a single image). */
  position: number;
  width: number;
  height: number;
  /** `aspectRatioLabel` of the image: "9:16". */
  ratio: string;
  min: typeof INSTAGRAM_FEED_ASPECT.minLabel;
  max: typeof INSTAGRAM_FEED_ASPECT.maxLabel;
}

/** Is this width × height outside what Instagram's feed takes? Unknown sizes are not judged. */
export function instagramFeedAspectOutOfRange(
  width: number | null | undefined,
  height: number | null | undefined,
): boolean {
  if (!width || !height) return false;
  const ratio = width / height;
  return ratio < INSTAGRAM_FEED_ASPECT.min || ratio > INSTAGRAM_FEED_ASPECT.max;
}

/**
 * The first image an Instagram feed post or carousel sends outside 4:5 … 1.91:1, or null. Only
 * sizes the plan knows are judged; the backend measures an unsized image before it sends it.
 */
export function instagramAspectIssue(
  plan: Pick<PublishPlan, 'platform' | 'verb' | 'media'>,
): InstagramAspectIssue | null {
  if (plan.platform !== 'instagram' || (plan.verb !== 'post' && plan.verb !== 'carousel'))
    return null;
  const index = plan.media.findIndex(
    (item) => item.kind === 'image' && instagramFeedAspectOutOfRange(item.width, item.height),
  );
  const item = plan.media[index];
  if (!item?.width || !item.height) return null;
  return {
    position: index + 1,
    width: item.width,
    height: item.height,
    ratio: aspectRatioLabel(item.width, item.height),
    min: INSTAGRAM_FEED_ASPECT.minLabel,
    max: INSTAGRAM_FEED_ASPECT.maxLabel,
  };
}

/** The blocker sentence for an image outside Instagram's range; `ratio` when it is known. */
export function instagramAspectMessage(issue: {
  ratio: string | null;
  position?: number;
  slides?: number;
}): string {
  const which =
    issue.slides && issue.slides > 1 && issue.position ? `slide ${issue.position}` : 'this image';
  const measured = issue.ratio ? ` (${issue.ratio})` : '';
  return `Instagram does not take the proportion of ${which}${measured}: use one between ${INSTAGRAM_FEED_ASPECT.minLabel} (portrait) and ${INSTAGRAM_FEED_ASPECT.maxLabel} (landscape). Change the image; it does not post until you do`;
}

/** The blocker sentence for a post whose only media is a video. */
export function formatChoiceMessage(platform: PublishPlatform): string {
  const reel = publishFormatLabel(platform, 'REEL');
  return supportsFormat(platform, 'REEL')
    ? `This post's only media is a video: ${label(platform)} publishes it as a ${reel}. Choose how to go on — publish it as a ${reel}, or change the file; it does not post until you decide`
    : `This post's only media is a video, and a ${label(platform)} post needs an image. Change the file; it does not post until you do`;
}

// ── Gate ──────────────────────────────────────────────────────────────────────

/**
 * The caption the plan was built from — body + every tag under the count cap — before the length
 * clamp. Kept + dropped is the whole tag list in order: the clamp only ever drops a tail.
 */
function unclampedCaptionLength(caption: PublishPlan['caption']): number {
  return assembleCaption(caption.body, [...caption.keptHashtags, ...caption.droppedHashtags], {
    maxLength: Number.POSITIVE_INFINITY,
    maxHashtags: caption.hashtagLimit,
  }).text.length;
}

/**
 * Can this plan publish? The planner's readiness gate and the backend's approve, publish and
 * scheduler gates all ask this one function. The backend adds its own content-review rules
 * (quality, slide copy, unsourced claims) on top; it never re-derives these.
 */
export function checkPublishability(plan: PublishPlan): PublishPlanVerdict {
  const blockers: PublishPlanIssue[] = [];
  const platform = label(plan.platform);

  if (plan.unresolvedFormat) {
    blockers.push({
      reason: 'unsupported_format',
      message: `"${plan.unresolvedFormat}" is not a format we can publish. Pick Story, Reel, Carousel or Post, then publish`,
      fix: 'format',
    });
  }

  if (plan.formatConflict) {
    const named = [
      ...plan.formatConflict.formats.map((format) => publishFormatLabel(plan.platform, format)),
      ...plan.formatConflict.unreadable.map((word) => `"${word}"`),
    ];
    blockers.push({
      reason: 'unsupported_format',
      message: `This draft is saved as both ${named.join(' and ')}. It needs a Story or Post choice before it can publish`,
      fix: 'format',
    });
  }

  if (!supportsFormat(plan.platform, plan.format)) {
    blockers.push({
      reason: 'unsupported_format',
      message: unsupportedFormatMessage(plan.platform, plan.format),
      fix: 'format',
    });
  }

  if (plan.unsupportedOptions.length > 0) {
    blockers.push({
      reason: 'unsupported_format',
      message: `${plan.unsupportedOptions.join(' and ')} cannot be set on a ${platform} ${plan.format.toLowerCase()}`,
      fix: 'options',
    });
  }

  const count = plan.media.length;
  if (plan.mediaPending === 'hyperframe_rendering') {
    blockers.push({
      reason: 'hyperframe_mp4_not_ready',
      message: 'Hyperframe video is still rendering — it will be publishable once its MP4 is ready',
      fix: 'media',
    });
  } else if (plan.mediaPending === 'generating') {
    blockers.push({
      reason: 'media_missing',
      // 'pending' (planned, not yet made) and 'generating' (in flight) both land here.
      message: "This post's media is not made yet — generate it, or attach your own, to publish",
      fix: 'media',
    });
  } else if (plan.verb === 'reel' && count === 0) {
    blockers.push({
      reason: 'media_missing',
      message:
        plan.platform === 'youtube'
          ? 'YouTube publishes video only — attach a video'
          : 'This reel has no video yet — its images cannot publish as a reel',
      fix: 'media',
    });
  } else if (plan.verb === 'story' && count === 0) {
    blockers.push({
      reason: 'media_missing',
      message: `${platform}: no image or video attached to this story`,
      fix: 'media',
    });
  } else if (plan.verb === 'post' && count === 0 && plan.formatChoice) {
    blockers.push({
      reason: 'format_choice_needed',
      message: formatChoiceMessage(plan.platform),
      fix: 'format',
    });
  } else if (plan.verb === 'post' && count === 0) {
    blockers.push({
      reason: 'media_missing',
      message: `${platform}: no image attached — attach one, or choose another format`,
      fix: 'media',
    });
  } else if (plan.verb === 'carousel') {
    const { min, max, videoSlides } = PLATFORM_CAPABILITIES[plan.platform].carousel;
    // Over the limit is refused, never cut: publishing a subset is not what the user chose
    // (Airtable 397/400).
    if (plan.media.some((item) => !item.url && !item.storagePath)) {
      blockers.push({
        reason: 'media_missing',
        message:
          'Every selected carousel item needs a media source. Reattach or remove the missing items before publishing.',
        fix: 'media',
      });
    }
    if (count > max) {
      blockers.push({
        reason: 'unsupported_format',
        message: `Carousel has ${count} selected items; ${platform} supports at most ${max}. Remove items before publishing.`,
        fix: 'media',
      });
    }
    if (count < min) {
      blockers.push({
        reason: 'media_missing',
        message: `${platform}: a carousel needs at least ${min} slides before it can be published — this draft has ${count}`,
        fix: 'media',
      });
    }
    const videoAt = plan.media.findIndex((item) => item.kind === 'video');
    if (!videoSlides && videoAt >= 0) {
      blockers.push({
        reason: 'unsupported_format',
        message: `${platform} carousels take images only — slide ${videoAt + 1} is a video`,
        fix: 'media',
      });
    }
  }

  const aspect = instagramAspectIssue(plan);
  if (aspect) {
    blockers.push({
      reason: 'media_aspect_out_of_range',
      message: instagramAspectMessage({
        ratio: aspect.ratio,
        position: aspect.position,
        slides: plan.verb === 'carousel' ? count : 1,
      }),
      fix: 'media',
    });
  }

  if (!plan.caption.text && plan.verb !== 'story') {
    blockers.push({
      reason: 'caption_missing',
      message: 'This draft has no caption — add copy before publishing',
      fix: 'caption',
    });
  }

  // Refused, never cut: a caption the clamp would shorten is not the one the user approved.
  if (plan.caption.truncated) {
    blockers.push({
      reason: 'caption_too_long',
      message: captionTooLongMessage(
        plan.platform,
        plan.caption.limit,
        unclampedCaptionLength(plan.caption),
      ),
      fix: 'caption',
    });
  }

  if (plan.account.status !== 'resolved') {
    blockers.push({
      reason: 'account_missing',
      message: plan.account.message ?? `Choose a ${platform} account to publish this draft`,
      fix: 'account',
    });
  }

  return { publishable: blockers.length === 0, blockers, warnings: [] };
}

// ── Dry run ───────────────────────────────────────────────────────────────────

/** One provider request the publisher would make, captured without sending it. */
export const publishWireRequestSchema = z.object({
  method: z.string(),
  url: z.string(),
  /** Credentials removed. Some requests carry content here — a Facebook reel's video is `file_url`. */
  headers: z.record(z.string(), z.string()),
  body: z.unknown(),
});
export type PublishWireRequest = z.infer<typeof publishWireRequestSchema>;

/** GET /api/organic/calendar/drafts/:id/publish-plan */
export const publishPlanDryRunResponseSchema = z.object({
  plan: publishPlanSchema,
  publishable: z.boolean(),
  /** The plan gate plus the backend's content-review rules. */
  blockers: z.array(publishPlanIssueSchema.extend({ reason: z.string() })),
  warnings: z.array(publishPlanIssueSchema.extend({ reason: z.string() })),
  /** The brand's candidates for the plan's platform — feed both back to resolve locally. */
  accounts: z.array(publishAccountCandidateSchema),
  /** The draft's one stamp, `platform_account_id`. */
  boundAccountId: z.string().nullable(),
  /** The exact provider requests, in order. Null unless asked for (`?wire=1`) or when the plan is blocked. */
  wire: z.array(publishWireRequestSchema).nullable(),
});
export type PublishPlanDryRunResponse = z.infer<typeof publishPlanDryRunResponseSchema>;
