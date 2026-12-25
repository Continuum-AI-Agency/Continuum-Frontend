import type { CreativeProposal } from '@continuum/contracts';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import { useCalendarStore } from '@/lib/organic/store';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '@/StudioCanvas/types';
import type { OrganicCalendarDraft } from '../../primitives/types';
import { slotReceipt } from '../../proposals/proposalModel';
import { buildCanvasReference, getCanvasPreview } from '../canvasMentions';

const NODE = '.react-flow__node[data-id]';
const DRAFT = '[data-draft-id], [data-dock-draft-id]';
const POST = '[data-post-id]';
const CHIP = '[data-reference-id]';
export const LINKABLE = [NODE, DRAFT, POST, CHIP].join(', ');
export const ASSISTANT_MESSAGE = '[data-assistant-message]';
const MAX_QUOTE = 1200;

export type DirectionSource =
  | { kind: 'text'; text: string }
  | { kind: 'references'; references: AgentMentionSuggestion[] };
export type DirectionTarget = {
  element: HTMLElement;
  /** Null for the open Canvas itself, where a drop asks for something new. */
  reference: AgentMentionSuggestion | null;
};
export type DirectionBrief =
  | 'directionUxCanvasBrief'
  | 'directionUxCreativeBrief'
  | 'directionUxMetricCreativeBrief'
  | 'directionUxPostBrief'
  | 'directionUxMetricPostBrief'
  | 'directionUxCreativePostBrief'
  | 'directionUxPostPostBrief';

export function asElement(target: EventTarget | null): HTMLElement | null {
  if (target instanceof HTMLElement) return target;
  return target instanceof Node ? target.parentElement : null;
}

export function quote(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > MAX_QUOTE ? `${line.slice(0, MAX_QUOTE - 1)}…` : line;
}

/** Every id one Planner row answers to: its local id, its saved id and its network members'. */
function draftIds(draft: OrganicCalendarDraft): string[] {
  return [
    draft.id,
    draft.backendDraftId,
    ...(draft.groupMembers ?? []).map((member) => member.backendDraftId),
  ].filter((id): id is string => Boolean(id));
}

function findDraft(id: string): OrganicCalendarDraft | undefined {
  const { days, backlogDrafts } = useCalendarStore.getState();
  return [...days.flatMap((day) => day.slots), ...backlogDrafts].find((draft) =>
    draftIds(draft).includes(id),
  );
}

export function nodeSuggestion(node: StudioNode, roomId?: string): AgentMentionSuggestion {
  const reference = buildCanvasReference(node, roomId);
  return {
    key: `canvas:${node.id}`,
    label: reference.label,
    type: reference.type,
    source: reference.source,
    reference,
    preview: getCanvasPreview(node),
  };
}

export function draftSuggestion(draft: OrganicCalendarDraft): AgentMentionSuggestion {
  const id = draft.backendDraftId ?? draft.id;
  const reference = {
    id,
    type: 'draft' as const,
    label: draft.title || draft.summary || id,
    source: 'organic' as const,
    metadata: {
      draftId: id,
      backendDraftId: id,
      status: draft.status,
      dateLabel: draft.dateLabel,
      timeLabel: draft.timeLabel,
      platforms: draft.platforms,
      title: draft.title,
      captionPreview: draft.captionPreview?.slice(0, 240),
      format: draft.format,
    },
  };
  return { key: `draft:${id}`, ...reference, reference };
}

// The Planner names a published post `published:<platform>:<platform post id>`. That last part is
// the id analytics are stored under; an `external:` post has no stored analytics to refer to.
function postSuggestion(element: HTMLElement): AgentMentionSuggestion | null {
  const [, platform, id] = /^published:([^:]+):(.+)$/.exec(element.dataset.postId ?? '') ?? [];
  if (!platform || !id) return null;
  const label = quote(element.title || element.textContent || '').slice(0, 72) || id;
  const reference = {
    id,
    type: 'organic_post' as const,
    label,
    source: 'organic' as const,
    metadata: { platform },
  };
  return { key: `organic_post:${platform}:${id}`, ...reference, reference };
}

function byId(id: string): AgentMentionSuggestion | null {
  const { nodes, activeRoomId } = useStudioStore.getState();
  const node = nodes.find((item) => item.id === id);
  if (node) return nodeSuggestion(node, activeRoomId);
  const draft = findDraft(id);
  return draft ? draftSuggestion(draft) : null;
}

function idOf(element: HTMLElement): string {
  const { id, draftId, dockDraftId, postId, referenceId } = element.dataset;
  return referenceId ?? draftId ?? dockDraftId ?? postId ?? id ?? '';
}

export function referenceOf(element: HTMLElement): AgentMentionSuggestion | null {
  return element.matches(POST) ? postSuggestion(element) : byId(idOf(element));
}

type Kind = 'metric' | 'post' | 'creative' | 'other';
export function kindOf(reference: AgentMentionSuggestion): Kind {
  switch (reference.type) {
    case 'kpi':
    case 'organic_insight':
    case 'creative_insight':
      return 'metric';
    case 'draft':
    case 'organic_post':
      return 'post';
    case 'canvas_node':
    case 'media_asset':
      return 'creative';
    default:
      return 'other';
  }
}

/** What a drop on this element would direct, or null where a drop means nothing. */
export function targetOf(element: HTMLElement | null): DirectionTarget | null {
  // The composer takes its own drops.
  if (!element || element.closest('form, [contenteditable="true"]')) return null;
  const linked = element.closest<HTMLElement>(LINKABLE);
  const reference = linked && referenceOf(linked);
  if (linked && reference && kindOf(reference) !== 'other') return { element: linked, reference };
  const canvas = element.closest<HTMLElement>('.react-flow');
  return canvas ? { element: canvas, reference: null } : null;
}

export function briefFor(source: DirectionSource, target: DirectionTarget): DirectionBrief {
  const from = source.kind === 'references' && source.references[0];
  const kind = from ? kindOf(from) : 'other';
  if (!target.reference) return 'directionUxCanvasBrief';
  if (kindOf(target.reference) === 'creative') {
    return kind === 'metric' ? 'directionUxMetricCreativeBrief' : 'directionUxCreativeBrief';
  }
  if (kind === 'metric') return 'directionUxMetricPostBrief';
  if (kind === 'creative') return 'directionUxCreativePostBrief';
  return kind === 'post' ? 'directionUxPostPostBrief' : 'directionUxPostBrief';
}

export function isSelfDrop(source: DirectionSource, target: DirectionTarget): boolean {
  const { reference } = target;
  return (
    source.kind === 'references' &&
    source.references.some(
      (item) =>
        item.type === reference?.type &&
        (item.reference?.id ?? item.key) === reference.reference?.id,
    )
  );
}

/** Canvas nodes and the Planner rows a proposal puts them on, in both directions. */
function proposalLinks(ids: ReadonlySet<string>, proposal: CreativeProposal | null): string[] {
  if (!proposal) return [];
  return proposal.input.placements.flatMap((placement, index) => {
    const node = proposal.refToId[placement.ref];
    const draft = slotReceipt(proposal, index)?.draftId ?? placement.draftId;
    if (!node || !draft) return [];
    if (ids.has(node)) return [draft];
    return ids.has(draft) ? [node] : [];
  });
}

/** The other places on screen that show the same thing, or the thing it was made for. */
export function linkedElements(
  element: HTMLElement,
  proposal: CreativeProposal | null,
): HTMLElement[] {
  const aliases = (id: string) => {
    const draft = findDraft(id);
    const published = /^published:[^:]+:(.+)$/.exec(id)?.[1];
    return [id, ...(draft ? draftIds(draft) : []), ...(published ? [published] : [])];
  };
  const own = new Set(aliases(idOf(element)));
  const ids = new Set([...own, ...proposalLinks(own, proposal).flatMap(aliases)]);
  return [...document.querySelectorAll<HTMLElement>(LINKABLE)].filter(
    (other) =>
      other !== element &&
      !other.contains(element) &&
      !element.contains(other) &&
      aliases(idOf(other)).some((id) => ids.has(id)),
  );
}
