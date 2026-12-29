import { afterEach, describe, expect, it } from 'bun:test';
import { AGENT_NOTICE_TEXT } from './agentNotices';
import { dropUnsentDraft, keepUnsentDraft, refusedSignedOut, takeUnsentDraft } from './unsentDraft';

afterEach(() => window.sessionStorage.clear());

describe('a question refused for an expired session', () => {
  it('is the signed-out refusal only', () => {
    expect(refusedSignedOut({ error: AGENT_NOTICE_TEXT.turn_signed_out })).toBe(true);
    expect(refusedSignedOut({ error: AGENT_NOTICE_TEXT.turn_busy })).toBe(false);
    expect(refusedSignedOut({})).toBe(false);
    expect(refusedSignedOut(undefined)).toBe(false);
  });

  it('waits for its own conversation in this tab, and comes back once', () => {
    keepUnsentDraft('brand-1', 'thread-1', '¿Qué publico mañana?');
    expect(takeUnsentDraft('brand-1', 'thread-2')).toBeNull();
    expect(takeUnsentDraft('brand-2', 'thread-1')).toBeNull();
    expect(takeUnsentDraft('brand-1', 'thread-1')).toBe('¿Qué publico mañana?');
    expect(takeUnsentDraft('brand-1', 'thread-1')).toBeNull();
  });

  it('is forgotten once the conversation sends again', () => {
    keepUnsentDraft('brand-1', 'thread-1', 'texto');
    dropUnsentDraft('brand-1', 'thread-1');
    expect(takeUnsentDraft('brand-1', 'thread-1')).toBeNull();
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
      expect(() => keepUnsentDraft('b', 't', 'x')).not.toThrow();
      expect(takeUnsentDraft('b', 't')).toBeNull();
      expect(() => dropUnsentDraft('b', 't')).not.toThrow();
    } finally {
      Object.defineProperty(window, 'sessionStorage', { configurable: true, value: storage });
    }
  });
});
