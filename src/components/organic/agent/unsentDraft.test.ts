import { afterEach, describe, expect, it } from 'bun:test';
import type { Attachment } from '@/components/chat/attachments';
import { PASTED_TEXT_ONLY_PROMPT } from '@/components/chat/prompt-input';
import { AGENT_NOTICE_TEXT } from './agentNotices';
import {
  dropUnsentDraft,
  keepUnsentDraft,
  refusedSignedOut,
  restoredCopyLeft,
  takeUnsentDraft,
  unsentDraftOf,
} from './unsentDraft';

const pasted = (id: string, text: string, status: Attachment['status'] = 'ready'): Attachment =>
  ({
    id,
    kind: 'inline-text',
    name: 'pasted-text.txt',
    type: 'text/plain',
    size: '1 KB',
    status,
    text,
  }) as Attachment;
const image = (id: string): Attachment =>
  ({
    id,
    kind: 'media',
    name: 'photo.png',
    type: 'image/png',
    size: '1 KB',
    status: 'ready',
  }) as Attachment;

afterEach(() => window.sessionStorage.clear());

describe('a question refused for an expired session', () => {
  it('is the signed-out refusal only', () => {
    expect(refusedSignedOut({ error: AGENT_NOTICE_TEXT.turn_signed_out })).toBe(true);
    expect(refusedSignedOut({ error: AGENT_NOTICE_TEXT.turn_busy })).toBe(false);
    expect(refusedSignedOut({})).toBe(false);
    expect(refusedSignedOut(undefined)).toBe(false);
  });

  it('waits for its own conversation in this tab, and comes back once', () => {
    keepUnsentDraft('brand-1', 'thread-1', { text: '¿Qué publico mañana?', pasted: [] });
    expect(takeUnsentDraft('brand-1', 'thread-2')).toBeNull();
    expect(takeUnsentDraft('brand-2', 'thread-1')).toBeNull();
    expect(takeUnsentDraft('brand-1', 'thread-1')).toEqual({
      text: '¿Qué publico mañana?',
      pasted: [],
    });
    expect(takeUnsentDraft('brand-1', 'thread-1')).toBeNull();
  });

  it('is forgotten once the conversation sends again', () => {
    keepUnsentDraft('brand-1', 'thread-1', { text: 'texto', pasted: [] });
    dropUnsentDraft('brand-1', 'thread-1');
    expect(takeUnsentDraft('brand-1', 'thread-1')).toBeNull();
  });

  it('keeps the pasted text with the typed words, and reads a copy kept before it did', () => {
    keepUnsentDraft('brand-1', 'thread-1', { text: 'Resume esto', pasted: ['Línea 1\nLínea 2'] });
    expect(takeUnsentDraft('brand-1', 'thread-1')).toEqual({
      text: 'Resume esto',
      pasted: ['Línea 1\nLínea 2'],
    });
    // A copy this tab kept before pasted text came back is the bare typed text.
    window.sessionStorage.setItem('organic.unsent:brand-1:thread-1', 'Texto de antes');
    expect(takeUnsentDraft('brand-1', 'thread-1')).toEqual({ text: 'Texto de antes', pasted: [] });
  });

  it('never throws when the tab has no storage', () => {
    const storage = window.sessionStorage;
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: broken });
    try {
      expect(() => keepUnsentDraft('b', 't', { text: 'x', pasted: [] })).not.toThrow();
      expect(takeUnsentDraft('b', 't')).toBeNull();
      expect(() => dropUnsentDraft('b', 't')).not.toThrow();
    } finally {
      Object.defineProperty(window, 'sessionStorage', { configurable: true, value: storage });
    }
  });
});

describe('what a refused question puts back', () => {
  it('is the typed words and every pasted text block, not the images', () => {
    expect(
      unsentDraftOf('Resume esto', [
        pasted('p1', 'Bloque A'),
        image('i1'),
        pasted('p2', 'Bloque B'),
      ]),
    ).toEqual({ text: 'Resume esto', pasted: ['Bloque A', 'Bloque B'] });
  });

  it('leaves out the sentence the composer sends for a paste with nothing typed', () => {
    expect(unsentDraftOf(PASTED_TEXT_ONLY_PROMPT, [pasted('p1', 'Bloque A')])).toEqual({
      text: '',
      pasted: ['Bloque A'],
    });
    // Typed by the person, with no paste, it is their words.
    expect(unsentDraftOf(PASTED_TEXT_ONLY_PROMPT, [])).toEqual({
      text: PASTED_TEXT_ONLY_PROMPT,
      pasted: [],
    });
  });

  it('skips a pasted block that is not ready', () => {
    expect(unsentDraftOf('Hola', [pasted('p1', 'A medias', 'uploading')])).toEqual({
      text: 'Hola',
      pasted: [],
    });
  });
});

describe('the copy put back, once «Reintentar» sends the question', () => {
  const restored = { text: 'Resume esto', pasted: ['Bloque A'] };

  it('goes away while the box still holds it as it came back', () => {
    expect(restoredCopyLeft(restored, [pasted('p9', 'Bloque A'), image('i1')])).toEqual({
      text: 'Resume esto',
      attachmentIds: ['p9'],
    });
  });

  it('takes each pasted block once, and leaves text pasted since', () => {
    const files = [pasted('p1', 'Bloque A'), pasted('p2', 'Bloque A'), pasted('p3', 'Otro')];
    expect(restoredCopyLeft(restored, files).attachmentIds).toEqual(['p1']);
  });

  it('has nothing to take when nothing was put back', () => {
    expect(restoredCopyLeft({ text: '', pasted: [] }, [pasted('p1', 'Bloque A')])).toEqual({
      text: null,
      attachmentIds: [],
    });
  });
});
