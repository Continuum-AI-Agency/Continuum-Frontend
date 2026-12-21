// The Direction node's JSON editor, as data: text in, a sequence or every problem named by
// shot and field out. Validation is the contracts schema (parseDirectionSequence), the same
// one the MCP write path and pipeline_check refuse with, so the editor cannot accept a cut the
// server would not.

import {
  DIRECTION_OUTPUT_FPS,
  type DirectionParse,
  type DirectionShot,
  directionFrames,
  parseDirectionSequence,
} from '@continuum/contracts';

export const formatDirection = (sequence: unknown): string =>
  JSON.stringify(sequence ?? [], null, 2);

export function readDirectionDraft(text: string): DirectionParse {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      problems: [`Not valid JSON: ${error instanceof Error ? error.message : String(error)}`],
    };
  }
  return parseDirectionSequence(value);
}

/** What the cut holds for this shot, on the 30 fps grid: `1.5s`, `0.77s`. */
export const shotSeconds = (durationSec: number): string =>
  `${Number((directionFrames(durationSec) / DIRECTION_OUTPUT_FPS).toFixed(2))}s`;

/** The label, else the prompt; null for an unlabelled Library clip (the caller names it). */
export const shotTitle = (shot: DirectionShot): string | null =>
  shot.label?.trim() || shot.prompt?.trim() || null;
