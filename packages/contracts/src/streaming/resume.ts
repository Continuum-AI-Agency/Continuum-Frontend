// Resuming one agent turn after its connection dropped.
//
// Every frame of a turn carries the shared envelope `{ eventId, seq, ts }` (envelope.ts). The live
// stream tells the client how far it got with a transient CURSOR notice after each frame; the
// client hands that cursor back on reconnect as `Last-Event-ID: <runId>:<seq>` (the SSE header a
// browser would send itself), and the server answers with the frames after it, never the ones
// before. The run id rides in the cursor because a session can hold several turns: a cursor that
// named only a seq could resume the wrong one.

import { z } from 'zod';

/** The request header that carries the cursor, as SSE names it. */
export const STREAM_RESUME_HEADER = 'Last-Event-ID';

/** The `type` of the transient notice the stream sends after each frame. */
export const STREAM_CURSOR_NOTICE = 'stream.cursor';

export const streamResumeCursorSchema = z.object({
  runId: z.string().min(1),
  seq: z.number().int().nonnegative(),
});

export type StreamResumeCursor = z.infer<typeof streamResumeCursorSchema>;

export const streamCursorNoticeSchema = z.object({
  type: z.literal(STREAM_CURSOR_NOTICE),
  run_id: z.string().min(1),
  seq: z.number().int().nonnegative(),
  /** True on the frame that ended the turn: nothing after it is worth resuming. */
  terminal: z.boolean(),
});

export type StreamCursorNotice = z.infer<typeof streamCursorNoticeSchema>;

export const formatResumeCursor = (cursor: StreamResumeCursor): string =>
  `${cursor.runId}:${cursor.seq}`;

/** The cursor in a `Last-Event-ID` value, or null when it is absent or not one of ours. */
export const parseResumeCursor = (value: string | null | undefined): StreamResumeCursor | null => {
  if (typeof value !== 'string') return null;
  const at = value.lastIndexOf(':');
  if (at <= 0) return null;
  const seqText = value.slice(at + 1);
  if (!/^\d+$/.test(seqText)) return null;
  const parsed = streamResumeCursorSchema.safeParse({
    runId: value.slice(0, at).trim(),
    seq: Number(seqText),
  });
  return parsed.success ? parsed.data : null;
};
