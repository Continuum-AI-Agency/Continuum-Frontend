// The creative card's facts (option A, "ficha", owner-approved 2026-12-28), read from the engine's
// proposal and nothing else. No words here (copy.ts says them in the brand's language) and no
// arithmetic on money: the price is the engine's quote as it stands — 1 credit is one minor unit
// of its USD quote, so the card's number is `worst_case_minor` itself, which for organic runs
// (one attempt) is also the expected figure.
//
// A proposal filed since 2026-12-29 says what was asked for: `summary`, `base`, `variations` and
// `campaign` (CREATIVE_REQUEST_FIELDS), and those are read as they are. An older one carries none of
// them and is still read by derivation: the base is a wire the proposal did not make (or the piece it
// edits), and pieces that run the same prompt at another aspect ratio are one variation in several
// formats. In both, the hook and the copy of a piece come from the text that posts it
// (`placements[].caption`, a campaign ad's `primaryText`) and its format from the node's
// `aspectRatio`. What the proposal does not carry is left out rather than guessed; FICHA_GAPS
// names it.

import {
  CREATIVE_BASE_REF,
  CREATIVE_CHANGE_KINDS,
  CREATIVE_REQUEST_FIELDS,
  type CreativeBase,
  type CreativeProposal,
  type CreativeSketches,
  type CreativeStepFailure,
  type CreativeVariation as CreativeVariationInput,
  creativeDestinationOf,
  creativeKindOf,
  creativeStepFailureOf,
  plannerDraftHref,
  type PublishPlatform,
} from '@continuum/contracts';

export type CreativePhase =
  | 'review'
  | 'applying'
  | 'creating'
  | 'ready'
  | 'placed'
  | 'delivered'
  | 'rejected'
  | 'failed';

export type CreativePieceKind = 'image' | 'video' | 'layout' | 'other';

export type CreativePiece = {
  ref: string;
  type: string;
  kind: CreativePieceKind;
  label: string | null;
  /** The text the generator runs with (its own prompt, else the text wired into it). */
  prompt: string | null;
  model: string | null;
  aspectRatio: string | null;
  durationSeconds: number | null;
  /** The opening of the caption that posts this piece; null while nothing posts it. */
  hook: string | null;
  /** That caption in full. */
  copy: string | null;
  /** Placements that post this piece. */
  slots: number;
};

export type CreativeChange = CreativeVariationInput['changes'][number];
export type CreativeChangeKind = CreativeChange['kind'];

/** One variation: the pieces of one `group` (or, in an older proposal, of one prompt). */
export type CreativeVariation = {
  /** 1-based, in the order the proposal names its pieces. */
  index: number;
  refs: string[];
  hook: string | null;
  formats: string[];
  /** What it changes against the base, as the proposal says it; absent when it says nothing. */
  changes?: CreativeChange[];
};

/** The piece the new ones start from. The Library pins come only with `input.base`. */
export type CreativeFichaBase = {
  ref: string;
  label: string | null;
  /** The base post's own text; for an edit, the engine's review of it. */
  summary: string | null;
} & Partial<Pick<CreativeBase, 'media' | 'assetId' | 'versionId' | 'date'>>;

/** The ads the finished pieces become, every one created paused. */
export type CreativeFichaCampaign = {
  name: string | null;
  adSets: { id: string; name: string }[];
  /** Ads to create: one per piece and ad set. */
  ads: number;
  /** Pieces that must be ready before they can be sent. */
  pieces: number;
  /** Each new ad that takes over from a live one. The proposal names the live one by id only. */
  replaces: { name: string; adId: string }[];
};

export type CreativeFicha = {
  id: string;
  revision: number;
  phase: CreativePhase;
  /** The conclusion in one line: `summary`, else the proposal's title. */
  title: string;
  /** Null when the proposal does not say (an older one, or one that only edits the Canvas). */
  kind: 'new' | 'variation' | null;
  pieces: CreativePiece[];
  variations: CreativeVariation[];
  base: CreativeFichaBase | null;
  /** Kinds no change names: they stay as in the base. Empty when the proposal does not say. */
  keeps: CreativeChangeKind[];
  /** Changes to pieces already on the Canvas, as the engine's edit review names them. */
  edits: { ref: string; label: string; summary: string }[];
  /** Distinct aspect ratios, in the order the pieces name them. */
  formats: string[];
  output: { images: number; videos: number; videoSeconds: number };
  destination: {
    platforms: PublishPlatform[];
    /** The earliest time a slot names. */
    scheduledAt: string | null;
    slots: number;
    /** Distinct publishing times the slots name. */
    dates: number;
    caption: string | null;
    /** Distinct captions, in slot order. */
    captions: number;
    /** Distinct hooks of the captions, in slot order. */
    hooks: string[];
    updatesDraft: boolean;
  } | null;
  campaign: CreativeFichaCampaign | null;
  /** The engine's quote. `null` when nothing in the proposal generates (no spend). */
  price: {
    credits: number;
    expectedCredits: number;
    expiresAt: string;
    expired: boolean;
    /** False while the engine still lists unknowns: Crear stays off until it re-prices. */
    bounded: boolean;
  } | null;
  /** Credits the finished runs were billed; null while not known (never read as the maximum). */
  spent: number | null;
  /** Anything ran, so "nothing was spent" cannot be said without `spent`. */
  ran: boolean;
  /** Slots (or campaign pieces) whose output is ready or already a Planner draft. */
  readySlots: number;
  /**
   * The first Planner draft a placement wrote, on the reader's day its slot posts: where «Ver en
   * el planner» opens. Null until a slot is a draft.
   */
  plannerDraft: { draftId: string; dayId: string | null } | null;
  delivery: 'scheduled' | 'published' | null;
  reviewNotes: number;
  failure: CreativeStepFailure | null;
};

/** Drawn sketches, how many carry a stand-in photo and how many videos got none; null until ready. */
export function sketchesOf(
  previews: CreativeSketches | null | undefined,
): { drawn: number; provisional: number; skippedVideos: number } | null {
  if (previews?.status !== 'ready') return null;
  const skippedVideos = previews.skippedVideos ?? 0;
  if (previews.items.length === 0 && skippedVideos === 0) return null;
  return {
    drawn: previews.items.length,
    provisional: previews.items.filter((item) => item.provisional).length,
    skippedVideos,
  };
}

/** What the card would show and the proposal cannot say yet (a question to the engine owner). */
export const FICHA_GAPS = [
  /** `editReview[].summary` is the engine's English working text, not the brand's language. */
  'change_words',
  /** The name of the ad a campaign ad replaces: the proposal carries its id. */
  'replaced_ad_name',
  'output_preview',
  /** The pane's "Antes en este proyecto": the read gives the newest proposal of a room only. */
  'room_history',
  /** The pane's colours, type and tone: only the whole Brand Book read carries them. */
  'brand_palette',
] as const;

const HOOK_WORDS = 4;
const HOOK_CHARS = 90;

/**
 * The hook of a caption: its first line, cut to the fewest whole sentences that make at least four
 * words ("¿Primera vez? La clase va por nosotros"), without a closing full stop.
 */
export function hookOf(caption: string): string | null {
  const line = caption
    .split('\n')
    .map((part) => part.trim())
    .find(Boolean);
  if (!line) return null;
  const sentences = line.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [line];
  let hook = '';
  for (const sentence of sentences) {
    hook = `${hook} ${sentence.trim()}`.trim();
    if (hook.split(/\s+/).length >= HOOK_WORDS) break;
  }
  hook = hook.replace(/\.$/, '');
  if (hook.length <= HOOK_CHARS) return hook;
  const cut = hook.lastIndexOf(' ', HOOK_CHARS - 1);
  return `${hook.slice(0, cut > 0 ? cut : HOOK_CHARS - 1).trimEnd()}…`;
}

const PROMPT_FIELD: Readonly<Record<string, string>> = {
  nanoGen: 'positivePrompt',
  videoGen: 'prompt',
  veoDirector: 'prompt',
  veoFast: 'prompt',
  omniGen: 'prompt',
  extendVideo: 'prompt',
  hyperframesAgent: 'prompt',
};
const VIDEO_TYPES = new Set(['videoGen', 'veoDirector', 'veoFast', 'omniGen', 'extendVideo']);
const LAYOUT_TYPES = new Set(['hyperframesAgent', 'compositor', 'htmlLayout']);
const TEXT_KEYS = ['positivePrompt', 'prompt', 'text', 'value', 'content'] as const;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;
const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const dataOf = (node: { data?: unknown }): Record<string, unknown> =>
  node.data && typeof node.data === 'object' ? (node.data as Record<string, unknown>) : {};

function kindOf(type: string): CreativePieceKind {
  if (type === 'nanoGen') return 'image';
  if (VIDEO_TYPES.has(type)) return 'video';
  if (LAYOUT_TYPES.has(type)) return 'layout';
  return 'other';
}

function phaseOf(p: CreativeProposal): CreativePhase {
  switch (p.status) {
    case 'proposed':
      return 'review';
    case 'applying':
      return 'applying';
    case 'running':
      return p.receipts.some((r) => r.runId && r.status === 'queued') ? 'creating' : 'ready';
    default:
      return p.status;
  }
}

export function creativeFichaOf(p: CreativeProposal, now: Date = new Date()): CreativeFicha {
  const { input } = p;
  const typed = CREATIVE_REQUEST_FIELDS.some((field) => input[field] !== undefined);
  const refs = new Set(input.nodes.map((node) => node.ref));
  const byRef = new Map(input.nodes.map((node) => [node.ref, node]));
  const wiredText = (ref: string): string | null => {
    for (const edge of input.connections) {
      if (edge.to_ref !== ref) continue;
      const source = byRef.get(edge.from_ref);
      if (!source || PROMPT_FIELD[source.type]) continue;
      const data = dataOf(source);
      for (const key of TEXT_KEYS) {
        const found = text(data[key]);
        if (found) return found;
      }
    }
    return null;
  };
  const pieces: CreativePiece[] = input.nodes
    .filter((node) => PROMPT_FIELD[node.type])
    .map((node) => {
      const data = dataOf(node);
      const posts = input.placements.filter((slot) => slot.ref === node.ref);
      const copy =
        posts[0]?.caption ??
        input.campaign?.ads.find((ad) => ad.ref === node.ref)?.primaryText ??
        null;
      return {
        ref: node.ref,
        type: node.type,
        kind: kindOf(node.type),
        label: text(data.label),
        prompt: text(data[PROMPT_FIELD[node.type] ?? 'prompt']) ?? text(data.prompt) ?? wiredText(node.ref),
        model: text(data.model),
        aspectRatio: text(data.aspectRatio),
        durationSeconds: number(data.durationSeconds),
        hook: copy ? hookOf(copy) : null,
        copy,
        slots: posts.length,
      };
    });

  const described = new Map<string, CreativeVariationInput[]>();
  for (const item of input.variations ?? [])
    described.set(item.group, [...(described.get(item.group) ?? []), item]);
  const describedRefs = new Set(input.variations?.map((item) => item.ref));
  // Beside described variations, a piece that only feeds another one is not a variation itself.
  const feeds = (ref: string) =>
    input.connections.some((edge) => edge.from_ref === ref && refs.has(edge.to_ref));
  // The same prompt and model at another aspect ratio is the same variation in another format.
  const groups = new Map<string, CreativePiece[]>();
  for (const piece of pieces) {
    if (describedRefs.has(piece.ref) || (describedRefs.size && feeds(piece.ref))) continue;
    const key = piece.prompt ? `${piece.type}\u0000${piece.model ?? ''}\u0000${piece.prompt}` : piece.ref;
    groups.set(key, [...(groups.get(key) ?? []), piece]);
  }
  const ratioOf = (ref: string) => text(dataOf(byRef.get(ref) ?? {}).aspectRatio);
  const variationOf = (group: string[]): Omit<CreativeVariation, 'index'> => ({
    refs: group,
    hook: pieces.find((piece) => group.includes(piece.ref) && piece.hook)?.hook ?? null,
    formats: [...new Set(group.flatMap((ref) => ratioOf(ref) ?? []))],
  });
  const variations: CreativeVariation[] = [
    ...[...described.values()].map((items) => ({
      ...variationOf(items.map((item) => item.ref)),
      changes: [
        ...new Map(
          items.flatMap((item) => item.changes).map((c) => [`${c.kind}\u0000${c.text}`, c]),
        ).values(),
      ],
    })),
    ...[...groups.values()].map((group) => variationOf(group.map((piece) => piece.ref))),
  ].map((variation, i) => ({ index: i + 1, ...variation }));
  const changed = new Set(input.variations?.flatMap((item) => item.changes.map((c) => c.kind)));
  const keeps = input.variations ? CREATIVE_CHANGE_KINDS.filter((kind) => !changed.has(kind)) : [];
  // What changes on pieces already on the Canvas: the engine's edit review, label and summary.
  const edits = (p.editReview ?? []).map(({ ref, label, summary }) => ({ ref, label, summary }));
  // Only an older proposal: a wire from a node it does not make reads an existing Canvas piece, the
  // base. One that says what was asked for names its base, and any other such wire is a reference.
  const baseRef = typed
    ? null
    : (input.connections.find((edge) => !refs.has(edge.from_ref))?.from_ref ?? null);
  const editBase = edits[0] ?? null;
  const named = input.base;
  const base: CreativeFichaBase | null = named
    ? {
        ref: named.nodeId ?? CREATIVE_BASE_REF,
        label: named.label,
        summary: named.text ?? null,
        media: named.media,
        assetId: named.assetId,
        versionId: named.versionId,
        date: named.date,
      }
    : baseRef
      ? {
          ref: baseRef,
          label: edits.find((e) => e.ref === baseRef)?.label ?? null,
          summary: edits.find((e) => e.ref === baseRef)?.summary ?? null,
        }
      : editBase
        ? { ref: editBase.ref, label: editBase.label, summary: editBase.summary }
        : null;

  const formats = [...new Set(variations.flatMap((variation) => variation.formats))];

  const lines = p.quote?.runs.flatMap((run) => run.lines) ?? [];
  const output = lines.length
    ? {
        images: lines.filter((l) => l.unit === 'image').reduce((n, l) => n + l.quantity, 0),
        videos: lines.filter((l) => l.kind === 'video').length,
        videoSeconds: lines.filter((l) => l.unit === 'second').reduce((n, l) => n + l.quantity, 0),
      }
    : {
        images: pieces.filter((piece) => piece.kind === 'image').length,
        videos: pieces.filter((piece) => piece.kind === 'video').length,
        videoSeconds: pieces.reduce((n, piece) => n + (piece.kind === 'video' ? (piece.durationSeconds ?? 0) : 0), 0),
      };

  const slots = input.placements;
  const destination = slots.length
    ? {
        platforms: [...new Set(slots.map((slot) => slot.platform))],
        scheduledAt:
          [...slots].map((slot) => slot.scheduledAt).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ??
          null,
        slots: slots.length,
        dates: new Set(slots.map((slot) => Date.parse(slot.scheduledAt))).size,
        caption: slots[0]?.caption ?? null,
        captions: new Set(slots.map((slot) => slot.caption)).size,
        hooks: [...new Set(slots.flatMap((slot) => hookOf(slot.caption) ?? []))],
        updatesDraft: slots.some((slot) => slot.draftId !== undefined),
      }
    : null;

  const ads = creativeDestinationOf(input) === 'campaign_ad' ? input.campaign : undefined;
  const campaign: CreativeFichaCampaign | null = ads
    ? {
        name: ads.campaignName ?? null,
        adSets: ads.adSets.map(({ id, name }) => ({ id, name: name ?? id })),
        ads: ads.ads.length * ads.adSets.length,
        pieces: ads.ads.length,
        replaces: ads.ads.flatMap(({ name, replacesAdId }) =>
          replacesAdId ? [{ name, adId: replacesAdId }] : [],
        ),
      }
    : null;

  const quote = p.quote;
  const price = quote
    ? {
        credits: quote.worst_case_minor,
        expectedCredits: quote.expected_minor,
        expiresAt: quote.expires_at,
        expired: Date.parse(quote.expires_at) <= now.getTime(),
        bounded: quote.unknown.length === 0,
      }
    : null;

  // Receipt 0 is the run; the rest are the slots (or campaign pieces) in the reviewed order.
  const slotReceipts = p.receipts.slice(1);
  const delivered = slotReceipts.map((r) => r.status);
  const delivery =
    p.status !== 'delivered' || campaign
      ? null
      : delivered.length && delivered.every((s) => s === 'published')
        ? 'published'
        : 'scheduled';

  return {
    id: p.id,
    revision: p.revision,
    phase: phaseOf(p),
    title: input.summary ?? input.title,
    kind: typed && (input.base || input.nodes.length) ? creativeKindOf(input) : null,
    pieces,
    variations,
    base,
    keeps,
    edits,
    formats,
    output,
    destination,
    campaign,
    price,
    spent: p.spent?.credits ?? null,
    ran: p.receipts.length > 0,
    readySlots: slotReceipts.filter((r) => ['ready', 'placed', 'scheduled', 'published'].includes(r.status))
      .length,
    delivery,
    plannerDraft: plannerDraftOf(slotReceipts, slots),
    reviewNotes: p.review?.notes.length ?? 0,
    // A run still `running` with an error is a placement that left some posts out, or ads that were
    // not sent to Ejecutar: deciding again resumes it.
    failure:
      p.status === 'failed' || (p.status === 'running' && p.error)
        ? creativeStepFailureOf(p.error)
        : null,
  };
}

/** The reader's calendar day of an instant (YYYY-MM-DD); null when it does not read as one. */
function localDayOf(at: string | undefined): string | null {
  const time = at ? Date.parse(at) : Number.NaN;
  if (Number.isNaN(time)) return null;
  const date = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function plannerDraftOf(
  slotReceipts: CreativeProposal['receipts'],
  slots: CreativeProposal['input']['placements'],
): CreativeFicha['plannerDraft'] {
  const index = slotReceipts.findIndex((receipt) => receipt.draftId);
  const draftId = index >= 0 ? slotReceipts[index]?.draftId : undefined;
  return draftId ? { draftId, dayId: localDayOf(slots[index]?.scheduledAt) } : null;
}

/** Where «Ver en el Planner» opens: the planner on that draft, in its week. */
export function plannerHrefOf(draft: CreativeFicha['plannerDraft']): string | null {
  return draft ? plannerDraftHref(draft.draftId, { weekStartId: draft.dayId }) : null;
}

/** The decisions the card offers in each phase (the engine still checks every one). */
export function creativeActionsOf(f: CreativeFicha): {
  create: boolean;
  deliver: boolean;
  campaign: boolean;
  reject: boolean;
} {
  const deliverable =
    f.destination !== null &&
    ((f.phase === 'ready' && f.readySlots === f.destination.slots) || f.phase === 'placed');
  return {
    create: f.phase === 'review' && (f.price === null || (f.price.bounded && !f.price.expired)),
    deliver: deliverable,
    campaign: f.campaign !== null && f.phase === 'ready' && f.readySlots === f.campaign.pieces,
    reject: f.phase === 'review' || f.phase === 'ready' || f.phase === 'placed',
  };
}
