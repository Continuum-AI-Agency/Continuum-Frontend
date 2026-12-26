import { describe, expect, it } from 'bun:test';
import { enterNote, leaveNote, NOTE_SYNC_START, receiveNoteData, typeNote } from './noteContent';

const mountedWith = (content: string) =>
  enterNote(receiveNoteData(NOTE_SYNC_START, { content }, false).sync);

describe('note content sync', () => {
  it('shows canonical content on mount and a legacy plain text note escaped', () => {
    expect(receiveNoteData(NOTE_SYNC_START, { content: '<b>Hook</b>' }, false).apply).toBe(
      '<b>Hook</b>',
    );
    expect(receiveNoteData(NOTE_SYNC_START, { text: 'a <b> & c' }, false).apply).toBe(
      'a &lt;b&gt; &amp; c',
    );
    expect(receiveNoteData(NOTE_SYNC_START, { content: '' }, false).apply).toBe('');
    expect(receiveNoteData(NOTE_SYNC_START, undefined, false).apply).toBe('');
  });

  it('never puts executable HTML in the DOM, whoever wrote the content', () => {
    const shown = receiveNoteData(
      NOTE_SYNC_START,
      { content: '<img src=x onerror=alert(1)><b onclick="x()">ok</b><script>bad()</script>' },
      false,
    ).apply;
    expect(shown).toBe('<b>ok</b>bad()');
    expect(
      typeNote(NOTE_SYNC_START, '<span style="color:red" onmouseover="x()">hi</span>').content,
    ).toBe('hi');
  });

  it('applies an outside change to a note nobody is editing', () => {
    const mounted = receiveNoteData(NOTE_SYNC_START, { content: 'old' }, false).sync;
    const next = receiveNoteData(mounted, { content: 'agent revision' }, false);
    expect(next.apply).toBe('agent revision');
    expect(next.sync).toMatchObject({ shown: 'agent revision', pending: null });
  });

  it('does not rewrite the DOM for its own echo', () => {
    const typed = typeNote(mountedWith(''), 'draft <b>one</b>');
    expect(receiveNoteData(typed.sync, { content: typed.content }, true).apply).toBeUndefined();
    expect(receiveNoteData(typed.sync, { content: typed.content }, false).apply).toBeUndefined();
  });

  it('a keystroke after an outside change keeps the person text', () => {
    const held = receiveNoteData(mountedWith('old'), { content: 'agent revision' }, true);
    expect(held.apply).toBeUndefined();
    expect(held.sync.pending).toBe('agent revision');
    const typed = typeNote(held.sync, 'old, edited by hand');
    expect(typed.content).toBe('old, edited by hand');
    expect(leaveNote(typed.sync)).toEqual({
      sync: { shown: 'old, edited by hand', pending: null, typed: false },
    });
  });

  it('an outside change during typing is not applied; leaving writes the typing back', () => {
    const typed = typeNote(mountedWith('old'), 'old, edited by hand').sync;
    const held = receiveNoteData(typed, { content: 'agent revision' }, true).sync;
    const left = leaveNote(held);
    expect(left.apply).toBeUndefined();
    expect(left.reassert).toBe('old, edited by hand');
  });

  it('shows the held change when the person leaves without typing', () => {
    const held = receiveNoteData(mountedWith('old'), { content: 'agent revision' }, true).sync;
    expect(leaveNote(held)).toEqual({
      sync: { shown: 'agent revision', pending: null, typed: false },
      apply: 'agent revision',
    });
    expect(leaveNote(mountedWith('old')).apply).toBeUndefined();
  });
});
