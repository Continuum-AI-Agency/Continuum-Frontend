import { z } from 'zod';
import { onboardingInspirationSelectionSchema } from './inspirations';

export const STARTER_ELEMENT_ROLES = ['product', 'character', 'style', 'setting'] as const;
export const STARTER_CREATIVE_SLOTS = [
  'creative_product',
  'creative_brand_awareness',
  'creative_hybrid',
] as const;
export const STARTER_SLOTS = [...STARTER_ELEMENT_ROLES, ...STARTER_CREATIVE_SLOTS] as const;
export const STARTER_ATTEMPT_LIMIT = 2;
/** Why a slot failed, for support and retry decisions; the slot's `error` stays the user-facing text. */
export const STARTER_ERROR_CODES = [
  'credits_exhausted',
  'provider_refused',
  'quality_rejected',
  'timeout',
  'rate_limited',
  'missing_brand_input',
  'invalid_media',
  'retry_limit',
  'unknown',
] as const;
export type StarterErrorCode = (typeof STARTER_ERROR_CODES)[number];
export const starterSlotKeySchema = z.enum(STARTER_SLOTS);
export type StarterSlotKey = z.infer<typeof starterSlotKeySchema>;
export type StarterElementRole = (typeof STARTER_ELEMENT_ROLES)[number];
export const starterCreativeSlotSchema = z.enum(STARTER_CREATIVE_SLOTS);

/** How many photos one set of previews may be made from. */
export const STARTER_REFERENCE_LIMIT = 4;
export const STARTER_REFERENCE_SOURCES = ['instagram', 'website', 'library'] as const;
export type StarterReferenceSource = (typeof STARTER_REFERENCE_SOURCES)[number];
/** An address that may be drawn or linked: `url()` alone also accepts `javascript:`. */
export const starterWebUrlSchema = z.url({ protocol: /^https?$/ }).max(4096);
/** Names a photo the server offered for one brand. The server resolves it; it is never a URL. */
export const starterReferenceIdSchema = z
  .string()
  .max(120)
  .regex(/^(?:instagram|website|library):[A-Za-z0-9_:-]+$/);

/** One photo of the brand's own to choose from. */
export const starterReferenceSchema = z
  .object({
    id: starterReferenceIdSchema,
    source: z.enum(STARTER_REFERENCE_SOURCES),
    /** Signed and short-lived: draw it, never store it. */
    imageUrl: starterWebUrlSchema,
    /** The post or page it was published on. Shown as a link, so never another scheme. */
    sourceUrl: starterWebUrlSchema.nullable(),
    title: z.string().max(200).nullable(),
    publishedAt: z.string().nullable(),
  })
  .strict();
export type StarterReferenceChoice = z.infer<typeof starterReferenceSchema>;

/** What the posts show when the customer picks no photo. */
export const STARTER_STYLES = ['product_closeup', 'people', 'setting', 'graphic'] as const;
export const starterStyleSchema = z.enum(STARTER_STYLES);
export type StarterStyle = z.infer<typeof starterStyleSchema>;

/** Answer of GET /api/onboarding/starter-kit/references?brandId= */
export const starterReferencesSchema = z
  .object({
    brandId: z.string().uuid(),
    /** The preview run these choices belong to; null when the brand has none. */
    previewRunId: z.string().uuid().nullable(),
    /** Names the business, preview and corrections shown. Send it back unchanged with the choice. */
    revision: z.string().min(1).max(128),
    references: z.array(starterReferenceSchema),
    /** Sources that could not be read, which is not the same as having no photos. */
    unavailable: z.array(z.enum(STARTER_REFERENCE_SOURCES)),
    /** Directions that need no photo, each with the brand's own words it rests on. */
    styles: z.array(
      z.object({ style: starterStyleSchema, basis: z.string().max(200).nullable() }).strict(),
    ),
  })
  .strict();
export type StarterReferences = z.infer<typeof starterReferencesSchema>;

/** The customer's decision about photos. Skipping is a decision too: no photo is added for them. */
export const starterDirectionSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('references'),
      referenceIds: z
        .array(starterReferenceIdSchema)
        .min(1)
        .max(STARTER_REFERENCE_LIMIT)
        .refine((ids) => new Set(ids).size === ids.length, 'Choose each photo once.'),
    })
    .strict(),
  z.object({ kind: z.literal('style'), style: starterStyleSchema }).strict(),
  z.object({ kind: z.literal('skipped') }).strict(),
]);
export type StarterDirection = z.infer<typeof starterDirectionSchema>;

/** The same decision, whatever order the photos were picked in. */
export function isSameStarterDirection(a: StarterDirection, b: StarterDirection): boolean {
  if (a.kind === 'references' && b.kind === 'references')
    return [...a.referenceIds].sort().join() === [...b.referenceIds].sort().join();
  if (a.kind === 'style' && b.kind === 'style') return a.style === b.style;
  return a.kind === b.kind;
}

/** An image that was really sent to the image model for a post. */
export const starterProvenanceSchema = z
  .object({
    source: z.enum([...STARTER_REFERENCE_SOURCES, 'logo', 'inspiration']),
    /** The chosen photo; null for the logo and the inspiration. */
    referenceId: starterReferenceIdSchema.nullable(),
    assetId: z.string().uuid().nullable(),
    sourceUrl: starterWebUrlSchema.nullable(),
    title: z.string().max(200).nullable(),
  })
  .strict();
export type StarterProvenance = z.infer<typeof starterProvenanceSchema>;

/** Quoted material keeps its source. A new draft is explicitly labelled for review. */
export const starterCaptionSchema = z
  .object({
    text: z.string().min(1).max(2200),
    basis: z.enum(['customer', 'brand_guidance', 'ai_draft']),
  })
  .strict();
export type StarterCaption = z.infer<typeof starterCaptionSchema>;

export const starterProductCandidateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    imageUrl: z.string().url().max(2000),
    productUrl: z.string().url().max(2000),
  })
  .strict();

export const starterSlotSchema = z
  .object({
    status: z.enum(['pending', 'running', 'ready', 'failed']),
    attempts: z.number().int().min(0).max(STARTER_ATTEMPT_LIMIT),
    providerReservations: z
      .object({ image: z.number().int().min(0).max(2), quality: z.number().int().min(0).max(2) })
      .default({ image: 0, quality: 0 }),
    elementId: z.string().uuid().nullable().default(null),
    assetId: z.string().uuid().nullable().default(null),
    versionId: z.string().uuid().nullable().default(null),
    name: z.string().max(200).nullable().default(null),
    rationale: z.string().max(2000).nullable().default(null),
    source: z.enum(['catalog', 'website', 'concept', 'generated']).nullable().default(null),
    error: z.string().max(500).nullable().default(null),
    errorCode: z.enum(STARTER_ERROR_CODES).nullable().default(null),
    /** A short reason we wrote ourselves (a billing reason, an HTTP status): never a provider body. */
    errorReason: z.string().max(200).nullable().default(null),
    referenceAssetIds: z.array(z.string().uuid()).default([]),
    references: z
      .array(z.object({ asset_id: z.string().uuid(), version_id: z.string().uuid() }).strict())
      .default([]),
    missingRoles: z.array(z.enum(STARTER_ELEMENT_ROLES)).default([]),
    quality: z
      .object({ sha256: z.string(), score: z.number(), reason: z.string() })
      .nullable()
      .default(null),
    // Left out, not null, on a run made without a direction: older clients refuse unknown keys.
    caption: starterCaptionSchema.nullable().optional(),
    provenance: z.array(starterProvenanceSchema).optional(),
  })
  .strict();
export type StarterSlot = z.infer<typeof starterSlotSchema>;

export const starterSlotsSchema = z
  .object({
    product: starterSlotSchema,
    character: starterSlotSchema,
    style: starterSlotSchema,
    setting: starterSlotSchema,
    creative_product: starterSlotSchema,
    creative_brand_awareness: starterSlotSchema,
    creative_hybrid: starterSlotSchema,
  })
  .strict();

/** Names one confirmation of a business: a new one is made each time the customer confirms another. */
export const onboardingChoiceIdSchema = z.string().uuid();

export const onboardingStarterRunSchema = z
  .object({
    id: z.string().uuid(),
    brandId: z.string().uuid(),
    status: z.enum(['queued', 'running', 'prepared', 'completed', 'partial']),
    slots: starterSlotsSchema,
    updatedAt: z.string(),
    fundedBy: z.literal('continuum'),
    /** The decision the posts are made from. Left out on a run that was started without one. */
    direction: starterDirectionSchema.optional(),
    /**
     * The business confirmation the posts were made for; it never changes once they are asked for.
     * Left out when the run was started without one: such a run belongs to no known confirmation.
     */
    onboardingChoiceId: onboardingChoiceIdSchema.optional(),
    /** The post the customer likes best. Left out until they pick one. */
    favorite: starterCreativeSlotSchema.optional(),
  })
  .strict();
export type OnboardingStarterRun = z.infer<typeof onboardingStarterRunSchema>;

export const startOnboardingStarterSchema = z
  .object({
    brandId: z.string().uuid(),
    inspiration: onboardingInspirationSelectionSchema.nullable().optional(),
    prepareOnly: z.boolean().optional(),
    /** Left out by callers that offer no photos: the server then picks references itself. */
    direction: starterDirectionSchema.optional(),
    /** The `revision` the choices were shown with. */
    directionRevision: z.string().min(1).max(128).optional(),
    /** The saved confirmation this start is for. Left out by callers from before it existed. */
    onboardingChoiceId: onboardingChoiceIdSchema.optional(),
  })
  .strict()
  // A skip may come before the choices were ever read, so it is the one that needs no revision.
  .refine(
    ({ direction, directionRevision }) =>
      direction ? direction.kind === 'skipped' || Boolean(directionRevision) : !directionRevision,
    { message: 'A choice needs the revision it was made from.', path: ['directionRevision'] },
  )
  .refine(({ direction, prepareOnly }) => !(direction && prepareOnly), {
    message: 'Preparing takes no direction.',
    path: ['direction'],
  })
  // The confirmation is saved with the direction, so without one it would be silently lost.
  .refine(({ direction, onboardingChoiceId }) => Boolean(direction) || !onboardingChoiceId, {
    message: 'A business confirmation needs a direction.',
    path: ['onboardingChoiceId'],
  });
export const editStarterCaptionSchema = z
  .object({
    runId: z.string().uuid(),
    assetId: z.string().uuid(),
    slot: starterCreativeSlotSchema,
    previousText: starterCaptionSchema.shape.text,
    text: z.string().trim().min(1).max(2200),
  })
  .strict();
export type EditStarterCaption = z.infer<typeof editStarterCaptionSchema>;
/** PUT /api/onboarding/starter-kit/:brandId/favorite, answered with the run. Null clears it. */
export const favoriteOnboardingStarterSchema = z
  .object({ slot: starterCreativeSlotSchema.nullable() })
  .strict();
/** Why Continuum did not fund a new set of previews. The route answers 409 with `{ error, code }`. */
export const ONBOARDING_STARTER_REFUSALS = [
  'mailbox_unproven',
  'sponsorship_used',
  'previews_already_requested',
] as const;
/** Why a choice was not accepted. Nothing was spent: read the references again and choose. */
export const STARTER_DIRECTION_REFUSALS = [
  'direction_stale',
  'reference_unavailable',
  'favorite_not_ready',
] as const;
export const onboardingStarterRefusalSchema = z.object({
  error: z.string().min(1),
  code: z.enum([...ONBOARDING_STARTER_REFUSALS, ...STARTER_DIRECTION_REFUSALS]),
});
export type OnboardingStarterRefusal = z.infer<typeof onboardingStarterRefusalSchema>;
export const retryOnboardingStarterSchema = z
  .object({
    slots: z.array(starterSlotKeySchema).min(1).max(7),
  })
  .strict();

export function emptyStarterSlots(): OnboardingStarterRun['slots'] {
  const slot = () => starterSlotSchema.parse({ status: 'pending', attempts: 0 });
  return {
    product: slot(),
    character: slot(),
    style: slot(),
    setting: slot(),
    creative_product: slot(),
    creative_brand_awareness: slot(),
    creative_hybrid: slot(),
  };
}

/** The failed previews a person can still retry. Elements are never made for a kit any more. */
export function retryableStarterCreatives(run: Pick<OnboardingStarterRun, 'slots'>) {
  return STARTER_CREATIVE_SLOTS.filter(
    (key) =>
      run.slots[key].status === 'failed' &&
      // An approved image whose save failed resumes without another paid attempt.
      (run.slots[key].quality !== null ||
        (run.slots[key].attempts < STARTER_ATTEMPT_LIMIT &&
          // An unacknowledged call may already have been billed.
          !(
            run.slots[key].errorCode === 'timeout' && run.slots[key].providerReservations.image > 0
          ))),
  );
}

/** Counts the three promised creatives. Element slots stay in `slots` for older runs only. */
export function starterProgress(run: OnboardingStarterRun) {
  const slots = STARTER_CREATIVE_SLOTS.map((key) => run.slots[key]);
  const ready = slots.filter((slot) => slot.status === 'ready').length;
  const failed = slots.filter((slot) => slot.status === 'failed').length;
  return {
    ready,
    failed,
    total: STARTER_CREATIVE_SLOTS.length,
    active: run.status === 'queued' || run.status === 'running',
  };
}
