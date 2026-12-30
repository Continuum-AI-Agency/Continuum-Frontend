import { z } from 'zod';
import {
  type BrandBookPieceKind,
  brandBookPieceKindSchema,
  CANVAS_VISUAL_PIECES,
} from '../ai-studio/brand-enforcement';
import { studioNodeSignatureFields } from '../ai-studio/node-registry';
import { OMNI_GEN_MODEL_ID, omniResolutionSchema } from '../ai-studio/omni-gen';
import { pipelineQuoteSchema } from '../ai-studio/pipeline-quote';
import {
  createNodeData,
  getVideoGeneratorDurations,
  getVideoGeneratorResolutions,
  isVideoGeneratorModel,
  resolveVideoGeneratorModel,
  type StudioNodeType,
} from '../ai-studio/workflow-graph';
import { connectSpecSchema, nodeSpecSchema } from '../ai-studio/workflow-spec';
import { publishPlatformSchema } from './publishing';

// Only a result with this projection renders as a Canvas context card.
export const creativeContextRoomSchema = z
  .object({
    roomId: z.string().min(1),
    total: z.number().int().nonnegative(),
    nodes: z.array(z.object({ selected: z.boolean() })).max(64),
  })
  .refine(({ nodes, total }) => nodes.length <= total);

// Publishing and account changes have separate approvals and cannot be Canvas recipes.
export const CREATIVE_NODE_TYPES = [
  'string',
  'note',
  'nanoGen',
  'videoGen',
  'omniGen',
  'image',
  'video',
  'audio',
  'element',
  'action',
  'direction',
  'sequence',
  'timelineEditor',
  'fastCut',
  'frameExtract',
  'layerEditor',
  'lipSync',
  'extendVideo',
  'hyperframesAgent',
] as const satisfies readonly StudioNodeType[];

/**
 * Data a script may set: a node's creative recipe (its contract signature fields) plus the
 * prompt and display fields every type shares. Everything else — produced media, storage paths,
 * run state, storyboard approvals, revision pins, sessions — is written by the system or by a
 * person, so a script that sets it is refused rather than trusted.
 */
const SHARED_DATA_KEYS = [
  'label',
  'value',
  'prompt',
  'positivePrompt',
  'negativePrompt',
  'promptMode',
  'model',
  'aspectRatio',
  'resolution',
  'durationSeconds',
  'referenceMode',
  'elementId',
  'energy',
  'useIntent',
  'sequence',
] as const;
/**
 * Keys a type takes beyond its signature recipe. Each is validated by `creativeNodeDataIssues`.
 * - note: `content` is the canonical field the Canvas renders (restricted HTML); `text` is the
 *   older plain-text spelling scripts still send. Both land as safe `content`.
 * - videoGen / omniGen: the brand scope. Kept OUT of their signature fields on purpose: the
 *   signature is a positional join, and a new member would mark every saved clip stale.
 * - sequence: its sound settings. frameExtract: which frame.
 */
const EXTRA_DATA_KEYS: Partial<Record<StudioNodeType, readonly string[]>> = {
  note: ['content', 'text'],
  videoGen: ['brandBookPieces'],
  omniGen: ['brandBookPieces'],
  sequence: ['musicGainDb', 'clipAudio'],
  frameExtract: ['selector', 'timestampSec'],
};
export const creativeDataKeys = (type: StudioNodeType): ReadonlySet<string> =>
  new Set([
    ...SHARED_DATA_KEYS,
    ...(studioNodeSignatureFields(type) ?? []),
    ...(EXTRA_DATA_KEYS[type] ?? []),
  ]);

/**
 * How much of the brand book a generator follows. `light` is the default for an Organic proposal
 * (visual cues only), `strict` sends the whole book with the logo guard, `off` sends none.
 */
export const CREATIVE_BRAND_SCOPES = {
  light: CANVAS_VISUAL_PIECES,
  strict: ['full'],
  off: [],
} as const satisfies Record<string, readonly BrandBookPieceKind[]>;
export type CreativeBrandScope = keyof typeof CREATIVE_BRAND_SCOPES | 'custom';
export const CREATIVE_BRAND_SCOPE_TYPES: ReadonlySet<StudioNodeType> = new Set([
  'nanoGen',
  'videoGen',
  'omniGen',
]);
/** The named scope a piece list is, or `custom` for any other valid selection. */
export function creativeBrandScope(pieces: readonly BrandBookPieceKind[]): CreativeBrandScope {
  const key = [...pieces].sort().join(',');
  for (const [scope, preset] of Object.entries(CREATIVE_BRAND_SCOPES))
    if ([...preset].sort().join(',') === key) return scope as CreativeBrandScope;
  return 'custom';
}

// ── Note content ────────────────────────────────────────────────────────────────────────────
// A note renders `content` as HTML in a contentEditable. Only formatting tags survive, rewritten
// bare (their attributes dropped); every other tag is dropped and every stray `<`, `>`, `&` or
// quote is escaped, so no attribute, script or handler can reach the DOM whoever wrote it.
export const NOTE_CONTENT_MAX_CHARS = 8000;
const NOTE_TAG = /^<\/?(b|strong|i|em|u|br|div|p)(?=[\s/>])[^<>]*>$/i;
const NOTE_TOKEN =
  /<\/?[a-z][^<>]*>|[<>"']|&(?!(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});)/gi;
const ESCAPED: Record<string, string> = {
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&#39;',
};
/** Plain text as note content that displays exactly that text. */
export const noteContentFromText = (text: string): string =>
  text.replace(/[<>&"']/g, (char) => ESCAPED[char] ?? char);
/** Stored or proposed note HTML reduced to inert formatting. Idempotent. */
export const safeNoteContent = (html: string): string =>
  html.replace(NOTE_TOKEN, (token) => {
    const escaped = ESCAPED[token];
    if (escaped) return escaped;
    const tag = NOTE_TAG.exec(token);
    if (!tag) return '';
    const name = tag[1]!.toLowerCase();
    return name === 'br' ? '<br>' : token.startsWith('</') ? `</${name}>` : `<${name}>`;
  });
/** What a saved note shows: canonical `content`, else a legacy plain `text`, made safe. */
export function readNoteContent(data: Record<string, unknown> | undefined): string {
  if (typeof data?.content === 'string' && data.content) return safeNoteContent(data.content);
  if (typeof data?.text === 'string') return noteContentFromText(data.text);
  return '';
}

/**
 * A proposed clip length becomes one the node's model renders: the shortest offered length that
 * covers it, else the longest (named in `notes`). A model or resolution the node cannot use is
 * an `issue`, never a silent default. `current` is the saved node an edit applies to; without
 * it the type's defaults are the base, as for a node a proposal creates.
 */
export function fitCreativeVideoSettings(
  type: StudioNodeType,
  data: Record<string, unknown>,
  current?: Record<string, unknown>,
): { data: Record<string, unknown>; notes: string[]; issues: string[] } {
  const notes: string[] = [];
  const issues: string[] = [];
  if (type !== 'videoGen' && type !== 'omniGen') return { data, notes, issues };
  // A new node starts from its type's defaults (today's default model), a saved one from itself.
  const merged = { ...(current ?? createNodeData(type).data), ...data };
  if (
    'model' in data &&
    (type === 'omniGen' ? data.model !== OMNI_GEN_MODEL_ID : !isVideoGeneratorModel(data.model))
  )
    return { data, notes, issues: [`"${String(data.model)}" is not a ${type} model.`] };
  const model =
    type === 'omniGen' ? OMNI_GEN_MODEL_ID : resolveVideoGeneratorModel({ type, data: merged });
  const next = { ...data };
  if ('durationSeconds' in data) {
    const requested = data.durationSeconds;
    const offered = getVideoGeneratorDurations(model);
    if (typeof requested !== 'number' || !Number.isFinite(requested) || requested <= 0)
      issues.push(`durationSeconds is a length in seconds: ${offered.join(', ')}.`);
    else if (!offered.includes(requested)) {
      const fitted = offered.find((seconds) => seconds >= requested) ?? offered.at(-1)!;
      notes.push(`durationSeconds ${requested} is not offered by ${model} — using ${fitted}s`);
      next.durationSeconds = fitted;
    }
  }
  if ('resolution' in data) {
    const offered: readonly string[] =
      type === 'omniGen' ? omniResolutionSchema.options : getVideoGeneratorResolutions(model);
    if (typeof data.resolution !== 'string' || !offered.includes(data.resolution))
      issues.push(`resolution on ${model} is one of ${offered.join(', ')}.`);
  }
  return { data: next, notes, issues };
}

/**
 * Why a proposed node's settable data is wrong for its type, one sentence per problem. Shared by
 * the script builder (immediate refusal) and the proposal schema (server).
 */
export function creativeNodeDataIssues(
  type: StudioNodeType,
  data: Record<string, unknown> | undefined,
  current?: Record<string, unknown>,
): string[] {
  const issues: string[] = [];
  if (!data) return issues;
  if (type === 'frameExtract') {
    const { selector, timestampSec } = data;
    if (
      (selector !== undefined &&
        selector !== 'first' &&
        selector !== 'last' &&
        selector !== 'timestamp') ||
      (selector === 'timestamp' && timestampSec === undefined) ||
      (timestampSec !== undefined &&
        (typeof timestampSec !== 'number' || !Number.isFinite(timestampSec) || timestampSec < 0))
    )
      issues.push('Choose first, last or timestamp with a non-negative time in seconds.');
  }
  if (type === 'note') {
    if ('text' in data && 'content' in data)
      issues.push('Write a note as content or text, not both.');
    for (const key of ['text', 'content'])
      if (
        key in data &&
        (typeof data[key] !== 'string' || (data[key] as string).length > NOTE_CONTENT_MAX_CHARS)
      )
        issues.push(`A note's ${key} is text up to ${NOTE_CONTENT_MAX_CHARS} characters.`);
  }
  const video = fitCreativeVideoSettings(type, data, current);
  issues.push(...video.issues);
  if (video.notes.length) issues.push(...video.notes.map((note) => note.replace(/ — .*/, '.')));
  if ('brandBookPieces' in data && CREATIVE_BRAND_SCOPE_TYPES.has(type)) {
    const pieces = brandBookPieceKindSchema.array().max(8).safeParse(data.brandBookPieces);
    if (!pieces.success || new Set(pieces.data).size !== pieces.data.length)
      issues.push(
        `brandBookPieces is light ${JSON.stringify(CREATIVE_BRAND_SCOPES.light)}, strict ["full"], off [] or distinct pieces from ${brandBookPieceKindSchema.options.join(', ')}.`,
      );
  }
  return issues;
}

/** A note's agent-written text or content becomes the canonical, safe `content` only. */
export function canonicalCreativeNodeData(
  type: StudioNodeType,
  data: Record<string, unknown>,
): Record<string, unknown> {
  if (type !== 'note' || !('text' in data || 'content' in data)) return data;
  const { text, content, ...rest } = data;
  return {
    ...rest,
    content:
      typeof content === 'string'
        ? safeNoteContent(content)
        : noteContentFromText(typeof text === 'string' ? text : ''),
  };
}

export const CREATIVE_WORKSPACE_ROUTE = '/api/organic/agent/workspace';
const key = z.string().trim().min(1).max(200);
export const creativeWorkspaceContextSchema = z
  .object({
    brandId: key,
    sessionId: key,
    roomId: z.string().uuid(),
    selection: z.array(key).max(32).default([]),
  })
  .strict();
export type CreativeWorkspaceContext = z.infer<typeof creativeWorkspaceContextSchema>;
/**
 * One destination of a proposal. Without `draftId` the placement makes a NEW Planner draft.
 * With it, the placement UPDATES that existing draft in place: the server resolves the draft,
 * checks it is the brand's and still reads the platform, account and time named here, and pins
 * the revision it was reviewed at (`draftRevision`, the row's `updated_at`). A later change to
 * the draft refuses the placement instead of overwriting it or making a second draft.
 */
export const creativePlacementSchema = z
  .object({
    ref: key,
    caption: z.string().trim().min(1).max(10000),
    accountId: key,
    platform: publishPlatformSchema,
    scheduledAt: z.string().datetime({ offset: true }),
    draftId: z.string().uuid().optional(),
    draftRevision: key.optional(),
  })
  .strict()
  .refine((p) => p.draftRevision === undefined || p.draftId !== undefined, {
    message: 'A draft revision needs the draft it belongs to',
    path: ['draftRevision'],
  });
export type CreativePlacement = z.infer<typeof creativePlacementSchema>;
/** True when the placement updates an existing Planner draft rather than making a new one. */
export const updatesExistingDraft = (placement: Pick<CreativePlacement, 'draftId'>): boolean =>
  placement.draftId !== undefined;
const creativeEditTarget = key.refine(
  (ref) => !Object.hasOwn(Object.prototype, ref),
  'Reserved node reference',
);
const editorOperations = z.array(z.record(z.string(), z.unknown())).min(1).max(64);
export const creativeEditSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('edit'),
      ref: creativeEditTarget,
      data: z.record(z.string(), z.unknown()),
    })
    .strict(),
  z
    .object({ kind: z.literal('layers'), ref: creativeEditTarget, operations: editorOperations })
    .strict(),
  z
    .object({ kind: z.literal('timeline'), ref: creativeEditTarget, operations: editorOperations })
    .strict(),
]);
export type CreativeEdit = z.infer<typeof creativeEditSchema>;

/**
 * The piece a variation starts from. The script names where it is — a node already in the room, a
 * Library asset, or a Planner post — and the server resolves the rest: the exact `assetId` and
 * `versionId` the proposal was reviewed at, and a post's own `text` and `date`. A variation is
 * wired from it by the ref `CREATIVE_BASE_REF`. Its thumbnail is read from the Library with the
 * pinned ids: signed links expire, so none is stored here.
 */
export const CREATIVE_BASE_REF = 'base';
export const creativeBaseSchema = z
  .object({
    media: z.enum(['image', 'video']),
    /** What the card calls it: "Variation of <label>". */
    label: z.string().trim().min(1).max(200),
    nodeId: key.optional(),
    assetId: z.string().uuid().optional(),
    versionId: z.string().uuid().optional(),
    draftId: z.string().uuid().optional(),
    /** Which file of a carousel post, from 0. */
    slide: z.number().int().nonnegative().max(19).optional(),
    text: z.string().max(10000).optional(),
    date: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .refine((base) => !!(base.nodeId || base.assetId || base.draftId), {
    message: 'Name the base piece by nodeId, assetId or draftId',
  })
  .refine((base) => !(base.nodeId && base.draftId), {
    message: 'Name the base piece one way: nodeId or draftId',
  });
export type CreativeBase = z.infer<typeof creativeBaseSchema>;

/**
 * What one piece changes against the base, in the brand's language. Pieces sharing a `group` are
 * the same variation in several formats. A kind no change names stays the same as the base.
 */
export const CREATIVE_CHANGE_KINDS = ['hook', 'photo', 'copy'] as const;
export const creativeVariationSchema = z
  .object({
    ref: key,
    group: z.string().trim().min(1).max(80),
    changes: z
      .array(
        z
          .object({
            kind: z.enum(CREATIVE_CHANGE_KINDS),
            text: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();
export type CreativeVariation = z.infer<typeof creativeVariationSchema>;

/**
 * A campaign destination: the exact ad sets and the ad each piece becomes. Every ad is created
 * PAUSED through Ejecutar after the pieces are made; nothing here turns one on. Meta is the only
 * platform Continuum can create ads on today, so any other is refused before credits are spent.
 */
export const CREATIVE_AD_PLATFORMS = ['meta'] as const;
/**
 * One ad per piece and ad set, plus each ad being replaced: turning them on is one plan, and a plan
 * holds this many steps (EXECUTION_MAX_STEPS). Checked here so nobody pays for pieces it refuses.
 */
export const CREATIVE_CAMPAIGN_AD_LIMIT = 12;
export const creativeCampaignSchema = z
  .object({
    platform: z.enum(CREATIVE_AD_PLATFORMS),
    adAccountId: key,
    campaignId: key,
    campaignName: z.string().trim().min(1).max(400).optional(),
    adSets: z
      .array(z.object({ id: key, name: z.string().trim().min(1).max(400).optional() }).strict())
      .min(1)
      .max(CREATIVE_CAMPAIGN_AD_LIMIT),
    ads: z
      .array(
        z
          .object({
            ref: key,
            name: z.string().trim().min(1).max(400),
            primaryText: z.string().trim().min(1).max(2200),
            headline: z.string().trim().min(1).max(255).optional(),
            description: z.string().trim().min(1).max(255).optional(),
            linkUrl: z.string().url().max(2048).optional(),
            leadFormId: key.optional(),
            /** The live ad this one replaces, paused only once the new one is on. */
            replacesAdId: key.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(CREATIVE_CAMPAIGN_AD_LIMIT),
  })
  .strict()
  .superRefine((campaign, ctx) => {
    const replaced = campaign.ads.flatMap((ad) => ad.replacesAdId ?? []);
    if (
      campaign.ads.length * campaign.adSets.length + new Set(replaced).size >
      CREATIVE_CAMPAIGN_AD_LIMIT
    )
      ctx.addIssue({
        code: 'custom',
        path: ['ads'],
        message: `At most ${CREATIVE_CAMPAIGN_AD_LIMIT} ads per proposal, counting each ad set and each ad replaced`,
      });
    if (new Set(campaign.adSets.map((set) => set.id)).size !== campaign.adSets.length)
      ctx.addIssue({ code: 'custom', path: ['adSets'], message: 'Name each ad set once' });
    if (new Set(campaign.ads.map((ad) => ad.name)).size !== campaign.ads.length)
      ctx.addIssue({ code: 'custom', path: ['ads'], message: 'Give each ad its own name' });
    if (replaced.length && campaign.adSets.length > 1)
      ctx.addIssue({ code: 'custom', path: ['ads'], message: 'A replacement goes in one ad set' });
    if (new Set(replaced).size !== replaced.length)
      ctx.addIssue({ code: 'custom', path: ['ads'], message: 'Replace each ad once' });
  });
export type CreativeCampaign = z.infer<typeof creativeCampaignSchema>;

export const creativeInputSchema = z
  .object({
    title: key,
    /** One line with the conclusion, in the brand's language: "3 square images for Thursday". */
    summary: z.string().trim().min(1).max(200).optional(),
    base: creativeBaseSchema.optional(),
    variations: z.array(creativeVariationSchema).min(1).max(32).optional(),
    campaign: creativeCampaignSchema.optional(),
    nodes: z.array(nodeSpecSchema).max(50),
    edits: z.array(creativeEditSchema).min(1).max(32).optional(),
    connections: z.array(connectSpecSchema.extend({ fromHandle: key.optional() })).max(100),
    placements: z.array(creativePlacementSchema).max(50),
  })
  .strict()
  .superRefine((input, ctx) => {
    for (const [index, node] of input.nodes.entries())
      for (const message of creativeNodeDataIssues(node.type as StudioNodeType, node.data))
        ctx.addIssue({ code: 'custom', path: ['nodes', index, 'data'], message });
    const refs = new Set(input.nodes.map((n) => n.ref));
    if (refs.size !== input.nodes.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate canvas reference' });
    const edits = input.edits ?? [];
    if (!refs.size && !edits.length)
      ctx.addIssue({ code: 'custom', message: 'Provide a node or edit' });
    if (new Set(edits.map((e) => e.ref)).size !== edits.length)
      ctx.addIssue({ code: 'custom', message: 'Use one edit batch per target' });
    for (const edit of edits) refs.add(edit.ref);
    for (const item of input.placements)
      if (!refs.has(item.ref))
        ctx.addIssue({ code: 'custom', message: 'Unknown placement reference' });
    if (input.base && refs.has(CREATIVE_BASE_REF))
      ctx.addIssue({ code: 'custom', message: `"${CREATIVE_BASE_REF}" names the base piece` });
    if (input.variations && !input.base)
      ctx.addIssue({ code: 'custom', message: 'A variation needs the piece it starts from' });
    const varied = input.variations?.map((item) => item.ref) ?? [];
    if (new Set(varied).size !== varied.length)
      ctx.addIssue({ code: 'custom', message: 'Describe each variation piece once' });
    if (varied.some((ref) => !refs.has(ref)))
      ctx.addIssue({ code: 'custom', message: 'Unknown variation reference' });
    // One approval delivers one way: a batch is posts or ads, never both.
    if (input.campaign && input.placements.length)
      ctx.addIssue({ code: 'custom', message: 'Propose posts and campaign ads separately' });
    if (input.campaign?.ads.some((ad) => !refs.has(ad.ref)))
      ctx.addIssue({ code: 'custom', message: 'Unknown ad reference' });
    const targets = input.placements.flatMap((item) => (item.draftId ? [item.draftId] : []));
    if (new Set(targets).size !== targets.length)
      ctx.addIssue({ code: 'custom', message: 'Each existing draft can be updated once' });
    if (new TextEncoder().encode(JSON.stringify(input)).byteLength > 128 * 1024)
      ctx.addIssue({ code: 'custom', message: 'Proposal too large' });
  });
export type CreativeInput = z.infer<typeof creativeInputSchema>;

/** Derived, never stored, so it cannot disagree with the batch: a base makes it a variation. */
export const creativeKindOf = (input: Pick<CreativeInput, 'base'>): 'new' | 'variation' =>
  input.base ? 'variation' : 'new';
/** Where the pieces go once made; null when they stay in the room. */
export const creativeDestinationOf = (
  input: Pick<CreativeInput, 'campaign' | 'placements'>,
): 'organic_post' | 'campaign_ad' | null =>
  input.campaign ? 'campaign_ad' : input.placements.length ? 'organic_post' : null;
/** Saved room nodes the new pieces look at without starting from them. */
export function creativeReferencesOf(
  input: Pick<CreativeInput, 'nodes' | 'connections' | 'base'>,
): string[] {
  const own = new Set([
    ...input.nodes.map((node) => node.ref),
    CREATIVE_BASE_REF,
    ...(input.base?.nodeId ? [input.base.nodeId] : []),
  ]);
  return [...new Set(input.connections.map((edge) => edge.from_ref))].filter(
    (ref) => !own.has(ref),
  );
}
/** The room in Canvas. Without a session the reader's own conversation opens. */
export function creativeCanvasPath(roomId: string, sessionId?: string | null): string {
  const query = new URLSearchParams({ roomId, panes: 'chat,canvas' });
  if (sessionId) query.set('sessionId', sessionId);
  return `/organic?${query.toString()}`;
}
/**
 * The input fields added on 2026-12-29. A client parses the proposal strictly, so one built
 * before them rejects the whole card: the workspace route sends them only when asked
 * (`?request=1`), and keeps them when a client that never saw them revises.
 */
export const CREATIVE_REQUEST_QUERY = 'request';
export const CREATIVE_REQUEST_FIELDS = ['summary', 'base', 'variations', 'campaign'] as const;
export const creativeReceiptSchema = z
  .object({
    status: key,
    ref: key.optional(),
    draftId: key.optional(),
    revision: key.optional(),
    assetId: key.optional(),
    versionId: key.optional(),
    runId: key.optional(),
  })
  .strict();
export type CreativeExecutionReceipt = z.infer<typeof creativeReceiptSchema>;
/**
 * What the review step found before any spend, one note per piece. Advisory only: a note never
 * blocks a decision or edits the proposal; the person reads it and changes the piece or not.
 * - repeatedCaption / repeatedHook / repeatedScene: this piece reads almost the same as `other`
 *   (a different piece, not a cross-post of the same output and not a labelled A/B variant).
 * - unsourcedFigure / unsourcedPromo: `text` is a figure or offer this session's evidence does not
 *   carry and the person did not type.
 * - internalText: `text` is a heading, placeholder, instruction or internal id in public copy.
 * `slots` are the placement indexes the note is about; empty for a node-only note.
 */
export const CREATIVE_REVIEW_KINDS = [
  'repeatedCaption',
  'repeatedHook',
  'repeatedScene',
  'unsourcedFigure',
  'unsourcedPromo',
  'internalText',
] as const;
export const creativeReviewNoteSchema = z
  .object({
    kind: z.enum(CREATIVE_REVIEW_KINDS),
    ref: key,
    slots: z.array(z.number().int().nonnegative()).max(50),
    other: key.optional(),
    otherSlot: z.number().int().nonnegative().optional(),
    text: z.string().max(120).optional(),
  })
  .strict();
export type CreativeReviewNote = z.infer<typeof creativeReviewNoteSchema>;
export const creativeReviewSchema = z
  .object({
    notes: z.array(creativeReviewNoteSchema).max(48),
    // Figures the person typed or this session's evidence carried, so a later revision on
    // another process, where the in-memory evidence is absent, does not flag them again.
    sourced: z.array(z.string().max(40)).max(64),
  })
  .strict();
export type CreativeReview = z.infer<typeof creativeReviewSchema>;
const proposalRecord = z
  .object({
    id: z.string().uuid(),
    sessionId: key,
    roomId: z.string().uuid(),
    revision: z.number().int().positive(),
    baseRevision: z.number().int().nonnegative(),
    status: z.enum([
      'proposed',
      'applying',
      'running',
      'placed',
      'delivered',
      'rejected',
      'failed',
    ]),
    input: creativeInputSchema,
    quote: pipelineQuoteSchema.nullable(),
    editReview: z
      .array(
        z
          .object({
            ref: key,
            label: key,
            summary: z.string().max(4096),
            fingerprint: z.string().max(512).optional(),
            effect: z
              .object({ actionId: key, config: z.record(z.string(), z.unknown()) })
              .strict()
              .optional(),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    review: creativeReviewSchema.optional(),
    refToId: z.record(z.string(), z.string()),
    // Server result only. The same proposal still owns the complete placement batch.
    retryRefs: z.array(key).min(1).max(50).optional(),
    receipts: z.array(creativeReceiptSchema),
    /** Credits the finished runs were billed, all attempts together. Absent: not known yet. */
    spent: z.object({ credits: z.number().int().nonnegative() }).strict().optional(),
    /** The Ejecutar plan that created the paused ads. */
    executionId: key.optional(),
    error: z.string().max(500).optional(),
  })
  .strict();
// A comparison is review material only. It cannot recursively carry history or execution receipts.
export const creativeProposalSchema = proposalRecord.extend({
  previous: proposalRecord
    .pick({ revision: true, baseRevision: true, input: true, quote: true, editReview: true })
    .optional(),
});
export type CreativeProposal = z.infer<typeof creativeProposalSchema>;
export const creativeDecisionSchema = z
  .object({
    id: z.string().uuid(),
    revision: z.number().int().positive(),
    // `campaign` files the paused ads in Ejecutar, so only Live's project route takes it.
    action: z.enum(['run', 'place', 'schedule', 'publish', 'campaign', 'reject']),
  })
  .strict();
export type CreativeDecision = z.infer<typeof creativeDecisionSchema>;
export const creativeWorkspaceRequestSchema = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('bind'), context: creativeWorkspaceContextSchema }).strict(),
  z.object({ operation: z.literal('read'), brandId: key, sessionId: key }).strict(),
  z
    .object({
      operation: z.literal('revise'),
      context: creativeWorkspaceContextSchema,
      id: z.string().uuid(),
      revision: z.number().int().positive(),
      input: creativeInputSchema,
    })
    .strict(),
  z
    .object({
      operation: z.literal('decide'),
      context: creativeWorkspaceContextSchema,
      decision: creativeDecisionSchema,
    })
    .strict(),
]);
export type CreativeWorkspaceRequest = z.infer<typeof creativeWorkspaceRequestSchema>;
/**
 * Free sketches of an open proposal ("boceto gratis", approved 2026-12-28), drawn before anything
 * is spent. Sketches are never saved to the Library and cost 0 credits.
 * - A piece that keeps its photo (text, logo and button layers over a Library photo) is drawn by
 *   the same compositor the approval uses: `provisional: false`, and the sketch IS the finished
 *   piece.
 * - A piece whose photo the run will generate is a greyed stand-in photo, labelled on the image
 *   itself ("Foto provisional" / "Stand-in photo", in the brand's language): `provisional: true`.
 *   No layer is drawn over a photo the same batch generates (decided 2026-12-28).
 * - `photo`: where the pixels came from. `final` is the exact base photo. `existing` is the
 *   output the node holds today, `reference` an image wired into the generator, `library` a
 *   Library photo found by text search on the prompt, `neutral` a flat grey.
 * - `layers`: the piece's layers bottom first; `final` says the layer is drawn exactly as it will
 *   be (text, logo, button), false when its pixels are a stand-in (the stand-in photo itself,
 *   named by its label).
 * - `url`: a short-lived signed link (`expiresAt`). Re-read the workspace for a fresh one.
 */
export const CREATIVE_SKETCH_LIMIT = 8;
/** Ask for sketches with `?sketches=1` on the workspace route; other clients never get them. */
export const CREATIVE_SKETCHES_QUERY = 'sketches';
export const creativeSketchPhotoSchema = z.enum([
  'final',
  'existing',
  'reference',
  'library',
  'neutral',
]);
export type CreativeSketchPhoto = z.infer<typeof creativeSketchPhotoSchema>;
export const creativeSketchSchema = z
  .object({
    ref: key,
    url: z.string().url().max(4096),
    width: z.number().int().positive().max(4096),
    height: z.number().int().positive().max(4096),
    provisional: z.boolean(),
    photo: creativeSketchPhotoSchema,
    layers: z
      .array(z.object({ name: z.string().min(1).max(120), final: z.boolean() }).strict())
      .max(20),
  })
  .strict();
export type CreativeSketch = z.infer<typeof creativeSketchSchema>;
/**
 * `pending`: the proposal landed and its sketches are still being drawn; read again shortly.
 * `ready`: `items` are drawn (possibly fewer than the pieces: video, unreadable pieces and those
 * past the cap are `skipped`). `unavailable`: no sketch can be drawn for this revision (a batch
 * of only video says so with its counts).
 * - `skipped`: pieces with no sketch, for any reason.
 * - `skippedVideos`: how many of `skipped` are video (a generated clip or a timeline cut). Video
 *   is never sketched; show the count ("1 vídeo sin boceto") so no piece goes unmentioned.
 */
export const creativeSketchesSchema = z
  .object({
    status: z.enum(['pending', 'ready', 'unavailable']),
    items: z.array(creativeSketchSchema).max(CREATIVE_SKETCH_LIMIT),
    skipped: z.number().int().nonnegative().max(50).optional(),
    skippedVideos: z.number().int().nonnegative().max(50).optional(),
    expiresAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();
export type CreativeSketches = z.infer<typeof creativeSketchesSchema>;
/** The proposal as the route shows it. A stored proposal never carries sketches. */
export const creativeProposalViewSchema = creativeProposalSchema.extend({
  previews: creativeSketchesSchema.optional(),
});
export type CreativeProposalView = z.infer<typeof creativeProposalViewSchema>;
export const creativeWorkspaceResponseSchema = z
  .object({
    roomId: z.string().uuid().nullable(),
    proposal: creativeProposalViewSchema.nullable(),
  })
  .strict();
