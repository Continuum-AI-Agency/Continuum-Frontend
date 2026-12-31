import { z } from 'zod';
import { batchItemType } from './batch-node';
import { nodeCarriesMedia } from './canvas-render';
import { simplifyAspectRatio, snapNodeDimensionsToAspectRatio } from './node-sizing';
import {
  PIPELINE_PORT_MARKS_KEY,
  type PipelinePortKind,
  pipelinePlaceholderPortKind,
  type PipelinePortMark,
  pipelinePortMarkSchema,
  pipelinePortMarksSchema,
  readPipelinePortMarks,
} from './pipeline-draft';
import {
  batchLockedType,
  coerceNodeConfig,
  directionLengthProblems,
  createNodeDataChecked,
  type GraphEdgeLike,
  type GraphNodeLike,
  getAllowedSourceHandles,
  getAllowedTargetHandles,
  getStudioPortMetadata,
  getTargetHandleConnectionLimit,
  isTimelineMediaHandle,
  isValidConnection,
  routerLockedType,
  STUDIO_NODE_TYPES,
  type StudioNodeType,
  TIMELINE_MEDIA_INPUT_HANDLE,
  type TimelineItemSpec,
  timelineItemSpecSchema,
  validateGraphConnections,
  type WorkflowMediaKind,
} from './workflow-graph';
import {
  type ConnectSpec,
  connectSpecSchema,
  type NodeSpec,
  nodeSpecSchema,
  type PipelinePortSpec,
  pipelinePortSpecSchema,
} from './workflow-spec';

export {
  type ConnectSpec,
  connectSpecSchema,
  type NodeSpec,
  nodeSpecSchema,
  type PipelinePortSpec,
  pipelinePortSpecSchema,
};

// Construct + surgically edit AI Studio workflow graphs from a structured spec,
// auto-resolving valid handles, laying out positions, and validating against the
// canonical canvas rules in workflow-graph.ts.

export interface WorkflowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
  style?: Record<string, number>;
  width?: number;
  height?: number;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  type?: string;
  data?: Record<string, unknown>;
  className?: string;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  metadata?: Record<string, unknown>;
}

// Fixed empty space between adjacent node boxes. The columns/rows themselves are
// sized cumulatively from each node's own width/height (below), so a wide node
// or tall generator no longer overlaps its neighbours the way a
// flat 360/220 grid did once a node exceeded those constants.
const LAYOUT_GUTTER = 80;
// Fallbacks for nodes with no style box — prompt/string nodes carry no default
// width/height, so laying them out at 0 would stack them on the origin.
const DEFAULT_NODE_WIDTH = 320;
const DEFAULT_NODE_HEIGHT = 180;

const nodeBoxWidth = (node: WorkflowNode): number =>
  node.style?.width ?? node.width ?? DEFAULT_NODE_WIDTH;

const nodeBoxHeight = (node: WorkflowNode): number =>
  node.style?.height ?? node.height ?? DEFAULT_NODE_HEIGHT;

const isStudioNodeType = (type: string): type is StudioNodeType =>
  (STUDIO_NODE_TYPES as readonly string[]).includes(type);

function inferDataType(sourceHandle?: string | null): string {
  switch (sourceHandle) {
    case 'image':
    case 'video':
    case 'audio':
    case 'document':
    case 'direction':
      return sourceHandle;
    default:
      return 'text';
  }
}

// ---------------------------------------------------------------------------
// Connection resolution
// ---------------------------------------------------------------------------

export type ResolveResult =
  | { ok: true; sourceHandle: string; targetHandle: string }
  | { ok: false; reason: string };

/**
 * The target handles a role hint is allowed to mean — the role's FAMILY, and nothing else.
 *
 * An exact name match and a same-family match count the SAME, so the canvas's own handle
 * order breaks the tie. That order is authoritative: `getAllowedTargetHandles` lists the
 * handle each node actually renders first. Ranking an exact match higher instead would send
 * `role: 'prompt'` on a video generator to `prompt` — legal by the rules, but VideoGenBlock /
 * VeoFastBlock / OmniGenBlock only render `prompt-in`, so the edge would land on a handle
 * that does not exist on screen.
 *
 * It FILTERS where it used to sort, and that is the whole of BUG-02. Sorting left every
 * other handle in the list, so an occupied `prompt` fell through to the next candidate and
 * `resolveConnection` returned `ok: true` with targetHandle `negative`: the agent asked for
 * a prompt, the graph grew a negative-prompt edge, and `hasWiredPrompt` — which counts only
 * prompt/prompt-in — still reported the node missing_prompt. A role the node HAS is binding;
 * exhausting it is a rejection by name, never a substitution onto the handle that means the
 * opposite.
 *
 * A role the node does NOT have stays advisory, and the full list comes back. That is not a
 * loophole — it is the stale-synonym case: `role: 'first-frame'` on a Veo node the agent
 * cannot see has been switched to images mode names a handle that no longer renders, and
 * `ref-image` is the same intent under the mode the node is actually in. Refusing there
 * would break a working build over a word.
 */
function candidatesForRole(candidates: string[], roleHint?: string): string[] {
  if (!roleHint) return candidates;
  const inSameFamily = (handle: string): boolean =>
    handle === roleHint || handle.includes(roleHint) || roleHint.includes(handle);
  const family = candidates.filter(inSameFamily);
  return family.length > 0 ? family : candidates;
}

export function resolveConnection(
  sourceNode: GraphNodeLike,
  targetNode: GraphNodeLike,
  opts: { roleHint?: string; edges?: GraphEdgeLike[]; nodes?: GraphNodeLike[] } = {},
): ResolveResult {
  const sourceHandles = getAllowedSourceHandles(sourceNode);
  if (sourceHandles.length === 0) {
    return { ok: false, reason: `node ${sourceNode.id} (${sourceNode.type}) produces no output` };
  }
  const candidates = candidatesForRole(getAllowedTargetHandles(targetNode), opts.roleHint);
  const edges = opts.edges ?? [];
  // The pair alone was enough while every rule read only the two endpoints. A batch's
  // modality lock can come from the node wired INTO it, which is a third node, so a
  // caller that has the whole graph passes it; callers that do not are unchanged.
  const nodes = opts.nodes ?? [sourceNode, targetNode];

  // The first output wins; a later one is tried only when it cannot land — a direction's
  // `shots` feeds a prompt, its `direction` feeds a sequence, and the target decides which.
  for (const sourceHandle of sourceHandles) {
    for (const targetHandle of candidates) {
      const valid = isValidConnection(
        { source: sourceNode.id, sourceHandle, target: targetNode.id, targetHandle },
        edges,
        nodes,
      );
      if (valid) return { ok: true, sourceHandle, targetHandle };
    }
  }

  // A full handle is a limit, not a wrong pair: name the cap so the caller drops an input.
  const full = candidates.find((handle) => {
    const limit = getTargetHandleConnectionLimit(targetNode, handle, edges);
    return (
      limit !== undefined &&
      edges.filter((edge) => edge.target === targetNode.id && edge.targetHandle === handle)
        .length >= limit
    );
  });
  if (full) {
    const limit = getTargetHandleConnectionLimit(targetNode, full, edges);
    return {
      ok: false,
      reason: `${targetNode.type ?? '?'} "${targetNode.id}" takes at most ${limit} on ${full}; drop an input`,
    };
  }

  return {
    ok: false,
    reason: opts.roleHint
      ? `no free ${opts.roleHint} handle on ${targetNode.type ?? '?'} "${targetNode.id}" (tried ${candidates.join(', ') || 'nothing'})`
      : `no compatible handle from ${sourceNode.type ?? '?'} to ${targetNode.type ?? '?'}`,
  };
}

/**
 * Write each batch's and each router's derived lock onto the node, so the graph that is
 * saved carries what the connection rules already resolve. This is the half the canvas does
 * on connect — it has a `BatchNode` effect and a `routerLockedType` call for it, an
 * agent-built graph has nobody, and `materializeBatch` reads `data`, not the edge list.
 *
 * Without the router half a headless router reached the browser with no `lockedType`, so
 * `sourceModality` answered undefined and nothing downstream of it could ever be wired.
 *
 * Explicit wins, an unwired node is left alone, and the array identity is preserved when
 * nothing changed so callers that diff on reference are unaffected.
 */
function stampDerivedLocks(nodes: WorkflowNode[], edges: GraphEdgeLike[]): WorkflowNode[] {
  let changed = false;
  const stamped = nodes.map((node) => {
    if (node.type === 'batch' && !batchItemType(node.data)) {
      const locked = batchLockedType(node, edges, nodes);
      if (!locked) return node;
      changed = true;
      return { ...node, data: { ...node.data, itemType: locked } };
    }
    if (node.type === 'router' && !node.data?.['lockedType']) {
      const locked = routerLockedType(node, edges, nodes);
      if (!locked) return node;
      changed = true;
      return { ...node, data: { ...node.data, lockedType: locked } };
    }
    return node;
  });
  return changed ? stamped : nodes;
}

function makeEdge(
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string,
): WorkflowEdge {
  return {
    id: `e:${source}:${target}:${targetHandle}`,
    source,
    target,
    sourceHandle,
    targetHandle,
    type: 'dataType',
    className: 'studio-edge',
    data: { dataType: inferDataType(sourceHandle), pathType: 'button' },
  };
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export function autoLayout(nodes: WorkflowNode[], edges: WorkflowEdge[]): WorkflowNode[] {
  const ids = new Set(nodes.map((n) => n.id));
  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));

  for (let pass = 0; pass < nodes.length; pass += 1) {
    let changed = false;
    for (const edge of edges) {
      if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
      const next = (layer.get(edge.source) ?? 0) + 1;
      if (next > (layer.get(edge.target) ?? 0)) {
        layer.set(edge.target, next);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Group nodes by layer (column), preserving their original order within each.
  const byLayer = new Map<number, WorkflowNode[]>();
  for (const node of nodes) {
    const depth = layer.get(node.id) ?? 0;
    const column = byLayer.get(depth) ?? [];
    column.push(node);
    byLayer.set(depth, column);
  }

  // Column x-offsets: each column starts past the widest box of every column
  // before it, plus one gutter — so no node ever reaches into the next column.
  const maxDepth = byLayer.size === 0 ? 0 : Math.max(...byLayer.keys());
  const columnX = new Map<number, number>();
  let x = 0;
  for (let depth = 0; depth <= maxDepth; depth += 1) {
    columnX.set(depth, x);
    const column = byLayer.get(depth) ?? [];
    const widest = column.reduce((max, node) => Math.max(max, nodeBoxWidth(node)), 0);
    x += (widest || DEFAULT_NODE_WIDTH) + LAYOUT_GUTTER;
  }

  // Rows. The first column stacks top to bottom. Every later column is ordered by, and
  // sits level with, the middle of the nodes wired into it, so a node lands beside what
  // feeds it instead of at the top of its column with every wire climbing up to it.
  const positionById = new Map<string, { x: number; y: number }>();
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const middleOf = (id: string): number | undefined => {
    const at = positionById.get(id);
    const node = byId.get(id);
    return at && node ? at.y + nodeBoxHeight(node) / 2 : undefined;
  };
  for (let depth = 0; depth <= maxDepth; depth += 1) {
    const wanted = (byLayer.get(depth) ?? []).map((node, order) => {
      const upstream = edges
        .filter((edge) => edge.target === node.id)
        .map((edge) => middleOf(edge.source))
        .filter((middle): middle is number => middle !== undefined);
      const y =
        upstream.length > 0
          ? upstream.reduce((sum, middle) => sum + middle, 0) / upstream.length -
            nodeBoxHeight(node) / 2
          : Number.NEGATIVE_INFINITY;
      return { node, y, order };
    });
    wanted.sort((a, b) => a.y - b.y || a.order - b.order);
    let floor = 0;
    for (const { node, y } of wanted) {
      const top = Math.max(floor, y);
      positionById.set(node.id, { x: columnX.get(depth) ?? 0, y: top });
      floor = top + nodeBoxHeight(node) + LAYOUT_GUTTER;
    }
  }

  return nodes.map((node) => ({
    ...node,
    position: positionById.get(node.id) ?? node.position,
  }));
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

export interface BuildResult {
  graph: WorkflowGraph;
  warnings: string[];
  errors: string[];
}

function makeNode(
  id: string,
  type: string,
  dataOverrides: Record<string, unknown> = {},
): { node: WorkflowNode; changes: string[] } {
  const { data, style, changes } = createNodeDataChecked(type as StudioNodeType, dataOverrides);
  const node: WorkflowNode = { id, type, position: { x: 0, y: 0 }, data };
  if (style) {
    node.style = style;
    node.width = style.width;
    node.height = style.height;
  }
  return { node, changes: changes.map((change) => `node "${id}": ${change}`) };
}

// ---------------------------------------------------------------------------
// Prompt presence
// ---------------------------------------------------------------------------
//
// A generator with no prompt — neither its own prompt text nor a wired prompt
// source — renders as an empty node the user cannot run. The agent has always
// been *told* to write prompts (prompts.ts), but nothing checked, so a dropped
// prompt landed silently on the canvas. These predicates are the check.

/** Generator types and the own-data field carrying their prompt. */
export const PROMPT_FIELD_BY_GENERATOR: Record<string, string> = {
  nanoGen: 'positivePrompt',
  videoGen: 'prompt',
  veoDirector: 'prompt',
  veoFast: 'prompt',
  omniGen: 'prompt',
  hyperframesAgent: 'prompt',
};

const PROMPT_TARGET_HANDLES = new Set(['prompt', 'prompt-in']);

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim().length > 0;

const hasWiredPrompt = (nodeId: string, edges: GraphEdgeLike[]): boolean =>
  edges.some(
    (edge) => edge.target === nodeId && PROMPT_TARGET_HANDLES.has(edge.targetHandle ?? ''),
  );

/**
 * True when this node needs a prompt to produce anything and has none.
 *
 * A generator is satisfied by either its own prompt field or a wired prompt
 * source; a `string` node is satisfied by its own `value` or by any incoming
 * edge (its text is produced upstream).
 */
export function nodeIsMissingPrompt(node: GraphNodeLike, edges: GraphEdgeLike[]): boolean {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const promptField = PROMPT_FIELD_BY_GENERATOR[node.type ?? ''];
  if (promptField) {
    return !hasText(data[promptField]) && !hasWiredPrompt(node.id, edges);
  }
  if (node.type === 'string') {
    return !hasText(data.value) && !edges.some((edge) => edge.target === node.id);
  }
  return false;
}

const missingPromptMessage = (node: GraphNodeLike): string =>
  node.type === 'string'
    ? `prompt node "${node.id}" has no text and nothing feeding it`
    : `${node.type} "${node.id}" has no prompt and no prompt input wired to it`;

export function buildWorkflowGraph(
  nodeSpecs: NodeSpec[],
  connectSpecs: ConnectSpec[] = [],
  opts: { metadata?: Record<string, unknown> } = {},
): BuildResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nodes: WorkflowNode[] = [];
  const seen = new Set<string>();

  for (const spec of nodeSpecs) {
    if (seen.has(spec.ref)) {
      errors.push(`duplicate node ref "${spec.ref}"`);
      continue;
    }
    if (!isStudioNodeType(spec.type)) {
      errors.push(`unknown node type "${spec.type}" for ref "${spec.ref}"`);
      continue;
    }
    seen.add(spec.ref);
    const raw = rawMarksRefusal(spec.ref, spec.data);
    if (raw) {
      errors.push(raw);
      continue;
    }
    const made = makeNode(spec.ref, spec.type, spec.data);
    for (const port of spec.ports ?? []) {
      const marked = markPipelinePort(made.node, port);
      if (marked.ok)
        made.node.data = { ...made.node.data, [PIPELINE_PORT_MARKS_KEY]: marked.marks };
      else errors.push(marked.reason);
    }
    nodes.push(made.node);
    // A build is all-or-nothing under `failOnError`, so a coerced config is reported
    // here rather than aborting the whole fragment over one dropped key. A direction's sequence
    // is the exception: it is refused whole, never coerced, so building on without it would
    // write a different cut than the one asked for.
    if (spec.type === 'direction') errors.push(...made.changes);
    else warnings.push(...made.changes);
  }

  const edges: WorkflowEdge[] = [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  for (const spec of connectSpecs) {
    const from = nodeById.get(spec.from_ref);
    const to = nodeById.get(spec.to_ref);
    if (!from || !to) {
      errors.push(`connection references missing node: ${spec.from_ref} → ${spec.to_ref}`);
      continue;
    }
    const resolved = resolveConnection(from, to, { roleHint: spec.role, edges, nodes });
    if (!resolved.ok) {
      errors.push(resolved.reason);
      continue;
    }
    edges.push(makeEdge(from.id, resolved.sourceHandle, to.id, resolved.targetHandle));
  }

  for (const node of nodes) {
    if (nodeIsMissingPrompt(node, edges)) warnings.push(missingPromptMessage(node));
  }
  errors.push(...directionLengthProblems(nodes, edges).map((problem) => problem.reason));

  const graph: WorkflowGraph = { nodes: autoLayout(stampDerivedLocks(nodes, edges), edges), edges };
  if (opts.metadata) graph.metadata = opts.metadata;
  return { graph, warnings, errors };
}

// ---------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------

function lowestFreeY(nodes: WorkflowNode[]): number {
  if (nodes.length === 0) return 0;
  // A string/prompt node has no `height`; falling back to 0 (the old behaviour)
  // let incoming nodes land on top of it. Use the sane min-height fallback so the
  // merge always drops new work clear of existing nodes.
  const bottom = Math.max(...nodes.map((n) => n.position.y + nodeBoxHeight(n)));
  return bottom + LAYOUT_GUTTER;
}

/**
 * Fold `incoming` into `base` additively. A node the base already carries keeps
 * its position — the user arranged it — but takes the incoming data; anything
 * new is dropped below the base so it never lands on top of existing work.
 *
 * Additive is the only safe merge when a human may be editing the same canvas:
 * replacing the graph wholesale reads to the browser's realtime merge as a
 * remote deletion of everything omitted, and the user's work disappears.
 */
export function mergeGraphs(base: WorkflowGraph, incoming: WorkflowGraph): WorkflowGraph {
  const basePositions = new Map(base.nodes.map((n) => [n.id, n.position]));
  // Measured on the base as it will stand: a node the incoming graph re-sizes keeps its
  // position but takes the incoming box, so new work has to clear that box, not the old one.
  const incomingById = new Map(incoming.nodes.map((n) => [n.id, n]));
  const offsetY = lowestFreeY(
    base.nodes.map((n) => {
      const next = incomingById.get(n.id);
      return next ? { ...next, position: n.position } : n;
    }),
  );

  const nodes = new Map(base.nodes.map((n) => [n.id, n]));
  for (const node of incoming.nodes) {
    const existing = basePositions.get(node.id);
    nodes.set(node.id, {
      ...node,
      position: existing ?? { x: node.position.x, y: node.position.y + offsetY },
    });
  }

  const edges = new Map(base.edges.map((e) => [e.id, e]));
  for (const edge of incoming.edges) edges.set(edge.id, edge);

  const graph: WorkflowGraph = { nodes: [...nodes.values()], edges: [...edges.values()] };
  if (base.metadata || incoming.metadata) {
    graph.metadata = { ...(base.metadata ?? {}), ...(incoming.metadata ?? {}) };
  }
  return graph;
}

/**
 * Rename every node in `graph` whose id is already `taken`, carrying its edges with it.
 *
 * `mergeGraphs` keys nodes by raw id and `.set()` overwrites, which is CORRECT for
 * re-applying the same workflow in place (the node keeps the user's position and takes the
 * new data). It is wrong for seeding a SECOND library template: two templates that both
 * ship node ids `brief` and `gen` merged into one pair, so seeding both produced a
 * two-node canvas that spliced half of each workflow together. Namespacing the INCOMING
 * ids before the merge fixes the seed without touching the in-place update.
 *
 * Only collisions are renamed, so a seed that lands on a clear canvas keeps its own ids and
 * ops in the same call can still name them.
 */
export function namespaceGraphIds(
  graph: WorkflowGraph,
  taken: ReadonlySet<string>,
  token: string,
): WorkflowGraph {
  const renamed = new Map<string, string>();
  for (const node of graph.nodes) {
    if (taken.has(node.id)) renamed.set(node.id, `${token}:${node.id}`);
  }
  if (renamed.size === 0) return graph;

  const rename = (id: string): string => renamed.get(id) ?? id;
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      renamed.has(node.id) ? { ...node, id: rename(node.id) } : node,
    ),
    edges: graph.edges.map((edge) => {
      if (!renamed.has(edge.source) && !renamed.has(edge.target)) return edge;
      const source = rename(edge.source);
      const target = rename(edge.target);
      // Same id shape `makeEdge` writes, so a namespaced edge is indistinguishable from
      // one the builder made — and cannot collide with the edge it was copied from.
      return { ...edge, id: `e:${source}:${target}:${edge.targetHandle}`, source, target };
    }),
  };
}

// ---------------------------------------------------------------------------
// Surgical edits
// ---------------------------------------------------------------------------

export interface AttachMediaInput {
  /** media.assets id, when the media came from the Library. Persisted on the node
   *  so the generation it feeds can be traced back to it. */
  assetId?: string;
  /** Exact media.asset_versions id selected for this generation. */
  versionId?: string;
  bucket: string;
  storagePath: string;
  fileName?: string;
  mediaKind: WorkflowMediaKind;
  referenceType?: ImageReferenceType;
  /** The asset's real pixel size, when the Library knows it — see `attach_media`. */
  width?: number;
  height?: number;
  /**
   * Set when bucket/storagePath are a Library RENDITION of the asset (a PSD's
   * `preview_image`, an MKV's proxy) rather than its original. Server-resolved only.
   */
  renditionRole?: string;
}

export type WorkflowEditOp =
  | { op: 'add_node'; ref: string; type: string; data?: Record<string, unknown> }
  | { op: 'remove_node'; id: string }
  | { op: 'update_node'; id: string; data: Record<string, unknown> }
  | { op: 'connect'; from: string; to: string; role?: string }
  | { op: 'disconnect'; from?: string; to?: string; targetHandle?: string }
  | { op: 'rewire'; from: string; to: string; role?: string }
  | { op: 'attach_library_asset'; id: string; asset_id: string; version_id?: string }
  | { op: 'attach_unsplash_photo'; id: string; photo_id: string }
  | { op: 'attach_media'; id: string; media: AttachMediaInput }
  | { op: 'detach_media'; id: string }
  | { op: 'rename'; id: string; label: string }
  | { op: 'set_timeline'; id: string; items: TimelineItemSpec[] }
  | ({ op: 'mark_port'; id: string } & PipelinePortSpec)
  | { op: 'unmark_port'; id: string; port_id: string };

/** One op that was refused: its position in the call, what it was, and why. */
export interface FailedOp {
  index: number;
  op: string;
  reason: string;
}

export interface ApplyResult {
  graph: WorkflowGraph;
  errors: string[];
  /** The same refusals as `errors`, grouped by the op that caused each. */
  failedOps: FailedOp[];
  /** Applied, but worth saying out loud — the caller reports these without refusing. */
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Pipeline port marks
// ---------------------------------------------------------------------------
//
// The wire shape is flat and snake_case for a model; what lands on the node is the
// camelCase `PipelinePortMark` the canvas and the drafter read (pipeline-draft.ts).

const portKindFits = (kind: PipelinePortKind, dataType: string): boolean =>
  dataType === kind ||
  (kind === 'element' && dataType === 'image') ||
  (dataType === 'media' && kind !== 'text');

const rawMarksRefusal = (nodeId: string, data: Record<string, unknown> | undefined) =>
  data && PIPELINE_PORT_MARKS_KEY in data
    ? `node "${nodeId}": pipeline ports are marked with the mark_port op, not written into data`
    : null;

export type MarkResult = { ok: true; marks: PipelinePortMark[] } | { ok: false; reason: string };

/**
 * The node's marks with this port added (or replaced, by direction + id), or the sentence
 * naming why the port cannot sit there. One check for every writer — studio_workflow edit
 * and build, the pipeline tools' declared ports — so what an agent marks is what publishes.
 */
export function markPipelinePort(node: WorkflowNode, spec: PipelinePortSpec): MarkResult {
  const named = `${spec.direction === 'input' ? 'Input' : 'Output'} "${spec.label}" (${spec.port_id})`;
  const where = `${node.type} "${node.id}"`;
  const refuse = (why: string): MarkResult => ({
    ok: false,
    reason: `${named} on ${where}: ${why}`,
  });
  let mark: unknown;

  if (spec.direction === 'output') {
    const extras = (['kind', 'handle_id', 'required', 'element_categories'] as const).filter(
      (key) => spec[key] !== undefined,
    );
    if (extras.length > 0)
      return refuse(`an output takes only port_id and label, not ${extras.join(', ')}.`);
    if (getAllowedSourceHandles(node).length === 0)
      return refuse('this node produces nothing to return.');
    mark = { direction: 'output', id: spec.port_id, label: spec.label };
  } else {
    if (!spec.kind)
      return refuse('an input needs kind (text, image, video, audio, element or direction).');
    if (spec.kind === 'element' && !spec.element_categories?.length) {
      return refuse(
        'an element input needs element_categories, e.g. ["product"] or ["character"].',
      );
    }
    if (spec.kind !== 'element' && spec.element_categories) {
      return refuse('element_categories belong to an element input only.');
    }
    const handles = getAllowedTargetHandles(node);
    const listed = handles.length ? handles.join(', ') : 'none';
    if (spec.handle_id === undefined) {
      const own = pipelinePlaceholderPortKind(node.type);
      if (!own) {
        return refuse(
          `needs handle_id — this is not a placeholder node. Its input handles: ${listed}.`,
        );
      }
      if (own !== spec.kind)
        return refuse(`a ${node.type} placeholder carries ${own}, not ${spec.kind}.`);
    } else {
      if (!handles.includes(spec.handle_id)) {
        return refuse(`it has no input handle "${spec.handle_id}". Its input handles: ${listed}.`);
      }
      const dataType =
        getStudioPortMetadata(node, 'input').find((port) => port.id === spec.handle_id)?.dataType ??
        'text';
      if (!portKindFits(spec.kind, dataType)) {
        return refuse(`handle "${spec.handle_id}" takes ${dataType}, not ${spec.kind}.`);
      }
    }
    mark = {
      direction: 'input',
      id: spec.port_id,
      label: spec.label,
      kind: spec.kind,
      ...(spec.handle_id === undefined ? {} : { handleId: spec.handle_id }),
      ...(spec.required === undefined ? {} : { required: spec.required }),
      ...(spec.element_categories ? { elementCategories: spec.element_categories } : {}),
    };
  }

  const parsed = pipelinePortMarkSchema.safeParse(mark);
  if (!parsed.success) {
    return refuse(
      parsed.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`).join('; '),
    );
  }
  const marks = [
    ...readPipelinePortMarks(node.data).filter(
      (existing) => !(existing.direction === spec.direction && existing.id === spec.port_id),
    ),
    parsed.data,
  ];
  if (!pipelinePortMarksSchema.safeParse(marks).success) {
    return refuse('a node carries at most 8 ports.');
  }
  return { ok: true, marks };
}

/** Node data with these marks, the key dropped when none are left. */
function withMarks(
  data: Record<string, unknown>,
  marks: PipelinePortMark[],
): Record<string, unknown> {
  if (marks.length > 0) return { ...data, [PIPELINE_PORT_MARKS_KEY]: marks };
  const { [PIPELINE_PORT_MARKS_KEY]: _dropped, ...rest } = data;
  return rest;
}

/** The same graph with every pipeline mark removed. */
export function clearPipelinePortMarks(graph: WorkflowGraph): WorkflowGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      PIPELINE_PORT_MARKS_KEY in (node.data ?? {})
        ? { ...node, data: withMarks(node.data, []) }
        : node,
    ),
  };
}

// ---------------------------------------------------------------------------
// Edges the canvas would not render
// ---------------------------------------------------------------------------

/**
 * Why the open canvas would drop this edge, or null. The browser's `normalizeEdges` drops,
 * silently, any edge whose target handle is outside the node's allowed set (bar the dynamic
 * `clip-*` slots and an apiRender whose template contract has not loaded) or whose source
 * handle the source does not emit.
 */
function edgeRenderProblem(
  edge: WorkflowEdge,
  byId: ReadonlyMap<string, WorkflowNode>,
): string | null {
  const target = byId.get(edge.target);
  const source = byId.get(edge.source);
  const wire = `${edge.source}.${edge.sourceHandle ?? 'out'} → ${edge.target}.${edge.targetHandle ?? 'in'}`;
  if (target && edge.targetHandle) {
    const handle = edge.targetHandle;
    const allowed = getAllowedTargetHandles(target);
    const unknowableTemplate =
      target.type === 'apiRender' &&
      handle.startsWith('variable-') &&
      !Array.isArray(target.data?.['variableDefinitions']);
    if (!allowed.includes(handle) && !handle.startsWith('clip-') && !unknowableTemplate) {
      return `The wire ${wire} lands on "${handle}", which ${target.type} "${target.id}" does not render (its inputs: ${allowed.join(', ') || 'none'}); the canvas would drop it.`;
    }
  }
  if (source && edge.sourceHandle) {
    const emits = getAllowedSourceHandles(source);
    if (emits.length > 0 && !emits.includes(edge.sourceHandle)) {
      return `The wire ${wire} leaves "${edge.sourceHandle}", which ${source.type} "${source.id}" does not emit (its outputs: ${emits.join(', ')}); the canvas would drop it.`;
    }
  }
  return null;
}

/**
 * Edges `after` carries that the canvas would drop, limited to the ones this change made
 * unrenderable — added, or valid before it. An edge already broken in `before` is the
 * canvas's history, not this write's doing.
 */
export function unrenderableEdges(
  before: WorkflowGraph,
  after: WorkflowGraph,
): Array<{ edgeId: string; reason: string }> {
  const beforeById = new Map(before.nodes.map((node) => [node.id, node]));
  const afterById = new Map(after.nodes.map((node) => [node.id, node]));
  const brokenBefore = new Set(
    before.edges.filter((edge) => edgeRenderProblem(edge, beforeById)).map((edge) => edge.id),
  );
  const known = new Set(before.edges.map((edge) => edge.id));
  return after.edges.flatMap((edge) => {
    if (known.has(edge.id) && brokenBefore.has(edge.id)) return [];
    const reason = edgeRenderProblem(edge, afterById);
    return reason ? [{ edgeId: edge.id, reason }] : [];
  });
}

const REFERENCE_NODE_KIND: Record<string, WorkflowMediaKind> = {
  image: 'image',
  video: 'video',
  audio: 'audio',
  document: 'document',
};

// `assetId` is part of the media, not decoration: it is the only durable link
// from a node back to the Library asset it holds, and register-canvas reads it
// off the persisted graph to answer "what did this generation come from". A
// detach that left it behind would credit the next generation to media the node
// no longer carries.
const MEDIA_DATA_KEYS = [
  'assetId',
  'assetVersionId',
  'sourcePath',
  'bucket',
  'sourceUrl',
  'fileName',
  'referenceType',
  'renditionRole',
  // A hotlinked Unsplash reference (`attach_unsplash_photo`) is held as a URL plus the
  // photographer credit the canvas must keep rendering beside it.
  'image',
  'attribution',
];

/**
 * Place the nodes this call created.
 *
 * `buildWorkflowGraph` lays its graph out; `applyOps` never did, and `makeNode` starts
 * every node at the origin — so a run of `add_node` ops stacked them all at (0, 0).
 * That is the "it jumbles them everywhere" users report, and it is not self-healing: a
 * later layout pass keeps the position of every node it already knows, so `autoLayout`
 * preserves the pile rather than resolving it.
 *
 * A node that was already here keeps the position the user gave it. A new node wired to
 * one already placed lands beside it — right of its upstream, else left of its downstream —
 * moved down past anything it would cover. New work wired to nothing placed is laid out
 * among itself and dropped clear below everything that came before (`mergeGraphs`' rule).
 */
function placeNewNodes(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  addedIds: ReadonlySet<string>,
): WorkflowNode[] {
  if (addedIds.size === 0) return nodes;
  // Membership in `nodes`, never in `addedIds` alone — an add followed by a remove in
  // the same call leaves an id here that no longer has a node to place.
  const fresh = nodes.filter((node) => addedIds.has(node.id));
  if (fresh.length === 0) return nodes;

  const placed = new Map(nodes.filter((node) => !addedIds.has(node.id)).map((n) => [n.id, n]));
  let pending = fresh;
  for (let progressed = true; progressed && pending.length > 0; ) {
    progressed = false;
    const unplaced: WorkflowNode[] = [];
    for (const node of pending) {
      const upstream = edges.find((e) => e.target === node.id && placed.has(e.source));
      const downstream = edges.find((e) => e.source === node.id && placed.has(e.target));
      const anchor = placed.get(upstream?.source ?? downstream?.target ?? '');
      if (!anchor) {
        unplaced.push(node);
        continue;
      }
      const x = upstream
        ? anchor.position.x + nodeBoxWidth(anchor) + LAYOUT_GUTTER
        : anchor.position.x - nodeBoxWidth(node) - LAYOUT_GUTTER;
      const position = clearSpot(node, x, anchor.position.y, [...placed.values()]);
      placed.set(node.id, { ...node, position });
      progressed = true;
    }
    pending = unplaced;
  }

  const offsetY = lowestFreeY([...placed.values()]);
  const loose = new Set(pending.map((node) => node.id));
  const among = edges.filter((edge) => loose.has(edge.source) && loose.has(edge.target));
  for (const node of autoLayout(pending, among)) {
    placed.set(node.id, {
      ...node,
      position: { x: node.position.x, y: node.position.y + offsetY },
    });
  }
  return nodes.map((node) => placed.get(node.id) ?? node);
}

/** The first spot at (x, y) or straight below it where `node` covers no other box. */
function clearSpot(
  node: WorkflowNode,
  x: number,
  y: number,
  others: readonly WorkflowNode[],
): { x: number; y: number } {
  const width = nodeBoxWidth(node);
  const height = nodeBoxHeight(node);
  let top = y;
  for (let guard = 0; guard <= others.length; guard += 1) {
    const blocker = others.find(
      (other) =>
        x < other.position.x + nodeBoxWidth(other) &&
        other.position.x < x + width &&
        top < other.position.y + nodeBoxHeight(other) &&
        other.position.y < top + height,
    );
    if (!blocker) break;
    top = blocker.position.y + nodeBoxHeight(blocker) + LAYOUT_GUTTER;
  }
  return { x, y: top };
}

export function applyOps(graph: WorkflowGraph, ops: WorkflowEditOp[]): ApplyResult {
  let nodes: WorkflowNode[] = [...graph.nodes];
  let edges: WorkflowEdge[] = [...graph.edges];
  const errors: string[] = [];
  const failedOps: FailedOp[] = [];
  const warnings: string[] = [];
  const addedIds = new Set<string>();

  const replaceNode = (id: string, mutate: (node: WorkflowNode) => WorkflowNode): boolean => {
    const index = nodes.findIndex((n) => n.id === id);
    if (index === -1) return false;
    nodes = nodes.map((n, i) => (i === index ? mutate({ ...n, data: { ...n.data } }) : n));
    return true;
  };

  for (const [opIndex, op] of ops.entries()) {
    const refusedBefore = errors.length;
    const raw =
      op.op === 'add_node' || op.op === 'update_node'
        ? rawMarksRefusal(op.op === 'add_node' ? op.ref : op.id, op.data)
        : null;
    if (raw) errors.push(raw);
    else
      switch (op.op) {
        case 'add_node': {
          if (nodes.some((n) => n.id === op.ref)) {
            errors.push(`node "${op.ref}" already exists`);
            break;
          }
          if (!isStudioNodeType(op.type)) {
            errors.push(`unknown node type "${op.type}"`);
            break;
          }
          const made = makeNode(op.ref, op.type, op.data);
          // Rejections, not warnings: `update_node` has always reported a dropped config
          // key this way, and an add that says nothing is how `{anchor:"bottom"}` became
          // a stored `{}` nobody could see.
          errors.push(...made.changes);
          nodes = [...nodes, made.node];
          addedIds.add(made.node.id);
          break;
        }
        case 'remove_node': {
          if (!nodes.some((n) => n.id === op.id)) {
            errors.push(`node "${op.id}" not found`);
            break;
          }
          nodes = nodes.filter((n) => n.id !== op.id);
          edges = edges.filter((e) => e.source !== op.id && e.target !== op.id);
          break;
        }
        case 'update_node': {
          // Timeline placements have their own validated op. Letting update_node
          // write `items` raw invites exactly one failure mode: an agent mimicking
          // the read-projection's compact strings, which renders three empty clips.
          const target = nodes.find((n) => n.id === op.id);
          if (target?.type === 'timelineEditor' && 'items' in op.data) {
            errors.push(`set "${op.id}" timeline items with the set_timeline op, not update_node`);
            break;
          }
          // add_node coerces via createNodeData; without this an update_node was the one
          // way an illegal enum-shaped config reached the node and sat there until Run.
          const coerced = target
            ? coerceNodeConfig(target.type as StudioNodeType, op.data, target.data ?? {})
            : { data: op.data, changes: [] };
          errors.push(...coerced.changes.map((change) => `node "${op.id}": ${change}`));
          if (!replaceNode(op.id, (n) => ({ ...n, data: { ...n.data, ...coerced.data } }))) {
            errors.push(`node "${op.id}" not found`);
          }
          break;
        }
        case 'rename': {
          if (!replaceNode(op.id, (n) => ({ ...n, data: { ...n.data, label: op.label } }))) {
            errors.push(`node "${op.id}" not found`);
          }
          break;
        }
        case 'connect': {
          const result = connectNodes(nodes, edges, op.from, op.to, op.role);
          if (!result.ok) errors.push(result.reason);
          else {
            edges = [...edges, result.edge];
          }
          break;
        }
        case 'rewire': {
          // Resolve against the post-detach edge list (occupancy is what makes the new
          // handle free), but do not COMMIT the detach until the new edge is legal.
          // Filtering first and only then validating is how one rejected rewire deleted
          // all 25 outgoing edges of a node and reported persisted: true.
          const detached = edges.filter((e) => e.source !== op.from);
          const result = connectNodes(nodes, detached, op.from, op.to, op.role);
          if (!result.ok) errors.push(result.reason);
          else {
            edges = [...detached, result.edge];
          }
          break;
        }
        case 'disconnect': {
          if (op.from === undefined && op.to === undefined && op.targetHandle === undefined) {
            errors.push('disconnect requires at least one of from / to / targetHandle');
            break;
          }
          edges = edges.filter(
            (e) =>
              !(
                (op.from === undefined || e.source === op.from) &&
                (op.to === undefined || e.target === op.to) &&
                (op.targetHandle === undefined || e.targetHandle === op.targetHandle)
              ),
          );
          break;
        }
        case 'attach_media': {
          const node = nodes.find((n) => n.id === op.id);
          if (!node) {
            errors.push(`node "${op.id}" not found`);
            break;
          }
          const expected = REFERENCE_NODE_KIND[node.type];
          if (!expected) {
            errors.push(`node "${op.id}" (${node.type}) cannot hold an attached asset`);
            break;
          }
          if (expected !== op.media.mediaKind) {
            errors.push(`cannot attach ${op.media.mediaKind} to a ${node.type} node`);
            break;
          }
          // An `image` node is born 1:1 and the browser only re-snaps when the ratio it
          // DETECTS disagrees with `data.aspectRatio` — so a 9:16 photo attached under a
          // stale 1:1 renders square forever. The Library knows the real pixels here.
          const ratio =
            node.type === 'image' && op.media.width && op.media.height
              ? simplifyAspectRatio(op.media.width, op.media.height)
              : null;
          // Mirrors ImageNode.tsx's own snap so the agent and the canvas size the node
          // the same way.
          const box = ratio
            ? snapNodeDimensionsToAspectRatio({
                aspectRatio: ratio,
                currentWidth: node.style?.width ?? node.width,
                currentHeight: node.style?.height ?? node.height,
                minWidth: 200,
                minHeight: 200,
                fallbackWidth: 200,
              })
            : null;
          replaceNode(op.id, (n) => ({
            ...n,
            ...(box ? { style: { ...n.style, ...box }, width: box.width, height: box.height } : {}),
            data: {
              ...n.data,
              // Written even when undefined: attaching different media to a node
              // that already held a Library asset must not leave the old id behind.
              assetId: op.media.assetId,
              assetVersionId: op.media.versionId,
              sourcePath: op.media.storagePath,
              bucket: op.media.bucket,
              fileName: op.media.fileName,
              // Written even when undefined, like assetId: the canvas must know it shows a
              // rendition, and new media must not inherit the old one's flag.
              renditionRole: op.media.renditionRole,
              // Storage media replaces a hotlinked Unsplash photo whole — its URL and its
              // photographer credit must not outlive it.
              image: undefined,
              attribution: undefined,
              ...(ratio ? { aspectRatio: ratio } : {}),
              ...(node.type === 'image'
                ? { referenceType: op.media.referenceType ?? 'default' }
                : {}),
            },
          }));
          break;
        }
        case 'attach_library_asset': {
          errors.push(
            `attach_library_asset for node "${op.id}" must be resolved through the Library boundary`,
          );
          break;
        }
        case 'attach_unsplash_photo': {
          errors.push(
            `attach_unsplash_photo for node "${op.id}" must be resolved through the Unsplash boundary`,
          );
          break;
        }
        case 'detach_media': {
          if (!replaceNode(op.id, (n) => ({ ...n, data: dropKeys(n.data, MEDIA_DATA_KEYS) }))) {
            errors.push(`node "${op.id}" not found`);
          }
          break;
        }
        case 'set_timeline': {
          const node = nodes.find((n) => n.id === op.id);
          if (!node) {
            errors.push(`node "${op.id}" not found`);
            break;
          }
          if (node.type !== 'timelineEditor') {
            errors.push(`node "${op.id}" (${node.type}) has no timeline; only timelineEditor does`);
            break;
          }

          // Wiring a clip into the pool is what makes it placeable. An item naming a
          // node that is not connected to `media-in` renders nothing at all — and
          // renders nothing SILENTLY, which is the worst way for this to fail.
          const pooled = new Set(
            edges
              .filter((e) => e.target === op.id && isTimelineMediaHandle(e.targetHandle))
              .map((e) => e.source),
          );
          const orphans = op.items.filter((item) => !pooled.has(item.sourceNodeId));
          if (orphans.length > 0) {
            const names = [...new Set(orphans.map((o) => o.sourceNodeId))].join(', ');
            errors.push(
              `cannot place ${names} on "${op.id}": connect each clip to its ${TIMELINE_MEDIA_INPUT_HANDLE} handle first`,
            );
            break;
          }

          // Pooled but empty: a clip whose generator has not run yet. Legitimate order of
          // work, so this does not refuse — but assembling a timeline out of nodes that
          // hold nothing produced a cut that LOOKED built and rendered empty.
          const empty = [...new Set(op.items.map((item) => item.sourceNodeId))].filter((id) =>
            nodes.some((n) => n.id === id && !nodeCarriesMedia(n.data)),
          );
          if (empty.length > 0) {
            warnings.push(
              `timeline "${op.id}" places ${empty.join(', ')}, which hold no media yet — run those nodes before rendering or the cut comes out empty`,
            );
          }

          const items = [...op.items]
            .sort((a, b) => a.order - b.order)
            .map((item, index) => ({
              ...item,
              id: `ti:${op.id}:${index}:${item.sourceNodeId}`,
              order: index,
            }));
          // `committed: false` re-arms the manual gate: the human opens the editor,
          // reviews the cut the agent laid down, and presses Render & Continue.
          replaceNode(op.id, (n) => ({ ...n, data: { ...n.data, items, committed: false } }));
          break;
        }
        case 'mark_port': {
          const node = nodes.find((n) => n.id === op.id);
          if (!node) {
            errors.push(`node "${op.id}" not found`);
            break;
          }
          const { op: _op, id: _id, ...spec } = op;
          const marked = markPipelinePort(node, spec);
          if (!marked.ok) errors.push(marked.reason);
          else replaceNode(op.id, (n) => ({ ...n, data: withMarks(n.data, marked.marks) }));
          break;
        }
        case 'unmark_port': {
          const node = nodes.find((n) => n.id === op.id);
          const marks = readPipelinePortMarks(node?.data);
          if (!node || !marks.some((mark) => mark.id === op.port_id)) {
            errors.push(`node "${op.id}" has no pipeline port "${op.port_id}"`);
            break;
          }
          const kept = marks.filter((mark) => mark.id !== op.port_id);
          replaceNode(op.id, (n) => ({ ...n, data: withMarks(n.data, kept) }));
          break;
        }
      }
    if (errors.length > refusedBefore) {
      failedOps.push({
        index: opIndex,
        op: describeOp(op),
        reason: errors.slice(refusedBefore).join('; '),
      });
    }
  }

  // The length rule reads the whole graph (a model change on the generator, a longer shot on the
  // direction, a new wire), so it is judged once on the result. Only what these ops introduced
  // refuses: a canvas that already broke it stays editable.
  const standing = new Set(
    directionLengthProblems(graph.nodes, graph.edges).map((problem) => problem.reason),
  );
  const introduced = directionLengthProblems(nodes, edges).filter(
    (problem) => !standing.has(problem.reason),
  );
  if (introduced.length > 0) {
    const reasons = introduced.map((problem) => problem.reason);
    errors.push(...reasons);
    failedOps.push({ index: ops.length - 1, op: 'direction length rule', reason: reasons.join('; ') });
  }

  const graphOut: WorkflowGraph = {
    nodes: stampDerivedLocks(placeNewNodes(nodes, edges, addedIds), edges),
    edges,
  };
  if (graph.metadata) graphOut.metadata = graph.metadata;
  return { graph: graphOut, errors, failedOps, warnings };
}

/** An op as one short phrase: `connect a→b`, `update_node gen`. */
export function describeOp(op: WorkflowEditOp): string {
  if (op.op === 'add_node') return `add_node ${op.ref}`;
  if (op.op === 'connect' || op.op === 'rewire' || op.op === 'disconnect')
    return `${op.op} ${op.from ?? '*'}→${op.to ?? '*'}`;
  if (op.op === 'mark_port' || op.op === 'unmark_port') return `${op.op} ${op.id}.${op.port_id}`;
  return `${op.op} ${op.id}`;
}

function connectNodes(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  fromId: string,
  toId: string,
  role?: string,
): { ok: true; edge: WorkflowEdge } | { ok: false; reason: string } {
  const from = nodes.find((n) => n.id === fromId);
  const to = nodes.find((n) => n.id === toId);
  if (!from || !to)
    return { ok: false, reason: `connect references missing node: ${fromId} → ${toId}` };
  const resolved = resolveConnection(from, to, { roleHint: role, edges, nodes });
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  return {
    ok: true,
    edge: makeEdge(from.id, resolved.sourceHandle, to.id, resolved.targetHandle),
  };
}

function dropKeys(data: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const next = { ...data };
  for (const key of keys) delete next[key];
  return next;
}

// ---------------------------------------------------------------------------
// Whole-graph validation
// ---------------------------------------------------------------------------

export interface GraphIssue {
  code:
    | 'unknown_node_type'
    | 'dangling_edge'
    | 'invalid_connection'
    | 'missing_prompt'
    | 'cycle'
    | 'duplicate_connection'
    | 'target_at_capacity';
  message: string;
  nodeId?: string;
  edgeId?: string;
  severity: 'error' | 'warning';
  phase: 'edit' | 'run';
}

export interface ValidationResult {
  ok: boolean;
  issues: GraphIssue[];
}

export function validateWorkflowGraph(graph: {
  nodes: GraphNodeLike[];
  edges: GraphEdgeLike[];
}): ValidationResult {
  const issues: GraphIssue[] = [];
  const nodeIds = new Set(graph.nodes.map((n) => n.id));

  for (const node of graph.nodes) {
    if (!node.type || !(STUDIO_NODE_TYPES as readonly string[]).includes(node.type)) {
      issues.push({
        code: 'unknown_node_type',
        message: `unknown node type "${node.type}"`,
        nodeId: node.id,
        severity: 'error',
        phase: 'edit',
      });
      continue;
    }
    if (nodeIsMissingPrompt(node, graph.edges)) {
      issues.push({
        code: 'missing_prompt',
        message: missingPromptMessage(node),
        nodeId: node.id,
        severity: 'error',
        phase: 'run',
      });
    }
  }

  const connections = validateGraphConnections(graph.edges, graph.nodes);
  graph.edges.forEach((edge, index) => {
    const edgeId = edge.id ?? `edge[${index}]`;
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      issues.push({
        code: 'dangling_edge',
        message: `edge ${edgeId} references a missing node`,
        edgeId,
        severity: 'error',
        phase: 'edit',
      });
      return;
    }
    const validation = connections[index];
    if (!validation.valid) {
      const issueCode =
        validation.code === 'cycle' ||
        validation.code === 'duplicate_connection' ||
        validation.code === 'target_at_capacity'
          ? validation.code
          : 'invalid_connection';
      issues.push({
        code: issueCode,
        message: validation.message,
        edgeId,
        severity: 'error',
        phase: 'edit',
      });
    }
  });

  return { ok: issues.length === 0, issues };
}

// ---------------------------------------------------------------------------
// Wire schemas
// ---------------------------------------------------------------------------
//
// The specs an agent emits. Defined here, next to the functions that consume
// them, so the MCP `studio_workflow` tool and the in-app Canvas Composer share one
// action space instead of each hand-rolling a slightly different zod union.

const dataRecordSchema = z.record(z.string(), z.unknown());

/** The reference roles an image node renders (the canvas's `ImageReferenceType`). */
export const imageReferenceTypeSchema = z.enum(['default', 'product', 'color', 'person']);
export type ImageReferenceType = z.infer<typeof imageReferenceTypeSchema>;

export const attachMediaSchema = z
  .object({
    assetId: z
      .string()
      .optional()
      .describe('media.assets id when the media comes from the Library; keeps the usage trail.'),
    versionId: z
      .string()
      .optional()
      .describe('Pinned media.asset_versions id for reproducible generation provenance.'),
    bucket: z.string(),
    storagePath: z.string(),
    fileName: z.string().optional(),
    mediaKind: z.enum(['image', 'video', 'audio', 'document']),
    referenceType: imageReferenceTypeSchema.optional(),
  })
  .strict();

export const workflowEditOpSchema = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('add_node'),
      ref: z.string(),
      type: z.string(),
      data: dataRecordSchema.optional(),
    })
    .strict(),
  z.object({ op: z.literal('remove_node'), id: z.string() }).strict(),
  z.object({ op: z.literal('update_node'), id: z.string(), data: dataRecordSchema }).strict(),
  z
    .object({
      op: z.literal('connect'),
      from: z.string(),
      to: z.string(),
      role: z.string().optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('disconnect'),
      from: z.string().optional(),
      to: z.string().optional(),
      targetHandle: z.string().optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('rewire'),
      from: z.string(),
      to: z.string(),
      role: z.string().optional(),
    })
    .strict(),
  z.object({ op: z.literal('attach_media'), id: z.string(), media: attachMediaSchema }).strict(),
  z
    .object({
      op: z.literal('attach_library_asset'),
      id: z.string(),
      asset_id: z.string().uuid(),
      version_id: z.string().uuid().optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('attach_unsplash_photo'),
      id: z.string(),
      photo_id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    })
    .strict(),
  z.object({ op: z.literal('detach_media'), id: z.string() }).strict(),
  z.object({ op: z.literal('rename'), id: z.string(), label: z.string() }).strict(),
  z
    .object({
      op: z.literal('set_timeline'),
      id: z.string(),
      items: z.array(timelineItemSpecSchema).max(40),
    })
    .strict(),
  pipelinePortSpecSchema.extend({ op: z.literal('mark_port'), id: z.string() }).strict(),
  z.object({ op: z.literal('unmark_port'), id: z.string(), port_id: z.string() }).strict(),
]);
