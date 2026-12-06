import { z } from 'zod';
import { elementCategorySchema } from '../media/element';
import type { PipelinePortKind } from './pipeline-draft';

// The specs an agent sends to build a graph. A leaf module: workflow-fragment reads these
// and pipeline-draft reads workflow-fragment, so living in workflow-builder (which reads
// pipeline-draft) made an import cycle.

// Repeats pipelinePortKindSchema's values so this module stays a leaf; `satisfies` keeps
// the two in step.
const PORT_KINDS = [
  'text',
  'image',
  'video',
  'audio',
  'element',
  'direction',
] as const satisfies readonly PipelinePortKind[];

export const pipelinePortSpecSchema = z
  .object({
    direction: z.enum(['input', 'output']),
    port_id: z.string().describe('snake_case, e.g. "brief".'),
    label: z.string(),
    kind: z.enum(PORT_KINDS).optional().describe('input only.'),
    handle_id: z.string().optional().describe('input only; omit on a placeholder node.'),
    required: z.boolean().optional(),
    element_categories: z.array(elementCategorySchema).optional().describe('element kind only.'),
  })
  .strict();
export type PipelinePortSpec = z.infer<typeof pipelinePortSpecSchema>;

export interface NodeSpec {
  ref: string;
  type: string;
  data?: Record<string, unknown>;
  /** Pipeline ports marked on this node as it is built — the same check `mark_port` runs. */
  ports?: PipelinePortSpec[];
}

export interface ConnectSpec {
  from_ref: string;
  to_ref: string;
  role?: string;
}

const dataRecordSchema = z.record(z.string(), z.unknown());

export const nodeSpecSchema = z
  .object({
    ref: z.string().min(1).describe('Your name for this node; also becomes its id.'),
    type: z.string().min(1).describe('One of the canvas node types.'),
    data: dataRecordSchema.optional().describe('Config overrides, e.g. { model, positivePrompt }.'),
    ports: z.array(pipelinePortSpecSchema).max(8).optional().describe('As mark_port takes them.'),
  })
  .strict();

export const connectSpecSchema = z
  .object({
    from_ref: z.string().min(1),
    to_ref: z.string().min(1),
    role: z
      .string()
      .optional()
      .describe('What the input is for — "prompt", "negative", "first-frame", "ref-images".'),
  })
  .strict();
