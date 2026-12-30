import {
  documentCategorySchema,
  documentRetentionSchema,
  type OnboardingIntake,
  onboardingChoiceIdSchema,
  onboardingInspirationSelectionSchema,
  onboardingIntakeSchema,
  starterDirectionSchema,
} from '@continuum/contracts';
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { z } from 'zod';
import { PLATFORM_KEYS, type PlatformKey } from '@/components/onboarding/platforms';
import {
  auditsSchema,
  previewWorkflowResultSchema,
  readinessAnalysisSchema,
  understandingSchema,
} from '@/lib/onboarding/agentClient';

export const BRAND_VOICE_TAGS = [
  'Playful',
  'Professional',
  'Bold',
  'Empathetic',
  'Technical',
  'Minimalist',
  'Story-driven',
  'Experimental',
] as const;

export const BRAND_ROLES = ['owner', 'admin', 'operator', 'viewer'] as const;

const brandVoiceTagSchema = z.enum(BRAND_VOICE_TAGS);
export const brandRoleSchema = z.enum(BRAND_ROLES);

const isoDateString = z.string().transform((value, ctx) => {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid datetime' });
    return z.NEVER;
  }
  return new Date(timestamp).toISOString();
});

const platformAccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['active', 'pending', 'error']),
  selected: z.boolean().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

const connectionStateSchema = z.object({
  connected: z.boolean(),
  accountId: z.union([z.string(), z.null()]).default(null),
  accounts: z.array(platformAccountSchema).default([]),
  integrationIds: z.array(z.string().uuid()).default([]),
  lastSyncedAt: z.union([isoDateString, z.null()]).default(null),
});

const connectionPatchSchema = connectionStateSchema.partial();

// Older persisted onboarding state predates newer platform keys (e.g. "x"). A
// missing per-platform connection must backfill the default rather than fail
// validation, so each entry defaults to a fresh disconnected state.
const connectionEntrySchema = connectionStateSchema.default(makeDefaultConnectionState);

const connectionShape = PLATFORM_KEYS.reduce(
  (shape, key) => {
    shape[key] = connectionEntrySchema;
    return shape;
  },
  {} as Record<PlatformKey, typeof connectionEntrySchema>,
);

const connectionPatchShape = PLATFORM_KEYS.reduce(
  (shape, key) => {
    shape[key] = connectionPatchSchema;
    return shape;
  },
  {} as Record<PlatformKey, typeof connectionPatchSchema>,
);

const typographySchema = z.object({
  primary: z.union([z.string(), z.null()]).default(null),
  secondary: z.union([z.string(), z.null()]).default(null),
});

export const brandSchema = z.object({
  name: z.string(),
  industry: z.string(),
  brandVoice: z.union([z.string(), z.null()]),
  brandVoiceTags: z.array(brandVoiceTagSchema),
  targetAudience: z.union([z.string(), z.null()]),
  timezone: z.string(),
  website: z.union([z.string().min(1), z.null()]).default(null),
  logoPath: z.union([z.string(), z.null()]).default(null),
  colors: z
    .array(z.string().regex(/^#[0-9A-Fa-f]{6}$/))
    .max(8)
    .default([]),
  typography: typographySchema.default({ primary: null, secondary: null }),
  values: z.array(z.string()).max(8).default([]),
  tagline: z.union([z.string(), z.null()]).default(null),
  overview: z.union([z.string(), z.null()]).default(null),
  readiness: readinessAnalysisSchema.nullable().default(null),
  understanding: understandingSchema.nullable().default(null),
  audits: auditsSchema.nullable().default(null),
});

export type BrandField = keyof z.infer<typeof brandSchema>;
const BRAND_FIELDS = Object.keys(brandSchema.shape) as BrandField[];
// Unknown names are dropped rather than refused: a field another build knows must not make
// this one repair, and so rewrite, the whole draft.
const correctedFieldsSchema = z
  .array(z.string())
  .transform((names) => BRAND_FIELDS.filter((field) => names.includes(field)));

/**
 * Who a brand change comes from.
 * - `customer`: they typed or picked it. Analysis never replaces it afterwards.
 * - `analysis`: read or generated. Skips corrected fields, and is ignored once a newer
 *   request has replaced the one it was made for.
 * - `system`: bookkeeping that is neither, such as naming a new draft.
 */
const patchOriginSchema = z.enum(['customer', 'analysis', 'system']);
export type PatchOrigin = z.infer<typeof patchOriginSchema>;

const documentSourceSchema = z.enum([
  'upload',
  'canva',
  'figma',
  'google-drive',
  'sharepoint',
  'notion',
  'website',
]);

const documentKindSchema = z.enum([
  'pdf',
  'docx',
  'pptx',
  'xlsx',
  'image',
  'text',
  'markdown',
  'csv',
  'json',
  'html',
  'unknown',
]);

const documentProgressStepSchema = z.enum([
  'uploading',
  'extracting',
  'chunking',
  'embedding',
  'ready',
  'error',
]);

const documentErrorCodeSchema = z.enum([
  'UNSUPPORTED_FORMAT',
  'STORAGE_FETCH_FAILED',
  'EXTRACT_FAILED',
  'EMPTY_TEXT',
  'EMBED_BATCH_FAILED',
  'CHUNK_INSERT_FAILED',
  'INTERNAL_ERROR',
]);

const onboardingDocumentSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: documentSourceSchema,
  createdAt: isoDateString,
  status: z.enum(['processing', 'ready', 'error']).default('ready'),
  size: z.number().nonnegative().optional(),
  mimeType: z.string().optional(),
  externalUrl: z.string().min(1).optional(),
  storagePath: z.string().optional(),
  jobId: z.string().optional(),
  errorMessage: z.string().optional(),
  errorCode: documentErrorCodeSchema.optional(),
  progressStep: documentProgressStepSchema.optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
  kind: documentKindSchema.optional(),
  category: documentCategorySchema.optional(),
  pageCount: z.number().int().positive().optional(),
  textExcerpt: z.string().optional(),
  previewPath: z.string().optional(),
  // Lifecycle. All optional so rows written before the retention migration (and any
  // persisted onboarding-state blob from then) still parse; absent means permanent
  // and live, which is what those documents are.
  retention: documentRetentionSchema.optional(),
  expiresAt: isoDateString.optional(),
  archivedAt: isoDateString.optional(),
  // User-facing label, distinct from `name` (the sanitized filename that storage_path
  // was built from), so a rename can never invalidate a storage reference.
  displayName: z.string().optional(),
  version: z.number().int().positive().optional(),
});

export type DocumentKind = z.infer<typeof documentKindSchema>;
export type { DocumentCategory } from '@continuum/contracts';
export type DocumentProgressStep = z.infer<typeof documentProgressStepSchema>;
export type DocumentErrorCode = z.infer<typeof documentErrorCodeSchema>;

export const brandMemberSchema = z.object({
  id: z.string(),
  email: z.string().email().nullable(),
  role: brandRoleSchema,
  isRecentlyAccepted: z.boolean().optional(),
});

export const brandInviteSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  role: brandRoleSchema,
  token: z.string(),
  createdAt: isoDateString,
  expiresAt: z.union([isoDateString, z.null()]).optional(),
});

// The last screen index: 8 is "Choose your plan", reached only once billing is live.
export const LAST_ONBOARDING_STEP = 8;

/** What the customer said yes to. It never holds a link to a photo, only the ids they picked. */
const businessChoiceSchema = z.object({
  /** The `businessKey` they were asked about. */
  business: z.string(),
  direction: starterDirectionSchema.nullable(),
  /** No other business was set up in this draft before, so posts the brand already has are theirs. */
  firstBusiness: z.boolean(),
});

const onboardingStateSchema = z.object({
  /**
   * Names the customer's yes to "is this you?". The posts carry it, which is how we know whose they
   * are. Null after starting over or naming another business; left out on a draft from before it
   * existed. The Backend reads this key. Unreadable values ask again instead of repairing the draft.
   */
  onboardingChoiceId: onboardingChoiceIdSchema.nullable().optional().catch(null),
  onboardingChoice: businessChoiceSchema.nullable().optional().catch(null),
  intake: onboardingIntakeSchema.nullable().optional(),
  previewRequest: z
    .object({ inputKey: z.string(), runId: z.string().nullable() })
    .nullable()
    .optional(),
  catalogCompleted: z.boolean().default(false),
  step: z.number().int().min(0).max(LAST_ONBOARDING_STEP),
  brand: brandSchema,
  /** Brand fields the customer set themselves. */
  correctedFields: correctedFieldsSchema.default([]),
  documents: z.array(onboardingDocumentSchema),
  connections: z.object(connectionShape),
  members: z.array(brandMemberSchema),
  invites: z.array(brandInviteSchema),
  completedAt: z.union([isoDateString, z.null()]).nullable(),
  emailReportOptIn: z.boolean().default(true),
  selectedInspiration: onboardingInspirationSelectionSchema.nullable().default(null),
  preview: z
    .object({
      completedAt: isoDateString,
      payload: previewWorkflowResultSchema,
    })
    .nullable()
    .default(null),
});

export const onboardingPatchSchema = z.object({
  /** The customer's yes. Ignored when the draft is about something else by now. */
  confirmBusiness: z
    .object({ choiceId: onboardingChoiceIdSchema, business: z.string() })
    .optional(),
  /** What the posts should show. Ignored when it belongs to a yes that no longer stands. */
  chooseDirection: z
    .object({ choiceId: onboardingChoiceIdSchema, direction: starterDirectionSchema.nullable() })
    .optional(),
  /** Left out, it is worked out from the patch: see `originOf`. */
  origin: patchOriginSchema.optional(),
  /** The request an `analysis` patch answers. */
  analysisInputKey: z.string().optional(),
  intake: onboardingIntakeSchema.nullable().optional(),
  previewRequest: z
    .object({ inputKey: z.string(), runId: z.string().nullable() })
    .nullable()
    .optional(),
  catalogCompleted: z.boolean().optional(),
  step: z.number().int().min(0).max(LAST_ONBOARDING_STEP).optional(),
  brand: brandSchema.partial().optional(),
  documents: z.array(onboardingDocumentSchema).optional(),
  connections: z.object(connectionPatchShape).partial().optional(),
  members: z.array(brandMemberSchema).optional(),
  invites: z.array(brandInviteSchema).optional(),
  completedAt: z.union([isoDateString, z.null()]).nullable().optional(),
  emailReportOptIn: z.boolean().optional(),
  selectedInspiration: onboardingInspirationSelectionSchema.nullable().optional(),
  preview: z
    .object({
      completedAt: isoDateString,
      payload: previewWorkflowResultSchema,
    })
    .nullable()
    .optional(),
});

const onboardingMetadataSchema = z.object({
  activeBrandId: z.union([z.string(), z.null()]).default(null),
  brands: z.record(z.string(), onboardingStateSchema).default({}),
});

export type BrandRole = z.infer<typeof brandRoleSchema>;
export type BrandMember = z.infer<typeof brandMemberSchema>;
export type BrandInvite = z.infer<typeof brandInviteSchema>;
export type OnboardingBrand = z.infer<typeof brandSchema>;
export type OnboardingConnectionAccount = z.infer<typeof platformAccountSchema>;
export type OnboardingConnectionState = z.infer<typeof connectionStateSchema>;
export type OnboardingDocument = z.infer<typeof onboardingDocumentSchema>;
export type OnboardingState = z.infer<typeof onboardingStateSchema>;
export type OnboardingPatch = z.infer<typeof onboardingPatchSchema>;
export type OnboardingMetadata = z.infer<typeof onboardingMetadataSchema>;
export type BrandVoiceTag = z.infer<typeof brandVoiceTagSchema>;

export function normalizeOnboardingState(raw: unknown): OnboardingState {
  return onboardingStateSchema.parse(raw);
}

export type OnboardingStateRepairResult = {
  state: OnboardingState;
  repaired: boolean;
  issues: string[];
};

function makeDefaultConnectionState(): OnboardingConnectionState {
  return {
    connected: false,
    accountId: null,
    accounts: [],
    integrationIds: [],
    lastSyncedAt: null,
  };
}

function makeDefaultConnections(): Record<PlatformKey, OnboardingConnectionState> {
  return PLATFORM_KEYS.reduce(
    (acc, key) => {
      acc[key] = makeDefaultConnectionState();
      return acc;
    },
    {} as Record<PlatformKey, OnboardingConnectionState>,
  );
}

export function createDefaultOnboardingState(owner?: BrandMember): OnboardingState {
  const ownerHandle = owner?.email?.split('@')[0];
  return {
    intake: null,
    previewRequest: null,
    catalogCompleted: false,
    step: 0,
    brand: {
      name: ownerHandle ? `${ownerHandle}'s Brand` : owner ? 'My Brand' : '',
      industry: '',
      brandVoice: null,
      brandVoiceTags: [],
      targetAudience: null,
      timezone: 'UTC',
      website: null,
      logoPath: null,
      colors: [],
      typography: { primary: null, secondary: null },
      values: [],
      tagline: null,
      overview: null,
      readiness: null,
      understanding: null,
      audits: null,
    },
    correctedFields: [],
    documents: [],
    connections: makeDefaultConnections(),
    members: owner ? [owner] : [],
    invites: [],
    completedAt: null,
    emailReportOptIn: true,
    selectedInspiration: null,
    preview: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function repairOnboardingState(
  raw: unknown,
  owner?: BrandMember,
): OnboardingStateRepairResult {
  const parsed = onboardingStateSchema.safeParse(raw);
  if (parsed.success) {
    return { state: parsed.data, repaired: false, issues: [] };
  }

  let state = createDefaultOnboardingState(owner);
  const issues = parsed.error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : 'state';
    return `${path}: ${issue.message}`;
  });

  if (!isRecord(raw)) {
    return { state, repaired: true, issues };
  }
  const { onboardingChoiceId, onboardingChoice } = onboardingStateSchema.shape;

  const topLevelKeys = [
    'intake',
    'previewRequest',
    'catalogCompleted',
    'step',
    'documents',
    'members',
    'invites',
    'completedAt',
    'emailReportOptIn',
    'selectedInspiration',
    'preview',
  ] as const;

  for (const key of topLevelKeys) {
    if (!(key in raw)) continue;
    const candidate = onboardingPatchSchema.safeParse({ [key]: raw[key] });
    if (candidate.success) {
      state = mergeOnboardingState(state, candidate.data);
    }
  }

  if (isRecord(raw.brand)) {
    for (const [key, value] of Object.entries(raw.brand)) {
      const candidate = onboardingPatchSchema.safeParse({ brand: { [key]: value } });
      const parsedBrand = candidate.success ? candidate.data.brand : undefined;
      if (parsedBrand && key in parsedBrand) {
        state = mergeOnboardingState(state, {
          origin: 'system',
          brand: {
            [key]: parsedBrand[key as keyof OnboardingBrand],
          } as OnboardingPatch['brand'],
        });
      }
    }
  }

  const corrected = correctedFieldsSchema.safeParse(raw.correctedFields);
  if (corrected.success) state = { ...state, correctedFields: corrected.data };
  // Set last and directly: the patches above rebuild the business it belongs to piece by piece.
  state = {
    ...state,
    onboardingChoiceId: onboardingChoiceId.parse(raw.onboardingChoiceId),
    onboardingChoice: onboardingChoice.parse(raw.onboardingChoice),
  };

  if (isRecord(raw.connections)) {
    for (const key of PLATFORM_KEYS) {
      const value = raw.connections[key];
      if (value === undefined) continue;
      const candidate = onboardingPatchSchema.safeParse({ connections: { [key]: value } });
      if (candidate.success) {
        state = mergeOnboardingState(state, candidate.data);
      }
    }
  }

  return { state, repaired: true, issues };
}

export function createDefaultMetadata(brandId: string, owner?: BrandMember): OnboardingMetadata {
  return {
    activeBrandId: brandId,
    brands: {
      [brandId]: createDefaultOnboardingState(owner),
    },
  };
}

export function parseOnboardingMetadata(raw: unknown): OnboardingMetadata {
  if (!raw) return { activeBrandId: null, brands: {} };

  let candidate: unknown = raw;

  if (typeof raw === 'string') {
    try {
      const decompressed = decompressFromEncodedURIComponent(raw);
      const payload = decompressed ?? raw;
      candidate = JSON.parse(payload);
    } catch {
      return { activeBrandId: null, brands: {} };
    }
  }

  const parsed = onboardingMetadataSchema.safeParse(candidate);
  if (!parsed.success) {
    return { activeBrandId: null, brands: {} };
  }
  return parsed.data;
}

export function ensureBrandExists(
  metadata: OnboardingMetadata,
  brandId: string,
  owner?: BrandMember,
): OnboardingMetadata {
  if (!metadata.brands[brandId]) {
    metadata.brands[brandId] = createDefaultOnboardingState(owner);
  }
  if (!metadata.activeBrandId) {
    metadata.activeBrandId = brandId;
  }
  return metadata;
}

export function createBrandId(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function clampStep(step: number): number {
  if (Number.isNaN(step)) return 0;
  if (step < 0) return 0;
  if (step > LAST_ONBOARDING_STEP) return LAST_ONBOARDING_STEP;
  return step;
}

// Screens that predate `origin` send a customer's edit as a bare brand patch. The only other
// writers send the intake along: with a request to analyse it, they carry what was read.
function originOf(patch: OnboardingPatch): PatchOrigin {
  if (patch.origin) return patch.origin;
  if (patch.intake === undefined) return 'customer';
  return patch.previewRequest ? 'analysis' : 'system';
}

/**
 * Whether a new intake is about a different business: it has a link, and the one we had is
 * gone from it. Corrections describe one business, so they end there.
 */
export function namesAnotherBusiness(
  current: Pick<OnboardingState, 'intake'>,
  intake: OnboardingState['intake'],
): boolean {
  const before = current.intake?.url;
  if (!before || !intake?.url) return false;
  return (
    intake.url !== before &&
    intake.reference_url !== before &&
    !intake.source_urls?.includes(before)
  );
}

/** What the customer gave us to find them by. Files and a corrected name do not change it. */
export function businessKey(state: {
  intake?: OnboardingIntake | null;
  brand: Pick<OnboardingBrand, 'website'>;
}): string {
  const { intake } = state;
  return JSON.stringify(
    intake
      ? [
          intake.kind,
          intake.url,
          intake.reference_url ?? null,
          intake.description,
          ...(intake.source_urls ?? []),
        ]
      : [state.brand.website],
  );
}

function siteOf(link: string): string {
  const address = /^https?:\/\//i.test(link) ? link : `https://${link}`;
  return URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, '') : link;
}

/**
 * Whether the business was replaced, and not just described better. Stricter than
 * `namesAnotherBusiness`, because posts made for one business must never be shown to another.
 */
function replacesBusiness(current: OnboardingState, intake: OnboardingState['intake']): boolean {
  if (!intake) return false;
  const before = current.intake;
  if (!before) {
    const { website } = current.brand;
    return Boolean(
      website && intake.kind === 'website' && intake.url && siteOf(intake.url) !== siteOf(website),
    );
  }
  if (before.url) return !intake.url || namesAnotherBusiness(current, intake);
  if (before.description && !intake.description?.includes(before.description)) return true;
  // One of several businesses with that name was picked: it comes with a link and its own name.
  return (
    Boolean(intake.url) &&
    intake.brand_name !== before.brand_name &&
    intake.brand_name !== current.brand.name
  );
}

type BusinessChoice = Pick<OnboardingState, 'onboardingChoiceId' | 'onboardingChoice'>;

function resolveBusinessChoice(
  current: OnboardingState,
  patch: OnboardingPatch,
  next: OnboardingState,
): BusinessChoice {
  let { onboardingChoiceId, onboardingChoice }: BusinessChoice = replacesBusiness(
    current,
    patch.intake,
  )
    ? { onboardingChoiceId: null, onboardingChoice: null }
    : current;

  const yes = patch.confirmBusiness;
  if (yes && yes.business === businessKey(next)) {
    // Saying yes again, here or on another device, keeps the first yes and the photos chosen since.
    onboardingChoice = {
      business: yes.business,
      direction: onboardingChoice?.direction ?? null,
      firstBusiness: onboardingChoice?.firstBusiness ?? onboardingChoiceId === undefined,
    };
    onboardingChoiceId ??= yes.choiceId;
  }
  const chosen = patch.chooseDirection;
  if (chosen && onboardingChoice && chosen.choiceId === onboardingChoiceId) {
    onboardingChoice = { ...onboardingChoice, direction: chosen.direction };
  }
  return { onboardingChoiceId, onboardingChoice };
}

/** The customer's yes, while the business is still the one they said it about. */
export function confirmedBusiness(state: OnboardingState) {
  const { onboardingChoiceId: id, onboardingChoice: choice } = state;
  return id && choice?.business === businessKey(state) ? { id, direction: choice.direction } : null;
}

/**
 * Whether posts the brand has were made for the business in this draft. Two ids that differ never
 * match. Posts from before ids existed belong to the first business set up here, and to no later one.
 */
export function ownsPosts(state: OnboardingState, run: { onboardingChoiceId?: string }): boolean {
  const { onboardingChoiceId: id, onboardingChoice: choice } = state;
  // A draft from before ids existed, or a teammate's who was never asked, has nothing to compare.
  if (id === undefined) return true;
  if (run.onboardingChoiceId === undefined) return choice?.firstBusiness ?? false;
  return run.onboardingChoiceId === id;
}

function resolveBrandPatch(
  current: OnboardingState,
  patch: OnboardingPatch,
): Pick<OnboardingState, 'correctedFields'> & { brand: OnboardingPatch['brand'] } {
  const correctedFields = namesAnotherBusiness(current, patch.intake)
    ? []
    : (current.correctedFields ?? []);
  if (!patch.brand) return { brand: undefined, correctedFields };

  const origin = originOf(patch);
  const written = BRAND_FIELDS.filter((field) => patch.brand?.[field] !== undefined);
  if (origin === 'customer') {
    return {
      brand: patch.brand,
      correctedFields: BRAND_FIELDS.filter(
        (field) => correctedFields.includes(field) || written.includes(field),
      ),
    };
  }
  if (origin === 'system') return { brand: patch.brand, correctedFields };

  const request = patch.previewRequest ?? current.previewRequest;
  if (patch.analysisInputKey && patch.analysisInputKey !== request?.inputKey) {
    return { brand: undefined, correctedFields };
  }
  const allowed = written.filter((field) => !correctedFields.includes(field));
  return {
    brand: Object.fromEntries(allowed.map((field) => [field, patch.brand?.[field]])),
    correctedFields,
  };
}

export function mergeOnboardingState(
  current: OnboardingState,
  incoming: OnboardingPatch,
): OnboardingState {
  const { brand, correctedFields } = resolveBrandPatch(current, incoming);
  const patch: OnboardingPatch = { ...incoming, brand };
  const next: OnboardingState = {
    correctedFields,
    intake: patch.intake === undefined ? (current.intake ?? null) : patch.intake,
    previewRequest:
      patch.previewRequest === undefined ? (current.previewRequest ?? null) : patch.previewRequest,
    catalogCompleted: current.catalogCompleted ?? false,
    step: current.step,
    brand: { ...current.brand },
    documents: [...current.documents],
    connections: { ...current.connections },
    members: [...current.members],
    invites: [...current.invites],
    completedAt: current.completedAt ?? null,
    emailReportOptIn: current.emailReportOptIn ?? true,
    selectedInspiration: current.selectedInspiration ?? null,
    preview: current.preview ?? null,
  };

  if (patch.catalogCompleted !== undefined) next.catalogCompleted = patch.catalogCompleted;
  if (patch.step !== undefined) {
    next.step = clampStep(patch.step);
  }

  if (patch.brand) {
    next.brand = {
      name: patch.brand.name ?? next.brand.name,
      industry: patch.brand.industry ?? next.brand.industry,
      brandVoice:
        patch.brand.brandVoice === undefined ? next.brand.brandVoice : patch.brand.brandVoice,
      brandVoiceTags: patch.brand.brandVoiceTags ?? next.brand.brandVoiceTags,
      targetAudience:
        patch.brand.targetAudience === undefined
          ? next.brand.targetAudience
          : patch.brand.targetAudience,
      timezone: patch.brand.timezone ?? next.brand.timezone,
      website:
        patch.brand.website === undefined
          ? (next.brand.website ?? null)
          : (patch.brand.website ?? null),
      logoPath:
        patch.brand.logoPath === undefined
          ? (next.brand.logoPath ?? null)
          : (patch.brand.logoPath ?? null),
      colors: patch.brand.colors ?? next.brand.colors,
      typography: patch.brand.typography
        ? {
            primary: patch.brand.typography.primary ?? null,
            secondary: patch.brand.typography.secondary ?? null,
          }
        : next.brand.typography,
      values: patch.brand.values ?? next.brand.values,
      tagline: patch.brand.tagline === undefined ? next.brand.tagline : patch.brand.tagline,
      overview: patch.brand.overview === undefined ? next.brand.overview : patch.brand.overview,
      readiness: patch.brand.readiness === undefined ? next.brand.readiness : patch.brand.readiness,
      understanding:
        patch.brand.understanding === undefined
          ? next.brand.understanding
          : patch.brand.understanding,
      audits: patch.brand.audits === undefined ? next.brand.audits : patch.brand.audits,
    };
  }

  if (patch.documents) {
    next.documents = patch.documents;
  }

  if (patch.connections) {
    for (const key of PLATFORM_KEYS) {
      const update = patch.connections[key];
      if (!update) continue;
      const existing = next.connections[key] ?? {
        connected: false,
        accountId: null,
        accounts: [],
        integrationIds: [],
        lastSyncedAt: null,
      };
      next.connections[key] = {
        connected: update.connected ?? existing.connected,
        accountId:
          update.accountId !== undefined
            ? (update.accountId ?? null)
            : (existing.accountId ?? null),
        accounts: update.accounts ?? existing.accounts,
        integrationIds: update.integrationIds ?? existing.integrationIds ?? [],
        lastSyncedAt:
          update.lastSyncedAt !== undefined
            ? (update.lastSyncedAt ?? null)
            : (existing.lastSyncedAt ?? null),
      };
    }
  }

  if (patch.members) {
    next.members = patch.members;
  }

  if (patch.invites) {
    next.invites = patch.invites;
  }

  if (patch.completedAt !== undefined) {
    next.completedAt = patch.completedAt ?? null;
  }

  if (patch.emailReportOptIn !== undefined) {
    next.emailReportOptIn = patch.emailReportOptIn;
  }

  if (patch.selectedInspiration !== undefined) {
    next.selectedInspiration = patch.selectedInspiration ?? null;
  }

  if (patch.preview !== undefined) {
    next.preview = patch.preview ?? null;
  }

  return onboardingStateSchema.parse({
    ...next,
    ...resolveBusinessChoice(current, incoming, next),
  });
}

export function isOnboardingComplete(state: OnboardingState): boolean {
  return Boolean(state.completedAt);
}

export function serializeOnboardingMetadata(metadata: OnboardingMetadata): string {
  const json = JSON.stringify(metadata);
  const compressed = compressToEncodedURIComponent(json);
  return compressed ?? json;
}
