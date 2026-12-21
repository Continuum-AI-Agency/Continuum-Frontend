import {
  BRAND_SCOPE_SIGNATURE_TYPES,
  brandBookPieceKindSchema,
  CANVAS_VISUAL_PIECES,
  expandBrandBookPieces,
  STUDIO_NODE_TYPES,
  type StudioNodeType,
  studioNodeSignatureFields,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../types';

// A canonical signature of a node's generation inputs (own settings + input wiring),
// stored as durable node data (`generationSignature`) when the node has output, so a
// server run can tell a node edited since it generated from one it may reuse. It
// survives save/reload and broadcast sync.
//
// The leading version prefix and the `|`/`(`/`)` delimiters keep the stored value from
// matching the base64 strip in workflowSerialization (isEncodedPayload), so it
// is never dropped on save.

const SIGNATURE_VERSION = 'sig2';

// Generation-relevant own fields per node type, DERIVED from the contracts node
// registry rather than transcribed beside it. A change to any of them means a different
// asset would be produced, so the ORDER and the MEMBERSHIP are load-bearing (the
// signature is a join of `field=value` in list order). `generationSignature.test.ts`
// pins both against the registry's own constants.
const OWN_FIELDS_BY_TYPE: Record<string, readonly string[]> = Object.fromEntries(
  STUDIO_NODE_TYPES.map((type: StudioNodeType) => [type, studioNodeSignatureFields(type)]).filter(
    (entry): entry is [StudioNodeType, readonly string[]] => entry[1] !== undefined,
  ),
);

function serializeValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) {
    // Order-independent for sets like skillIds.
    return [...value].map(serializeValue).sort().join(',');
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

// Identity of the inputs feeding this node. For text sources we fold in the
// source's current `value` so editing an upstream prompt node is detected as a
// change here; for media sources we fold in source id + handle (the source's
// *content* change is handled by the run's downstream cascade, not here).
function referenceSignature(
  node: StudioNode,
  edges: Edge[],
  nodeById: Map<string, StudioNode>,
): string {
  const parts = edges
    .filter((edge) => edge.target === node.id)
    .map((edge) => {
      const handle = `${edge.sourceHandle ?? ''}>${edge.targetHandle ?? ''}`;
      const source = nodeById.get(edge.source);
      if (source && (source.type === 'string' || source.type === 'videoDecode')) {
        const value = (source.data as Record<string, unknown>).value;
        return `${handle}:text=${serializeValue(value)}`;
      }
      const sourceData = source?.data as Record<string, unknown> | undefined;
      const durableIdentity = [
        sourceData?.assetId,
        sourceData?.sourcePath,
        sourceData?.generatedImageStoragePath,
        sourceData?.generatedVideoStoragePath,
      ].find((value): value is string => typeof value === 'string' && value.length > 0);
      return `${handle}:src=${edge.source}:media=${durableIdentity ?? ''}`;
    })
    .sort();
  return parts.join('|');
}

const BRAND_SCOPED_TYPES: ReadonlySet<string> = new Set(BRAND_SCOPE_SIGNATURE_TYPES);
// The scope a server run applies to a node that names none (canvasRun `CANVAS_VISUAL_PIECES`).
const DEFAULT_BRAND_SCOPE = expandBrandBookPieces([...CANVAS_VISUAL_PIECES]).join(',');

// The optional brand-scope segment of a video generator's signature: empty unless the node's
// EFFECTIVE scope differs from the Canvas default, so every unscoped or default-scoped clip
// keeps its exact legacy `sig2` bytes. The scope is read the way the server run reads it
// (canvasRun `nodeGrounding`): a value that is not a list of known pieces is no preference,
// and `full` expands to the concrete pieces, so equivalent selections sign alike.
function brandScopeSegment(type: string, data: Record<string, unknown>): string {
  if (!BRAND_SCOPED_TYPES.has(type)) return '';
  const pieces = brandBookPieceKindSchema.array().safeParse(data.brandBookPieces);
  if (!pieces.success) return '';
  const effective = expandBrandBookPieces(pieces.data).join(',');
  return effective === DEFAULT_BRAND_SCOPE ? '' : `|brand(${effective})`;
}

/** The signature to STAMP on a node that just generated. */
export function computeGenerationSignature(
  node: StudioNode,
  edges: Edge[],
  nodeById: Map<string, StudioNode>,
): string {
  const data = node.data as Record<string, unknown>;
  const fields = OWN_FIELDS_BY_TYPE[node.type ?? ''] ?? [];
  const own = fields
    .map(
      (field) =>
        `${field}=${field === 'turnSpeakers' ? JSON.stringify(data[field] ?? []) : serializeValue(data[field])}`,
    )
    .join('|');
  const refs = referenceSignature(node, edges, nodeById);
  const brand = brandScopeSegment(node.type ?? '', data);
  return `${SIGNATURE_VERSION}:${node.type ?? ''}|${own}|refs(${refs})${brand}`;
}
