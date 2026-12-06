import { z } from 'zod';

/**
 * Direction: the cut as an editable JSON sequence (plan 079).
 *
 * A `direction` node holds `data.sequence`, an ordered list of shots. Each shot either
 * generates (`prompt`) or cuts from a Library clip (`assetId`, optional `inSec`), and carries
 * an exact `durationSec`. Its `shots` output fans the wired generators out once per generated
 * shot; its `direction` output feeds a `sequence` node, which trims each shot's clip to
 * `[inSec, inSec + durationSec]` and splices them in order. Agents and people edit the same JSON.
 *
 * Every issue a schema here raises carries `path: [shotIndex, field]` (the sequence-wide total
 * cap carries `[]`), so an editor and an MCP refusal can name the shot and the field.
 */

/** The cut is frame-exact on this grid. */
export const DIRECTION_OUTPUT_FPS = 30;
export const DIRECTION_MAX_SHOTS = 60;
export const DIRECTION_MAX_TOTAL_SEC = 180;
export const DIRECTION_MIN_SHOT_SEC = 0.25;
export const DIRECTION_MAX_SHOT_SEC = 30;

/** The node's data key that holds the sequence. */
export const DIRECTION_SEQUENCE_KEY = 'sequence' as const;

const shotFieldsSchema = z
  .object({
    /** Stable: the cut and the fan-out key on it. */
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'use 1–40 lowercase letters, digits or -'),
    /** Snapped to the 30 fps grid when cut. */
    durationSec: z.number().min(DIRECTION_MIN_SHOT_SEC).max(DIRECTION_MAX_SHOT_SEC),
    /** Generate this shot (may @tag Elements). */
    prompt: z.string().min(1).max(4000).optional(),
    /** Or cut it from a Library clip. */
    assetId: z.string().uuid().optional(),
    /** Trim start inside that clip (assetId only). */
    inSec: z.number().min(0).optional(),
    label: z.string().max(80).optional(),
  })
  .strict();

export const directionShotSchema = shotFieldsSchema.superRefine((shot, ctx) => {
  const hasPrompt = shot.prompt !== undefined;
  const hasAsset = shot.assetId !== undefined;
  if (hasPrompt && hasAsset) {
    ctx.addIssue({
      code: 'custom',
      path: ['assetId'],
      message: 'a shot either generates (prompt) or cuts a Library clip (assetId), not both',
    });
  }
  if (!hasPrompt && !hasAsset) {
    ctx.addIssue({
      code: 'custom',
      path: ['prompt'],
      message: 'a shot needs a prompt to generate or an assetId to cut from',
    });
  }
  if (shot.inSec !== undefined && !hasAsset) {
    ctx.addIssue({
      code: 'custom',
      path: ['inSec'],
      message: 'inSec trims a Library clip; a generated shot starts at 0',
    });
  }
});
export type DirectionShot = z.infer<typeof directionShotSchema>;

/** Integer frames on the 30 fps grid. */
export const directionFrames = (durationSec: number): number =>
  Math.round(durationSec * DIRECTION_OUTPUT_FPS);

export const directionSequenceSchema = z
  .array(directionShotSchema)
  .min(1)
  .max(DIRECTION_MAX_SHOTS)
  .superRefine((shots, ctx) => {
    const firstIndexById = new Map<string, number>();
    shots.forEach((shot, index) => {
      const first = firstIndexById.get(shot.id);
      if (first === undefined) firstIndexById.set(shot.id, index);
      else
        ctx.addIssue({
          code: 'custom',
          path: [index, 'id'],
          message: `id "${shot.id}" is already shot #${first + 1}; every shot needs its own id`,
        });
    });
    const total = directionTotalSec(shots);
    if (total > DIRECTION_MAX_TOTAL_SEC) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: `the shots add up to ${total.toFixed(2)} s; a direction runs at most ${DIRECTION_MAX_TOTAL_SEC} s`,
      });
    }
  });
export type DirectionSequence = z.infer<typeof directionSequenceSchema>;

/** Σ snapped frames / 30: the length the cut comes out at. */
export const directionTotalSec = (
  sequence: readonly Pick<DirectionShot, 'durationSec'>[],
): number =>
  sequence.reduce((frames, shot) => frames + directionFrames(shot.durationSec), 0) /
  DIRECTION_OUTPUT_FPS;

/** The shots with a prompt, in order — what a generator wired to `shots` fans out over. */
export const generatedShots = (sequence: readonly DirectionShot[]): DirectionShot[] =>
  sequence.filter((shot) => shot.prompt !== undefined);

/** The shots cut from the Library, in order. */
export const libraryShots = (sequence: readonly DirectionShot[]): DirectionShot[] =>
  sequence.filter((shot) => shot.assetId !== undefined);

/**
 * One sentence per issue, naming the shot by id (or `#n` when the id itself is the problem)
 * and the field: `shot "b" · durationSec: Number must be less than or equal to 30`.
 */
export function describeDirectionIssues(sequence: unknown, error: z.ZodError): string[] {
  const shots = Array.isArray(sequence) ? sequence : [];
  return error.issues.map((issue) => {
    const [index, field] = issue.path;
    if (typeof index !== 'number') return `direction: ${issue.message}`;
    const id = (shots[index] as { id?: unknown } | undefined)?.id;
    const shot =
      typeof id === 'string' && id && field !== 'id' ? `shot "${id}"` : `shot #${index + 1}`;
    return `${shot}${field === undefined ? '' : ` · ${String(field)}`}: ${issue.message}`;
  });
}

export type DirectionParse =
  | { ok: true; sequence: DirectionSequence }
  | { ok: false; problems: string[] };

/** The sequence, or every problem named by shot and field. */
export function parseDirectionSequence(value: unknown): DirectionParse {
  const parsed = directionSequenceSchema.safeParse(value);
  return parsed.success
    ? { ok: true, sequence: parsed.data }
    : { ok: false, problems: describeDirectionIssues(value, parsed.error) };
}

/** A new direction node's sequence: one generated shot, so the node is valid from birth. */
export const DEFAULT_DIRECTION_SEQUENCE: DirectionSequence = [
  { id: 'shot-1', durationSec: 4, prompt: 'Describe the first shot' },
];

/**
 * The shortest length in `ladder` that covers a shot, or undefined when the model's longest
 * render is still shorter: a generated shot is rendered at this and trimmed to its duration.
 */
export function directionShotRenderSeconds(
  durationSec: number,
  ladder: readonly number[],
): number | undefined {
  const needed = directionFrames(durationSec) / DIRECTION_OUTPUT_FPS;
  return [...ladder].sort((a, b) => a - b).find((seconds) => seconds >= needed);
}

/**
 * What a run writes onto a `sequence` node beside the standard `generatedVideo*` output keys:
 * each shot's resolved clip, in direction order, and the cut's length. Storage coordinates, not
 * URLs, so the canvas re-signs them like every other filed media.
 */
export const sequenceResolvedShotSchema = z.object({
  shotId: z.string(),
  /** The Library asset the clip came from (a Library shot, or what the generator filed). */
  assetId: z.string().nullable(),
  bucket: z.string(),
  storagePath: z.string(),
  inSec: z.number().min(0),
  /** Snapped to the 30 fps grid: what the cut actually holds. */
  durationSec: z.number().positive(),
});
export type SequenceResolvedShot = z.infer<typeof sequenceResolvedShotSchema>;

export const sequenceRunDataSchema = z.object({
  resolvedShots: z.array(sequenceResolvedShotSchema),
  /** The filed MP4's measured length. */
  sequenceDurationSec: z.number().positive(),
});
export type SequenceRunData = z.infer<typeof sequenceRunDataSchema>;

// Handles. `shots` is a text collection (one item per generated shot, item id = shot id,
// value = prompt); `direction` carries the sequence itself and wires only into a sequence.
export const DIRECTION_SHOTS_OUTPUT_HANDLE = 'shots' as const;
export const DIRECTION_OUTPUT_HANDLE = 'direction' as const;
export const SEQUENCE_DIRECTION_INPUT_HANDLE = 'direction-in' as const;
export const SEQUENCE_CLIPS_INPUT_HANDLE = 'clips-in' as const;
export const SEQUENCE_VIDEO_OUTPUT_HANDLE = 'video' as const;
