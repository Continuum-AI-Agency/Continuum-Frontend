import {
  CREATIVE_STEP_FAILURE_GUIDANCE,
  type CreativeDecision,
  type CreativeExecutionReceipt,
  type CreativeInput,
  type CreativeProposal,
  type CreativeReviewNote,
  type CreativeStepFailure,
  type CreativeWorkspaceRecovery,
  creativeStepFailureOf,
  findStampedCandidate,
  type OrganicDestinationBlockReason,
  type OrganicPostingAccounts,
  type PipelineQuote,
  type PublishAccountCandidate,
  type PublishPlatform,
  publishAccountLabel,
} from '@continuum/contracts';

// The rules a creative proposal card enforces, kept apart from the markup so each one is a
// plain function with its own test. Three review gates stand between a proposal and a live
// post, and each is decided on its own: running the canvas spends credits, placing writes
// tentative calendar drafts, and scheduling or publishing puts a post in front of people.
// The server re-checks every transition; these functions only decide what the card offers.

export type ProposalAction = CreativeDecision['action'];
export type GateKey = 'run' | 'place' | 'deliver';
export type GateState = 'done' | 'open' | 'locked' | 'closed';
export type GateLock =
  | 'applying'
  | 'busy'
  | 'unsaved'
  | 'unquoted'
  | 'quoteExpired'
  | 'needsRun'
  | 'needsPlacements'
  | 'waitingForOutputs'
  | 'needsPlace'
  | 'destinationChecking'
  | 'destinationMissing'
  | 'destinationNotReviewed'
  | 'destinationReconnect'
  | 'destinationAmbiguous'
  | 'ended';

export type Gate = { key: GateKey; state: GateState; lock: GateLock | null };

/** Why the proposal's destinations block placing or publishing; null when every slot is ready. */
export type DestinationLock = OrganicDestinationBlockReason | 'checking';

export type GateContext = {
  busy: boolean;
  dirty: boolean;
  now: number;
  /** Required: a card that never checked its destinations must not offer to place them. */
  destination: DestinationLock | null;
};

const DESTINATION_LOCK: Record<DestinationLock, GateLock> = {
  checking: 'destinationChecking',
  missing: 'destinationMissing',
  not_reviewed: 'destinationNotReviewed',
  reconnect: 'destinationReconnect',
  ambiguous: 'destinationAmbiguous',
};

const RUN_DONE = new Set<CreativeProposal['status']>(['running', 'placed', 'delivered']);
const PLACE_DONE = new Set<CreativeProposal['status']>(['placed', 'delivered']);

export function isQuoteExpired(quote: PipelineQuote, now: number): boolean {
  const expiresAt = Date.parse(quote.expires_at);
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

function runGate(proposal: CreativeProposal, context: GateContext): Gate {
  if (RUN_DONE.has(proposal.status)) return { key: 'run', state: 'done', lock: null };
  if (proposal.status !== 'proposed') return closedOrApplying('run', proposal);
  const lock: GateLock | null = context.busy
    ? 'busy'
    : context.dirty
      ? 'unsaved'
      : proposal.quote === null || proposal.quote.unknown.length > 0
        ? 'unquoted'
        : isQuoteExpired(proposal.quote, context.now)
          ? 'quoteExpired'
          : null;
  return { key: 'run', state: lock ? 'locked' : 'open', lock };
}

function placeGate(proposal: CreativeProposal, context: GateContext): Gate {
  if (PLACE_DONE.has(proposal.status)) return { key: 'place', state: 'done', lock: null };
  if (proposal.status === 'proposed') return { key: 'place', state: 'locked', lock: 'needsRun' };
  if (proposal.status !== 'running') return closedOrApplying('place', proposal);
  const lock: GateLock | null = context.busy
    ? 'busy'
    : proposal.input.placements.length === 0
      ? 'needsPlacements'
      : proposal.input.placements.some((_, index) => {
            const receipt = slotReceipt(proposal, index);
            return !receipt?.versionId || !receipt.assetId;
          })
        ? 'waitingForOutputs'
        : context.destination
          ? DESTINATION_LOCK[context.destination]
          : null;
  return { key: 'place', state: lock ? 'locked' : 'open', lock };
}

function deliverGate(proposal: CreativeProposal, context: GateContext): Gate {
  if (proposal.status === 'delivered') return { key: 'deliver', state: 'done', lock: null };
  if (proposal.status === 'proposed' || proposal.status === 'running')
    return { key: 'deliver', state: 'locked', lock: 'needsPlace' };
  if (proposal.status !== 'placed') return closedOrApplying('deliver', proposal);
  if (context.busy) return { key: 'deliver', state: 'locked', lock: 'busy' };
  return context.destination
    ? { key: 'deliver', state: 'locked', lock: DESTINATION_LOCK[context.destination] }
    : { key: 'deliver', state: 'open', lock: null };
}

function closedOrApplying(key: GateKey, proposal: CreativeProposal): Gate {
  return proposal.status === 'applying'
    ? { key, state: 'locked', lock: 'applying' }
    : { key, state: 'closed', lock: 'ended' };
}

export function proposalGates(proposal: CreativeProposal, context: GateContext): Gate[] {
  return [runGate(proposal, context), placeGate(proposal, context), deliverGate(proposal, context)];
}

const REJECTABLE = new Set<CreativeProposal['status']>(['proposed', 'running', 'placed']);

/** Every decision the card may send right now; anything absent is never offered. */
export function allowedActions(
  proposal: CreativeProposal,
  context: GateContext,
): Set<ProposalAction> {
  const allowed = new Set<ProposalAction>();
  const [run, place, deliver] = proposalGates(proposal, context);
  if (run?.state === 'open') allowed.add('run');
  if (place?.state === 'open') allowed.add('place');
  if (deliver?.state === 'open') {
    allowed.add('schedule');
    allowed.add('publish');
  }
  if (!context.busy && REJECTABLE.has(proposal.status)) allowed.add('reject');
  return allowed;
}

/** Prompts and tentative placements are the proposal's; once it runs they are history. */
export function isEditable(proposal: CreativeProposal, busy: boolean): boolean {
  return proposal.status === 'proposed' && !busy;
}

// The data keys a canvas node keeps its instruction under, most specific first.
const PROMPT_KEYS = ['positivePrompt', 'prompt', 'text', 'value'] as const;
export type PromptKey = (typeof PROMPT_KEYS)[number];

export function promptKeyOf(node: CreativeInput['nodes'][number]): PromptKey | null {
  for (const key of PROMPT_KEYS) if (typeof node.data?.[key] === 'string') return key;
  return null;
}

export function modelOf(node: CreativeInput['nodes'][number]): string | null {
  const model = node.data?.model;
  return typeof model === 'string' && model.length > 0 ? model : null;
}

export function withNodePrompt(input: CreativeInput, ref: string, prompt: string): CreativeInput {
  return {
    ...input,
    nodes: input.nodes.map((node) => {
      if (node.ref !== ref) return node;
      const key = promptKeyOf(node) ?? 'positivePrompt';
      return { ...node, data: { ...node.data, [key]: prompt } };
    }),
  };
}

type Placement = CreativeInput['placements'][number];

export function withPlacement(
  input: CreativeInput,
  index: number,
  patch: Partial<Pick<Placement, 'caption' | 'scheduledAt'>>,
): CreativeInput {
  return {
    ...input,
    placements: input.placements.map((item, at) => {
      if (at !== index) return item;
      // An existing draft keeps its Planner time: moving it is a Planner edit, not a placement.
      const allowed = item.draftId ? { caption: patch.caption ?? item.caption } : patch;
      return { ...item, ...allowed };
    }),
  };
}

/**
 * Point a slot at another of the brand's accounts. Only a deliberate edit on an editable proposal
 * does this, and it makes the proposal dirty, so it is saved as a new revision and reviewed again.
 * An existing Planner draft keeps its own account: retargeting it is a Planner edit.
 */
export function withPlacementAccount(
  input: CreativeInput,
  index: number,
  accountId: string,
): CreativeInput {
  return {
    ...input,
    placements: input.placements.map((item, at) =>
      at === index && !item.draftId ? { ...item, accountId } : item,
    ),
  };
}

/** Where one slot posts, as the reviewer should read it, and whether it may be placed. */
export type SlotDestination =
  | { status: 'checking'; platform: PublishPlatform; label: null; chosenLabel: null }
  | {
      status: 'ready' | OrganicDestinationBlockReason;
      platform: PublishPlatform;
      /** The slot's own account, by @handle or name; null when it no longer resolves. */
      label: string | null;
      /** The composer's current "Publicar en" for this network, when it differs. */
      chosenLabel: string | null;
    };

/**
 * Mirror of the Backend's destination rule, so the card never offers what the server refuses.
 * A slot's account must be one of this brand's candidates on its network and not need
 * reconnecting. A NEW post must also be the account chosen in "Publicar en" for that network —
 * the slot is never retargeted to follow a later choice; the mismatch is shown and blocks until
 * someone changes one of them on purpose. A slot that updates an existing draft keeps the
 * draft's own account.
 */
export function slotDestination(
  placement: Pick<Placement, 'platform' | 'accountId' | 'draftId'>,
  accounts: readonly PublishAccountCandidate[],
  posting: OrganicPostingAccounts,
  accountsLoading: boolean,
): SlotDestination {
  const { platform } = placement;
  if (accountsLoading) return { status: 'checking', platform, label: null, chosenLabel: null };
  const candidates = accounts.filter((account) => account.platform === platform);
  const own = findStampedCandidate(candidates, placement.accountId);
  const label = own ? publishAccountLabel(own.candidate) : null;
  if (!own) return { status: 'not_reviewed', platform, label, chosenLabel: null };
  if (own.needsReauth) return { status: 'reconnect', platform, label, chosenLabel: null };
  if (placement.draftId) return { status: 'ready', platform, label, chosenLabel: null };
  const chosenId = posting[platform];
  if (!chosenId) {
    return {
      status: candidates.length > 1 ? 'ambiguous' : 'missing',
      platform,
      label,
      chosenLabel: null,
    };
  }
  const chosen = findStampedCandidate(candidates, chosenId);
  if (chosen?.candidate.id !== own.candidate.id) {
    return {
      status: 'not_reviewed',
      platform,
      label,
      chosenLabel: chosen ? publishAccountLabel(chosen.candidate) : null,
    };
  }
  return { status: 'ready', platform, label, chosenLabel: null };
}

const LOCK_ORDER: readonly DestinationLock[] = [
  'checking',
  'reconnect',
  'not_reviewed',
  'ambiguous',
  'missing',
];

/** The most serious destination problem across slots; null when every slot is ready. */
export function destinationLock(slots: readonly SlotDestination[]): DestinationLock | null {
  for (const lock of LOCK_ORDER) if (slots.some((slot) => slot.status === lock)) return lock;
  return null;
}

/**
 * One line per network and account with how many posts go there — "Instagram @acme · 3 posts" —
 * so a reviewer sees each destination once, however many slots share it. In first-seen order.
 */
export function destinationCounts(
  slots: readonly SlotDestination[],
): { platform: PublishPlatform; label: string | null; count: number }[] {
  const rows = new Map<string, { platform: PublishPlatform; label: string | null; count: number }>();
  for (const slot of slots) {
    const key = `${slot.platform}\u0000${slot.label ?? ''}`;
    const row = rows.get(key);
    if (row) row.count += 1;
    else rows.set(key, { platform: slot.platform, label: slot.label, count: 1 });
  }
  return [...rows.values()];
}

/** How many placements update an existing Planner draft, and how many make a new post. */
export function placementSplit(input: Pick<CreativeInput, 'placements'>): {
  updates: number;
  created: number;
} {
  const updates = input.placements.filter((placement) => placement.draftId).length;
  return { updates, created: input.placements.length - updates };
}

/** The selected Planner rows this proposal does not put anything on, in selection order. */
export function missingHandoffTargets<T extends { draftId: string }>(
  input: Pick<CreativeInput, 'placements'>,
  selected: readonly T[],
): T[] {
  const covered = new Set(input.placements.flatMap((p) => (p.draftId ? [p.draftId] : [])));
  return selected.filter((target) => !covered.has(target.draftId));
}

export function withoutPlacement(input: CreativeInput, index: number): CreativeInput {
  return { ...input, placements: input.placements.filter((_, at) => at !== index) };
}

export function sameInput(left: CreativeInput, right: CreativeInput): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export type NodeCost = { amountMinor: number | null; unknownReason: string | null };

/**
 * What each canvas node will cost, summed over every run in the quote and keyed by the node's
 * ref. A quote line names the canvas node id, so `refToId` is read backwards; a line whose
 * id is not mapped is taken to name the ref itself. A node with any unpriced line has no
 * amount: it is never shown as $0.
 */
export function costByRef(
  quote: PipelineQuote | null,
  refToId: Record<string, string>,
): Map<string, NodeCost> {
  const costs = new Map<string, NodeCost>();
  if (!quote) return costs;
  const idToRef = new Map(Object.entries(refToId).map(([ref, id]) => [id, ref]));
  const refOf = (nodeId: string) => idToRef.get(nodeId) ?? nodeId;
  for (const run of quote.runs) {
    for (const line of run.lines) {
      const ref = refOf(line.node_id);
      const prior = costs.get(ref) ?? { amountMinor: 0, unknownReason: null };
      const amountMinor =
        prior.amountMinor === null || line.amount_minor === null
          ? null
          : prior.amountMinor + line.amount_minor;
      costs.set(ref, { ...prior, amountMinor });
    }
  }
  for (const unknown of quote.unknown) {
    const ref = refOf(unknown.node_id);
    costs.set(ref, { amountMinor: null, unknownReason: unknown.reason });
  }
  return costs;
}

// Receipts are positional, as the Backend writes them (organic/workspace/service.ts): index 0 is
// the Canvas run (`saved`, then `queued` with a runId, then `done`), and index i + 1 belongs to
// placement i (`ready` with the pinned asset version, `placed` with the Planner draft, then the
// delivery status). A receipt counts for a slot only when its ref matches that slot's ref, so a
// stale or reordered list shows "waiting", never another slot's output.

/** The receipt the Backend wrote for placement `index`, or null when it has not written one. */
export function slotReceipt(
  proposal: Pick<CreativeProposal, 'input' | 'receipts'>,
  index: number,
): CreativeExecutionReceipt | null {
  const slot = proposal.input.placements[index];
  const receipt = proposal.receipts[index + 1];
  return slot && receipt?.ref === slot.ref ? receipt : null;
}

export type CanvasStage = 'notStarted' | 'starting' | 'saved' | 'running' | 'done' | 'failed';

export function canvasStage(proposal: CreativeProposal): CanvasStage {
  const run = proposal.receipts[0];
  if (!run || run.ref) return proposal.status === 'applying' ? 'starting' : 'notStarted';
  if (run.status === 'done') return 'done';
  if (run.status === 'saved') return 'saved';
  if (run.status === 'queued') return proposal.status === 'failed' ? 'failed' : 'running';
  return proposal.status === 'failed' ? 'failed' : 'running';
}

export type SlotStage = 'waiting' | 'ready' | 'placed' | 'scheduled' | 'published';

const SLOT_STAGE_ORDER: SlotStage[] = ['waiting', 'ready', 'placed', 'scheduled', 'published'];

/** How far one placement has got, read only from the fields its receipt carries. */
export function slotStage(receipt: CreativeExecutionReceipt | null): SlotStage {
  if (!receipt) return 'waiting';
  if (receipt.status === 'published' || receipt.status === 'scheduled') return receipt.status;
  if (receipt.draftId) return 'placed';
  if (receipt.assetId && receipt.versionId) return 'ready';
  return 'waiting';
}

const reached = (stage: SlotStage, floor: SlotStage) =>
  SLOT_STAGE_ORDER.indexOf(stage) >= SLOT_STAGE_ORDER.indexOf(floor);

export type ProgressStepKey = 'canvas' | 'outputs' | 'planner' | 'delivery';
export type ProgressStepState = 'waiting' | 'active' | 'done' | 'failed';
export type ProgressStep = {
  key: ProgressStepKey;
  state: ProgressStepState;
  /** Slots that reached this step; null for the Canvas step, which has no per-slot count. */
  done: number | null;
  total: number;
};

export type ProposalProgress = {
  canvas: CanvasStage;
  slots: Array<{ receipt: CreativeExecutionReceipt | null; stage: SlotStage }>;
  steps: ProgressStep[];
};

/**
 * Where execution stands across the four steps a person follows: the Canvas run, the exact
 * outputs pinned per slot, the Planner drafts, and delivery. A step is active only when its
 * work is under way; when the proposal failed, the first step not done is the one that failed.
 */
export function proposalProgress(proposal: CreativeProposal): ProposalProgress {
  const canvas = canvasStage(proposal);
  const slots = proposal.input.placements.map((_, index) => {
    const receipt = slotReceipt(proposal, index);
    return { receipt, stage: slotStage(receipt) };
  });
  const total = slots.length;
  const count = (floor: SlotStage) => slots.filter((slot) => reached(slot.stage, floor)).length;
  const ready = count('ready');
  const placed = count('placed');
  const delivered = slots.filter(
    (slot) => slot.stage === 'scheduled' || slot.stage === 'published',
  ).length;
  const applying = proposal.status === 'applying';
  const canvasDone = canvas === 'done' || canvas === 'saved';
  const slotState = (done: number, underWay: boolean): ProgressStepState =>
    total > 0 && done === total ? 'done' : done > 0 || underWay ? 'active' : 'waiting';
  const steps: ProgressStep[] = [
    {
      key: 'canvas',
      state: canvasDone
        ? 'done'
        : canvas === 'running' || canvas === 'starting'
          ? 'active'
          : 'waiting',
      done: null,
      total,
    },
    { key: 'outputs', state: slotState(ready, canvas === 'done' && total > 0), done: ready, total },
    {
      key: 'planner',
      state: slotState(placed, applying && total > 0 && ready === total),
      done: placed,
      total,
    },
    {
      key: 'delivery',
      state: slotState(delivered, applying && total > 0 && placed === total),
      done: delivered,
      total,
    },
  ];
  if (proposal.status === 'failed') {
    const stopped = steps.find((step) => step.state !== 'done');
    if (stopped) stopped.state = 'failed';
  }
  return { canvas, slots, steps };
}

// The review step's notes are computed by the Backend for the saved revision. While the person
// edits, a note follows its slot by identity, so removing or reordering never pins a warning on
// another post, and a note whose posts are all gone is dropped. After the run they are history.
export type OpenReviewNote = CreativeReviewNote & { slots: number[]; otherSlot?: number };

const slotIdentity = (slot: Placement) =>
  [slot.ref, slot.platform, slot.accountId, slot.scheduledAt, slot.draftId ?? ''].join('|');

export function openReviewNotes(proposal: CreativeProposal, input: CreativeInput): OpenReviewNote[] {
  if (proposal.status !== 'proposed') return [];
  const shown = new Map(input.placements.map((slot, index) => [slotIdentity(slot), index]));
  const moved = (saved: number) => {
    const slot = proposal.input.placements[saved];
    return slot ? shown.get(slotIdentity(slot)) : undefined;
  };
  const nodes = new Set(input.nodes.map((node) => node.ref));
  return (proposal.review?.notes ?? []).flatMap((note) => {
    const slots = note.slots.flatMap((saved) => {
      const index = moved(saved);
      return index === undefined ? [] : [index];
    });
    const stillThere = note.slots.length ? slots.length > 0 : nodes.has(note.ref);
    if (!stillThere) return [];
    const otherSlot = note.otherSlot === undefined ? undefined : moved(note.otherSlot);
    const { otherSlot: _saved, ...rest } = note;
    return [{ ...rest, slots, ...(otherSlot === undefined ? {} : { otherSlot }) }];
  });
}

const pad = (value: number) => String(value).padStart(2, '0');

/** An ISO instant as the viewer's local wall clock, the value a datetime-local input takes. */
export function toLocalInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** A datetime-local value back to an ISO instant; null when the browser hands back nothing. */
export function fromLocalInputValue(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** A short handle for a version id: enough to tell two apart, never the whole uuid. */
export function shortVersion(id: string): string {
  return id.replace(/-/g, '').slice(0, 8);
}

export type StepFailure = {
  kind: CreativeStepFailure;
  recovery: CreativeWorkspaceRecovery;
  /** False when approving again could repeat paid work or a post. */
  retrySafe: boolean;
};

/**
 * The failure the Backend recorded on the proposal, read by kind so the card localizes it and
 * never prints the stored sentence. A partial placement is still running: its finished drafts
 * stay, and placing again resumes only the missing slots.
 */
export function stepFailure(proposal: CreativeProposal): StepFailure | null {
  if (proposal.status !== 'failed' && proposal.status !== 'running') return null;
  const kind = creativeStepFailureOf(proposal.error);
  if (!kind || (proposal.status === 'running' && kind !== 'placement_partial')) return null;
  return { kind, ...CREATIVE_STEP_FAILURE_GUIDANCE[kind] };
}
