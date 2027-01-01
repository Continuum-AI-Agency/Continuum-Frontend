import { z } from 'zod';
import { UNCONFIRMED_PUBLISH_MARKER } from './delivery-check';
import { PUBLISH_PLATFORM_LABELS } from './publish-plan';
import {
  type PublishErrorCode,
  publishFailureNoticeSchema,
  publishPlatformSchema,
} from './publishing';

/**
 * Cause → button: what a post that did not go out says, and the one action that fixes it. The
 * planner (Frontend) and Live's `publish-failed-alert` (Backend) both read a failed draft through
 * this module, so the two surfaces always name the same cause and offer the same button.
 *
 * The Backend's own reading (`content_json.publishFailure`) wins. A row written before it existed
 * is read from `publishError` and its code, as the planner always did.
 */
export const PLANNER_FAILURE_KINDS = [
  'meta_permission',
  'connection_expired',
  'account_missing',
  'account_changed',
  'review_changed',
  'rate_limited',
  'media',
  'not_ready',
  'credits',
  'trashed',
  'superseded',
  'tiktok_format',
  'linkedin_ads_only',
  'unknown',
  // The send ended without saying whether the post landed.
  'unconfirmed',
  // The post's only media is a video: the person picks Reel or another file.
  'format_choice',
  // An Instagram image outside 4:5 to 1.91:1.
  'aspect_ratio',
  // The platform failed on its own side (retried until it gave up, or refused without a reason).
  'platform_error',
] as const;
export const plannerFailureKindSchema = z.enum(PLANNER_FAILURE_KINDS);
export type PlannerFailureKind = z.infer<typeof plannerFailureKindSchema>;

/**
 * The kinds the free-text reading names: everything but the planner's own three, and
 * `platform_error`, which only the Backend's notice names.
 */
export type PublishFailureReadingKind = Exclude<
  PlannerFailureKind,
  'unconfirmed' | 'format_choice' | 'aspect_ratio' | 'platform_error'
>;

export const PLANNER_FAILURE_ACTIONS = [
  'reconnect',
  'reconnect_facebook',
  'integrations',
  'reschedule',
  'edit',
  'check_account',
  'choose_format',
  'replace_media',
  'support',
] as const;
export const plannerFailureActionSchema = z.enum(PLANNER_FAILURE_ACTIONS);
export type PlannerFailureAction = z.infer<typeof plannerFailureActionSchema>;

/**
 * `error`: the platform refused it (red, «Error al publicar»).
 * `unconfirmed`: it may be live; check before anything else (amber, «Sin confirmar»).
 * `prepublish`: nothing was sent; a decision is missing (amber, «Antes de publicar»).
 */
export const plannerFailureToneSchema = z.enum(['error', 'unconfirmed', 'prepublish']);
export type PlannerFailureTone = z.infer<typeof plannerFailureToneSchema>;

export const plannerFailureSchema = z.object({
  kind: plannerFailureKindSchema,
  action: plannerFailureActionSchema.nullable(),
  tone: plannerFailureToneSchema,
  platform: z.string().min(1),
  /** The Backend's sentence for this failure, in the brand's language, when it wrote one. */
  storedReason: z.object({ text: z.string(), locale: z.enum(['es', 'en']) }).nullable(),
});
export type PlannerFailure = z.infer<typeof plannerFailureSchema>;

export const PLANNER_FAILURE_ACTION_BY_KIND: Record<
  PlannerFailureKind,
  PlannerFailureAction | null
> = {
  meta_permission: 'reconnect_facebook',
  connection_expired: 'reconnect',
  account_missing: 'integrations',
  account_changed: 'edit',
  review_changed: 'edit',
  rate_limited: 'reschedule',
  media: 'edit',
  aspect_ratio: 'replace_media',
  not_ready: 'edit',
  format_choice: 'choose_format',
  unconfirmed: 'check_account',
  // The credits toast carries the brand's own billing link; there is nothing to fix on the post.
  credits: null,
  trashed: null,
  superseded: null,
  // TikTok refused the file: change it.
  tiktok_format: 'edit',
  linkedin_ads_only: 'integrations',
  unknown: 'support',
  // Nothing on the post to fix: try another time.
  platform_error: 'reschedule',
};

export function plannerFailureTone(kind: PlannerFailureKind): PlannerFailureTone {
  if (kind === 'unconfirmed') return 'unconfirmed';
  return kind === 'format_choice' || kind === 'aspect_ratio' ? 'prepublish' : 'error';
}

const META_PERMISSION =
  /\(#(10|200)\)|"code"\s*:\s*(10|200)\b|does not have permission|missing permission|pages_manage_posts|instagram_content_publish|pages_read_engagement|facebook button/i;
const META_TOKEN_EXPIRED =
  /\(#190\)|"code"\s*:\s*190\b|error validating access token|session has expired|token[^.]{0,40}(expired|revoked|invalid)/i;
// The Backend's own "PLEASE RECONNECT" covers both: read after the permission markers it carries.
const RECONNECT = /please reconnect|connection[^.]{0,40}(expired|was revoked)/i;
const RATE_LIMITED = /\(#(4|17|32|613)\)|rate[- ]limit|too many requests|request limit reached/i;
const TIKTOK_FORMAT = /file_format_check_failed/i;
const LINKEDIN_ADS_ONLY = /ads?[- ]only|ad account|w_organization_social/i;
const META_PLATFORMS = new Set(['instagram', 'facebook']);

/** Codes that already say what happened, whatever text came with them. */
const READING_KIND_BY_CODE: Partial<Record<PublishErrorCode, PublishFailureReadingKind>> = {
  token_expired: 'connection_expired',
  account_missing: 'account_missing',
  account_mismatch: 'account_changed',
  confirmation_required: 'review_changed',
  confirmation_stale: 'review_changed',
  not_approved: 'review_changed',
  rate_limited: 'rate_limited',
  media_processing_error: 'media',
  media_staging_failed: 'media',
  media_upload_failed: 'media',
  media_missing: 'media',
  // An Instagram feed image outside 4:5 to 1.91:1: the person changes the image.
  media_aspect_out_of_range: 'media',
  // A file outside the platform's limits, refused before it was sent.
  media_out_of_spec: 'media',
  hyperframe_mp4_not_ready: 'media',
  caption_missing: 'not_ready',
  // A video-only post waits for the person to pick Reel or another file; nothing was sent.
  format_choice_needed: 'not_ready',
  caption_too_long: 'not_ready',
  unsupported_format: 'not_ready',
  unverified_claims: 'not_ready',
  slide_copy_missing: 'not_ready',
  quality_failed: 'not_ready',
  validation_error: 'not_ready',
  credits_exhausted: 'credits',
  trashed: 'trashed',
  superseded: 'superseded',
};

function readingKindOfText(reason: string, platform?: string): PublishFailureReadingKind {
  if (TIKTOK_FORMAT.test(reason)) return 'tiktok_format';
  if (platform === 'linkedin' && LINKEDIN_ADS_ONLY.test(reason)) return 'linkedin_ads_only';
  if (RATE_LIMITED.test(reason)) return 'rate_limited';
  if (platform && META_PLATFORMS.has(platform)) {
    // An OAuth 190 can name a scope; it is still an expired token, so it is read first.
    if (META_TOKEN_EXPIRED.test(reason)) return 'connection_expired';
    if (META_PERMISSION.test(reason)) return 'meta_permission';
  }
  if (RECONNECT.test(reason)) return 'connection_expired';
  return 'unknown';
}

/** The kind a provider's text and our error code name, without the planner's own three. */
export function readPublishFailureKind(
  reason: string,
  platform?: string,
  code?: string,
): PublishFailureReadingKind {
  const fromCode = code ? READING_KIND_BY_CODE[code as PublishErrorCode] : undefined;
  return fromCode ?? readingKindOfText(reason.trim(), platform?.toLowerCase());
}

/** Codes that name a planner kind of their own, beside the shared reading. */
const PLANNER_KIND_BY_CODE: Record<string, PlannerFailureKind> = {
  format_choice_needed: 'format_choice',
  media_aspect_out_of_range: 'aspect_ratio',
  publish_unconfirmed: 'unconfirmed',
};

export type PlannerFailureSource = {
  status: string;
  /** The post's network; the notice's own platform wins. */
  platform?: string | null;
  publishError?: string | null;
  publishErrorCode?: string | null;
  /** `content_json.publishFailure`, as stored: read through its schema. */
  publishFailure?: unknown;
  generationError?: string | null;
};

/** A publish failure on a `failed` row, read the way the planner reads it; a generation failure is not one. */
export function readStoredPlannerFailure(draft: PlannerFailureSource): PlannerFailure | null {
  if (draft.status !== 'failed' || draft.generationError) return null;
  const reason = draft.publishError?.trim() ?? '';
  const parsed =
    draft.publishFailure == null
      ? null
      : publishFailureNoticeSchema.safeParse(draft.publishFailure);
  const notice = parsed?.success ? parsed.data : null;
  if (!reason && !notice) return null;
  const platform = (notice?.platform ?? draft.platform ?? 'instagram').toLowerCase();
  const code = draft.publishErrorCode ?? undefined;

  let kind: PlannerFailureKind;
  if (notice) {
    kind =
      notice.kind === 'media' && notice.action === 'replace_media' ? 'aspect_ratio' : notice.kind;
  } else if (UNCONFIRMED_PUBLISH_MARKER.test(reason)) kind = 'unconfirmed';
  else if (code && PLANNER_KIND_BY_CODE[code]) kind = PLANNER_KIND_BY_CODE[code];
  else kind = readPublishFailureKind(reason, platform, code);

  return {
    kind,
    action:
      notice && kind !== 'aspect_ratio' ? notice.action : PLANNER_FAILURE_ACTION_BY_KIND[kind],
    tone: plannerFailureTone(kind),
    platform,
    storedReason: notice ? { text: notice.reason, locale: notice.locale } : null,
  };
}

type PlannerWords = {
  reason: Record<PlannerFailureKind, string>;
  next: Record<PlannerFailureKind, string>;
  action: Record<PlannerFailureAction, string>;
};

/**
 * The planner's own sentences and buttons (Frontend `messages/organic`, kept equal by
 * `plannerFailureWords.test.ts` there), for a surface that writes them server-side in the module's
 * language: Live's failed-posts rows, Jaina's summary. `{platform}` is the network's name.
 */
export const PLANNER_FAILURE_WORDS: Readonly<Record<'es' | 'en', PlannerWords>> = {
  es: {
    reason: {
      meta_permission: 'Falta el permiso de Instagram',
      connection_expired: 'La conexión expiró',
      account_missing: 'No hay una cuenta conectada para esta red',
      account_changed: 'La cuenta cambió después de tu revisión',
      review_changed: 'La publicación cambió después de que la confirmaste',
      rate_limited: 'La plataforma está limitando las publicaciones de esta cuenta',
      media: 'No se pudo enviar el contenido multimedia',
      not_ready: 'La publicación no está lista para esta red',
      credits: 'No quedan créditos de X',
      trashed: 'Esta publicación está en la papelera',
      superseded: 'Un plan más reciente reemplazó este borrador',
      tiktok_format: 'TikTok rechazó el formato del archivo',
      linkedin_ads_only: 'Esta conexión de LinkedIn es solo de anuncios',
      unknown: 'La plataforma rechazó esta publicación',
      unconfirmed: 'No sabemos si salió',
      format_choice:
        'Esta publicación solo tiene un video. Elige cómo seguir; no se publica hasta que decidas.',
      aspect_ratio:
        'Instagram no acepta la proporción de esta imagen: usa una entre 4:5 (vertical) y 1.91:1 (horizontal).',
      platform_error: 'La plataforma falló de su lado y no publicó esto',
    },
    next: {
      meta_permission: 'Vuelve a conectar con Facebook y acepta todos los permisos.',
      connection_expired: 'Vuelve a conectar la cuenta para recuperar el acceso.',
      account_missing: 'Conecta o asigna la cuenta en Integraciones y publica de nuevo.',
      account_changed: 'No se publicó nada. Revisa la cuenta de destino y publica de nuevo.',
      review_changed: 'No se publicó nada. Revísala de nuevo y publícala.',
      rate_limited: 'Vuelve a programarla para más tarde.',
      media: 'Revisa o vuelve a adjuntar el archivo en la publicación y publica de nuevo.',
      not_ready: 'No se publicó nada. Corrige lo que indica la revisión y publica de nuevo.',
      credits:
        'Compra créditos de X en Facturación o activa la facturación automática de X y publica de nuevo.',
      trashed: 'Restáurala desde la papelera del planificador y luego publícala.',
      superseded: 'No se publicó nada. Abre el borrador más reciente en el planificador.',
      tiktok_format:
        'Revisa la publicación en TikTok antes de reintentar (puede que se haya publicado).',
      linkedin_ads_only:
        'Conecta LinkedIn desde el lado orgánico con un Superadministrador de la página.',
      unknown: 'Inténtalo de nuevo en unos minutos. Si sigue fallando, contacta a soporte.',
      unconfirmed: 'Revisa la cuenta antes de volver a publicarla.',
      format_choice: 'Elige si sale como Reel o cambia el archivo.',
      aspect_ratio: 'Cambia la imagen; hasta entonces no se publica.',
      platform_error:
        'No se publicó nada: vuelve a programarla; si se repite, contacta a soporte.',
    },
    action: {
      reconnect: 'Reconectar {platform}',
      reconnect_facebook: 'Conectar con Facebook',
      integrations: 'Elegir cuenta',
      reschedule: 'Reprogramar',
      edit: 'Editar publicación',
      check_account: 'Ver la cuenta',
      choose_format: 'Elegir formato',
      replace_media: 'Cambiar la imagen',
      support: 'Contactar a soporte',
    },
  },
  en: {
    reason: {
      meta_permission: 'Instagram permission missing',
      connection_expired: 'Connection expired',
      account_missing: 'No account connected for this network',
      account_changed: 'The account changed after your review',
      review_changed: 'The post changed after you confirmed it',
      rate_limited: "The platform is limiting this account's posts",
      media: 'The media could not be sent',
      not_ready: 'The post is not ready for this network',
      credits: 'No X credits left',
      trashed: 'This post is in the trash',
      superseded: 'A newer plan replaced this draft',
      tiktok_format: 'TikTok rejected the file format',
      linkedin_ads_only: 'This LinkedIn connection is Ads-only',
      unknown: 'The platform refused this post',
      unconfirmed: 'We don’t know if it went out',
      format_choice:
        'This post only has a video. Choose how to continue; it won’t publish until you decide.',
      aspect_ratio:
        'Instagram doesn’t accept this image’s proportions: use one between 4:5 (vertical) and 1.91:1 (horizontal).',
      platform_error: 'The platform failed on its side and did not post this',
    },
    next: {
      meta_permission: 'Reconnect with Facebook and accept all permissions.',
      connection_expired: 'Reconnect the account to restore access.',
      account_missing: 'Connect or assign the account in Integrations, then publish again.',
      account_changed: 'Nothing was posted. Check the destination account, then publish again.',
      review_changed: 'Nothing was posted. Review it again, then publish.',
      rate_limited: 'Reschedule it for later.',
      media: 'Check or reattach the file in the post, then publish again.',
      not_ready: 'Nothing was posted. Fix what the review lists, then publish again.',
      credits: 'Buy X credits in Billing or turn on X auto-billing, then publish again.',
      trashed: 'Restore it from the planner trash, then publish it.',
      superseded: 'Nothing was posted. Open the newer draft in the planner.',
      tiktok_format: 'Check the post on TikTok before retrying (it may have published).',
      linkedin_ads_only: 'Connect LinkedIn from the organic side with a Page Super admin.',
      unknown: 'Try again in a few minutes. If it keeps failing, contact support.',
      unconfirmed: 'Check the account before you publish it again.',
      format_choice: 'Choose to post it as a Reel or change the file.',
      aspect_ratio: 'Change the image; it won’t publish until then.',
      platform_error:
        'Nothing was posted: schedule it again; if it happens again, contact support.',
    },
    action: {
      reconnect: 'Reconnect {platform}',
      reconnect_facebook: 'Connect with Facebook',
      integrations: 'Choose account',
      reschedule: 'Reschedule',
      edit: 'Edit post',
      check_account: 'Check the account',
      choose_format: 'Choose format',
      replace_media: 'Change the image',
      support: 'Contact support',
    },
  },
};

/** The network as people write it ("LinkedIn"); an unknown one as it came. */
export function plannerFailurePlatformName(platform: string): string {
  const parsed = publishPlatformSchema.safeParse(platform.toLowerCase());
  return parsed.success ? PUBLISH_PLATFORM_LABELS[parsed.data] : platform;
}

/**
 * The sentence the planner card says (`useFailureReason`): the Backend's own when it is in this
 * language, else the reason and the next step; a decision before publishing says the reason only.
 */
export function plannerFailureSentence(failure: PlannerFailure, locale: 'es' | 'en'): string {
  if (failure.storedReason && failure.storedReason.locale === locale)
    return failure.storedReason.text;
  const words = PLANNER_FAILURE_WORDS[locale];
  if (failure.tone === 'prepublish') return words.reason[failure.kind];
  return `${words.reason[failure.kind]}. ${words.next[failure.kind]}`;
}

/** The planner's button for an action, with the network named where it takes one. */
export function plannerFailureActionLabel(
  action: PlannerFailureAction,
  platform: string,
  locale: 'es' | 'en',
): string {
  return PLANNER_FAILURE_WORDS[locale].action[action].replace(
    '{platform}',
    plannerFailurePlatformName(platform),
  );
}

/**
 * What a surface outside the planner offers for each action. Reconnecting and a reschedule work
 * the same anywhere; a send that may have landed, a file to change and a format to pick are
 * decided in the planner, where the post, its preview and the platform's own reading are.
 */
export type PlannerFailureLiveAction = 'integrations' | 'reschedule' | 'open_planner' | 'support';

export function plannerFailureLiveAction(
  action: PlannerFailureAction | null,
): PlannerFailureLiveAction {
  switch (action) {
    case 'reconnect':
    case 'reconnect_facebook':
    case 'integrations':
      return 'integrations';
    case 'reschedule':
      return 'reschedule';
    case 'support':
      return 'support';
    default:
      return 'open_planner';
  }
}

export type PlannerFailureEntry = {
  draftId: string;
  title: string;
  /** When the post was due (ISO), for the row's date. */
  at: string | null;
  failure: PlannerFailure;
};

export type PlannerFailureGroup = {
  /** Several posts behind one dead connection, said once. */
  grouped: boolean;
  platform: string;
  failure: PlannerFailure;
  draftIds: string[];
  titles: string[];
  firstAt: string | null;
  lastAt: string | null;
};

/**
 * One row per failure, except a dead connection: its posts are one row per network, since one
 * reconnect fixes them all (the planner's banner says it the same way). Rows keep the order of
 * their first post.
 */
export function groupPlannerFailures(
  entries: readonly PlannerFailureEntry[],
): PlannerFailureGroup[] {
  const groups: PlannerFailureGroup[] = [];
  const byNetwork = new Map<string, PlannerFailureGroup>();
  for (const entry of entries) {
    const { failure } = entry;
    const shared = failure.action === 'reconnect' ? byNetwork.get(failure.platform) : undefined;
    if (shared) {
      shared.grouped = true;
      shared.draftIds.push(entry.draftId);
      shared.titles.push(entry.title);
      if (entry.at && (!shared.firstAt || entry.at < shared.firstAt)) shared.firstAt = entry.at;
      if (entry.at && (!shared.lastAt || entry.at > shared.lastAt)) shared.lastAt = entry.at;
      continue;
    }
    const group: PlannerFailureGroup = {
      grouped: false,
      platform: failure.platform,
      failure,
      draftIds: [entry.draftId],
      titles: [entry.title],
      firstAt: entry.at,
      lastAt: entry.at,
    };
    groups.push(group);
    if (failure.action === 'reconnect') byNetwork.set(failure.platform, group);
  }
  return groups;
}

/** The planner, open on one draft, on the week that holds it when given (`organic/page.tsx`). */
export function plannerDraftHref(
  draftId: string,
  options: { weekStartId?: string | null } = {},
): string {
  const params = new URLSearchParams({ tab: 'planner', draftId });
  if (options.weekStartId) params.set('weekStartId', options.weekStartId);
  return `/organic?${params.toString()}`;
}

/**
 * `POST /api/organic/calendar/drafts/:id/reschedule-failed`: a post that did not go out, on a new
 * day and time, approved and scheduled again in one call. Done only once the row reads back
 * `scheduled` on that day; a step that refuses says which (`step`).
 */
export const organicRescheduleFailedRequestSchema = z
  .object({
    dayId: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    /** 24-hour `HH:mm` in the brand's zone. */
    timeOfDay: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    expected_updated_at: z.string().nullable().optional(),
  })
  .strict();
export type OrganicRescheduleFailedRequest = z.infer<typeof organicRescheduleFailedRequestSchema>;

export const organicRescheduleFailedResponseSchema = z.object({
  draft_id: z.string().min(1),
  status: z.literal('scheduled'),
  scheduled_date: z.string().nullable(),
  updated_at: z.string().nullable(),
  /** The planner day and time label (`7:00 PM`) the row read back with, for «Confirmada al releer». */
  day_id: z.string().nullable().optional(),
  time_label: z.string().nullable().optional(),
});
export type OrganicRescheduleFailedResponse = z.infer<typeof organicRescheduleFailedResponseSchema>;

export const organicRescheduleFailedErrorSchema = z.object({
  error: z.enum([
    'validation_error',
    'not_found',
    'invalid_state',
    // The send may have landed: the account is checked first (delivery check).
    'unconfirmed',
    'stale_state',
    'write_failed',
    'approval_chain_required',
    // Every step answered, but the row did not read back scheduled on the new day.
    'not_applied',
    // The day and time asked have already passed in the brand's zone: nothing was moved, the
    // person picks another (a past moment would publish on the poller's next tick).
    'day_in_past',
  ]),
  step: z.enum(['unschedule', 'schedule', 'approve', 'reread']).optional(),
  message: z.string().optional(),
});
export type OrganicRescheduleFailedError = z.infer<typeof organicRescheduleFailedErrorSchema>;
