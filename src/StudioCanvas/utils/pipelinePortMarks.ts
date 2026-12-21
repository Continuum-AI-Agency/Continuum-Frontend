// A draft pipeline's ports as the canvas holds them: marks on node.data.pipelinePorts
// (contracts pipeline-draft.ts). Every surface that marks, unmarks or relabels — the publish
// panel, the node menu — writes through here, so a mark is saved, undoable and visible to an
// MCP reader exactly like one an agent wrote.

import {
  type CanvasPipelinePort,
  type DeclaredPipelinePorts,
  type ElementCategory,
  getStudioPortMetadata,
  PIPELINE_LIFTED_PLACEHOLDER_TYPES,
  PIPELINE_PORT_MARKS_KEY,
  type PipelinePortKind,
  type PipelinePortMark,
  pipelinePortKindSchema,
  pipelinePortMarksSchema,
  pipelinePlaceholderPortKind,
  readPipelinePortMarks,
  type StudioPortDataType,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';

type Direction = PipelinePortMark['direction'];

const sameMark = (a: PipelinePortMark, b: PipelinePortMark) =>
  a.direction === b.direction &&
  a.id === b.id &&
  (a.direction === 'input' ? a.handleId : undefined) ===
    (b.direction === 'input' ? b.handleId : undefined);

/**
 * Rewrites the marks of every node `update` changes, as one undo step and one save. A result
 * the contract would not read back (bad id, empty label, more than 8) is refused whole: a
 * half-valid array reads as NO marks, which would silently unmark the node.
 */
function rewriteMarks(update: (node: StudioNode, marks: PipelinePortMark[]) => PipelinePortMark[]) {
  const { nodes, takeSnapshot, updateNode, triggerSave } = useStudioStore.getState();
  const changes: Array<[string, PipelinePortMark[]]> = [];
  for (const node of nodes) {
    const marks = readPipelinePortMarks(node.data);
    const next = update(node, marks);
    if (next === marks) continue;
    if (!pipelinePortMarksSchema.safeParse(next).success) {
      console.warn(`[pipelinePortMarks] refused an invalid mark write on node ${node.id}`);
      return;
    }
    changes.push([node.id, next]);
  }
  if (changes.length === 0) return;
  takeSnapshot();
  for (const [id, next] of changes) {
    updateNode(id, (node) => {
      const { [PIPELINE_PORT_MARKS_KEY]: _previous, ...rest } = node.data as Record<
        string,
        unknown
      >;
      return {
        ...node,
        data: (next.length > 0
          ? { ...rest, [PIPELINE_PORT_MARKS_KEY]: next }
          : rest) as StudioNode['data'],
      };
    });
  }
  triggerSave();
}

export function markPipelinePort(nodeId: string, mark: PipelinePortMark) {
  rewriteMarks((node, marks) =>
    node.id === nodeId ? [...marks.filter((entry) => !sameMark(entry, mark)), mark] : marks,
  );
}

/** Unmarks the port everywhere it is marked, or only on `nodeId`. */
export function unmarkPipelinePort(direction: Direction, id: string, nodeId?: string) {
  rewriteMarks((node, marks) => {
    if (nodeId && node.id !== nodeId) return marks;
    const next = marks.filter((entry) => entry.direction !== direction || entry.id !== id);
    return next.length === marks.length ? marks : next;
  });
}

/** One port is one label, on every node that carries it. */
export function relabelPipelinePort(direction: Direction, id: string, label: string) {
  const trimmed = label.trim();
  rewriteMarks((_node, marks) =>
    marks.some(
      (entry) => entry.direction === direction && entry.id === id && entry.label !== trimmed,
    )
      ? marks.map((entry) =>
          entry.direction === direction && entry.id === id ? { ...entry, label: trimmed } : entry,
        )
      : marks,
  );
}

/**
 * An input is an Element (a caller picks one of the brand's Elements, of these categories) or
 * plain media. `null` turns an Element input back into the image its handle takes.
 */
export function setPipelineInputElement(id: string, categories: ElementCategory[] | null) {
  rewriteMarks((_node, marks) =>
    marks.some((entry) => entry.direction === 'input' && entry.id === id)
      ? marks.map((entry): PipelinePortMark => {
          if (entry.direction !== 'input' || entry.id !== id) return entry;
          const { elementCategories: _categories, ...plain } = entry;
          return categories
            ? { ...plain, kind: 'element', elementCategories: categories }
            : { ...plain, kind: entry.kind === 'element' ? 'image' : entry.kind };
        })
      : marks,
  );
}

// ── Building a mark ──────────────────────────────────────────────────────────────────

export type PortOption = {
  handleId?: string;
  dataType?: StudioPortDataType;
  label?: string;
  kind?: PipelinePortKind;
  elementCategories?: ElementCategory[];
};

const kindOf = (dataType?: StudioPortDataType): PipelinePortKind => {
  const parsed = pipelinePortKindSchema.safeParse(dataType);
  if (parsed.success) return parsed.data;
  return dataType === 'media' ? 'image' : 'text';
};

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 56) || 'port';

/** A mark for `option` with an id derived from its label and free among `taken`. */
export function markForPort(
  direction: Direction,
  option: PortOption,
  taken: ReadonlySet<string>,
): PipelinePortMark {
  const label = (option.label ?? option.handleId ?? direction).slice(0, 120);
  const base = slug(label);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}_${n}`;
  if (direction === 'output') return { direction, id, label };
  return {
    direction,
    id,
    label,
    kind: option.kind ?? kindOf(option.dataType),
    ...(option.handleId ? { handleId: option.handleId } : {}),
    ...(option.elementCategories?.length ? { elementCategories: option.elementCategories } : {}),
  };
}

/** What a node can still be marked as: its unmarked input handles (or itself, for a placeholder) and its output. */
export function nodePortOptions(node: StudioNode): { inputs: PortOption[]; output: boolean } {
  const marks = readPipelinePortMarks(node.data);
  const shell = { id: node.id, type: node.type ?? '', data: node.data };
  const [primaryOutput] = getStudioPortMetadata(shell, 'output');
  // A placeholder (contracts PIPELINE_PLACEHOLDER_PORT_KIND) is itself the input, of the kind
  // it carries — which is not always its output's data type (an Element, a Direction).
  const placeholderKind = pipelinePlaceholderPortKind(node.type);
  if (placeholderKind) {
    if (marks.some((mark) => mark.direction === 'input')) return { inputs: [], output: false };
    const category = (node.data as { elementCategory?: unknown }).elementCategory;
    const ownLabel = (node.data as { label?: unknown }).label;
    const dataType = primaryOutput?.dataType ?? 'text';
    return {
      inputs: [
        {
          dataType,
          label:
            typeof ownLabel === 'string' && ownLabel.trim() ? ownLabel.trim() : primaryOutput?.name,
          ...(placeholderKind === kindOf(dataType) ? {} : { kind: placeholderKind }),
          ...(placeholderKind === 'element' && typeof category === 'string'
            ? { elementCategories: [category as ElementCategory] }
            : {}),
        },
      ],
      output: false,
    };
  }
  const markedHandles = new Set(
    marks.flatMap((mark) => (mark.direction === 'input' && mark.handleId ? [mark.handleId] : [])),
  );
  return {
    inputs: getStudioPortMetadata(shell, 'input')
      .filter((port) => !markedHandles.has(port.id))
      .map((port) => ({ handleId: port.id, dataType: port.dataType, label: port.name })),
    output: Boolean(primaryOutput) && !marks.some((mark) => mark.direction === 'output'),
  };
}

// ── From marks to the publication candidate's ports ──────────────────────────────────

export type DraftedPorts = {
  inputPorts: CanvasPipelinePort[];
  outputPorts: CanvasPipelinePort[];
  /** Placeholder nodes the inputs replace: left out of what publishes. */
  lifted: Set<string>;
  problems: string[];
};

const isLiftedPlaceholder = (type: string | undefined): boolean =>
  (PIPELINE_LIFTED_PLACEHOLDER_TYPES as ReadonlySet<string>).has(type ?? '');

const named = (port: { id: string; label: string }) => `"${port.label}" (${port.id})`;

/**
 * The candidate's ports for the marks on this graph, with the same placeholder lift the
 * Backend's draftPipelineCandidate applies: an input marked on a placeholder with no handle
 * lands on every handle that placeholder feeds, and the placeholder leaves the pipeline.
 */
export function draftPipelinePorts(
  declared: DeclaredPipelinePorts,
  nodes: readonly StudioNode[],
  edges: readonly Edge[],
): DraftedPorts {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const lifted = new Set<string>();
  const problems: string[] = [];

  const inputPorts = declared.inputs.flatMap((input): CanvasPipelinePort[] => {
    let consumers = [
      { nodeRef: input.nodeRef, handleId: input.handleId },
      ...(input.alsoFeeds ?? []),
    ];
    if (!input.handleId) {
      const placeholderType = byId.get(input.nodeRef)?.type;
      if (!pipelinePlaceholderPortKind(placeholderType)) {
        problems.push(
          `Input ${named(input)} on "${input.nodeRef}" names no handle. Mark it on the handle it fills.`,
        );
        return [];
      }
      // Lifted placeholders hand their value to what they feed and leave the pipeline; a
      // Direction stays, and the run's value replaces its sequence.
      if (isLiftedPlaceholder(placeholderType)) {
        const fed = edges.filter((edge) => edge.source === input.nodeRef && edge.targetHandle);
        if (fed.length === 0) {
          problems.push(
            `Input ${named(input)} sits on placeholder "${input.nodeRef}", which feeds nothing. Wire it into the node it stands in for, or mark the port on that node's handle.`,
          );
          return [];
        }
        lifted.add(input.nodeRef);
        consumers = [
          ...fed.map((edge) => ({ nodeRef: edge.target, handleId: edge.targetHandle ?? undefined })),
          ...(input.alsoFeeds ?? []),
        ];
      }
    }
    const [primary, ...rest] = consumers;
    return [
      {
        id: input.id,
        label: input.label,
        nodeRef: primary.nodeRef,
        ...(primary.handleId ? { handleId: primary.handleId } : {}),
        // An Element arrives as its reference image; the binding is what makes it an Element.
        dataType: input.kind === 'element' ? 'image' : input.kind,
        origin: 'open',
        ...(rest.length > 0
          ? {
              alsoFeeds: rest.map((consumer) => ({
                nodeRef: consumer.nodeRef,
                ...(consumer.handleId ? { handleId: consumer.handleId } : {}),
              })),
            }
          : {}),
        ...(input.kind === 'element' && input.elementCategories?.length
          ? { pipelineBinding: { kind: 'element', allowedCategories: input.elementCategories } }
          : {}),
      },
    ];
  });

  const outputPorts = declared.outputs.map((output): CanvasPipelinePort => {
    const node = byId.get(output.nodeRef);
    const [primary] = node
      ? getStudioPortMetadata({ id: node.id, type: node.type ?? '', data: node.data }, 'output')
      : [];
    return {
      id: output.id,
      label: output.label,
      nodeRef: output.nodeRef,
      origin: 'terminal',
      ...(primary ? { handleId: primary.id, dataType: primary.dataType } : {}),
    };
  });

  return { inputPorts, outputPorts, lifted, problems };
}
