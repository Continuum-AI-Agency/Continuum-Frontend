import { readNoteContent, safeNoteContent } from '@continuum/contracts';

// How a mounted Note keeps its contentEditable in step with `data.content` written elsewhere
// (the Organic agent, another tab) without rewriting what the person is typing.
//
// `shown` is the content the DOM reflects (null before mount). A change that arrives while the
// note is being edited waits in `pending`. If the person typed during this edit their text wins:
// leaving the note writes it back (`reassert`), as the Text Block does. If they only looked,
// leaving shows the waiting change.

export interface NoteSync {
  readonly shown: string | null;
  readonly pending: string | null;
  readonly typed: boolean;
}

export const NOTE_SYNC_START: NoteSync = { shown: null, pending: null, typed: false };

/** Node data arrived. `apply` is the HTML to put in the DOM now, when there is any. */
export function receiveNoteData(
  sync: NoteSync,
  data: Record<string, unknown> | undefined,
  editing: boolean,
): { sync: NoteSync; apply?: string } {
  const incoming = readNoteContent(data);
  if (incoming === sync.shown) return { sync: { ...sync, pending: null } };
  if (editing) return { sync: { ...sync, pending: incoming } };
  return { sync: { ...sync, shown: incoming, pending: null }, apply: incoming };
}

/** The person started editing. */
export const enterNote = (sync: NoteSync): NoteSync => ({ ...sync, typed: false });

/** The person typed. Returns the safe content to store; a waiting change is superseded. */
export function typeNote(sync: NoteSync, html: string): { sync: NoteSync; content: string } {
  const content = safeNoteContent(html);
  return { sync: { ...sync, shown: content, pending: null, typed: true }, content };
}

/** The person left the note: keep their typing over a later change, else show that change. */
export function leaveNote(sync: NoteSync): { sync: NoteSync; apply?: string; reassert?: string } {
  const idle = { ...sync, typed: false, pending: null };
  if (sync.pending === null) return { sync: idle };
  if (sync.typed && sync.shown !== null) return { sync: idle, reassert: sync.shown };
  return { sync: { ...idle, shown: sync.pending }, apply: sync.pending };
}
