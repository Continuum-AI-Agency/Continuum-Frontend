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

export const creativeInputSchema = z
  .object({
    title: key,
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
    const targets = input.placements.flatMap((item) => (item.draftId ? [item.draftId] : []));
    if (new Set(targets).size !== targets.length)
      ctx.addIssue({ code: 'custom', message: 'Each existing draft can be updated once' });
    if (new TextEncoder().encode(JSON.stringify(input)).byteLength > 128 * 1024)
      ctx.addIssue({ code: 'custom', message: 'Proposal too large' });
  });
export type CreativeInput = z.infer<typeof creativeInputSchema>;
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
    action: z.enum(['run', 'place', 'schedule', 'publish', 'reject']),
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
