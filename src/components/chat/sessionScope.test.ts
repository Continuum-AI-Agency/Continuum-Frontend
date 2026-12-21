import { describe, expect, it, mock } from 'bun:test';
import {
  chatScopeKey,
  claimDispatchError,
  isSameChatScope,
  type PendingDispatch,
} from './sessionScope';

describe('chat scope', () => {
  it('is the same only when brand, account and session all match', () => {
    const here = { brandId: 'b1', accountId: 'act_1', sessionId: 's1' };
    expect(isSameChatScope(here, { ...here })).toBe(true);
    expect(isSameChatScope(here, { ...here, sessionId: 's2' })).toBe(false);
    expect(isSameChatScope(here, { ...here, brandId: 'b2' })).toBe(false);
    expect(isSameChatScope(here, { ...here, accountId: null })).toBe(false);
  });

  it('treats a missing account as no account, so surfaces without one still compare', () => {
    expect(chatScopeKey({ brandId: 'b1', sessionId: 's1' })).toBe(
      chatScopeKey({ brandId: 'b1', accountId: null, sessionId: 's1' }),
    );
  });
});

describe('claimDispatchError', () => {
  it("hands the conversation on screen its own turn's failure, once", () => {
    const notify = mock((_message: string) => undefined);
    const ref: { current: PendingDispatch | null } = {
      current: { sessionId: 's1', notify },
    };

    const claim = claimDispatchError(ref, 's1');

    expect(claim).toEqual({ owner: 'mine', notify });
    expect(ref.current).toBeNull();
    expect(claimDispatchError(ref, 's1')).toEqual({ owner: 'mine', notify: undefined });
  });

  it('drops a failure of a turn sent in a conversation the reader has left', () => {
    const notify = mock((_message: string) => undefined);
    const ref: { current: PendingDispatch | null } = {
      current: { sessionId: 's1', notify },
    };

    expect(claimDispatchError(ref, 's2')).toEqual({ owner: 'elsewhere' });
    expect(ref.current).toBeNull();
    expect(notify).not.toHaveBeenCalled();
  });

  it('still owns an error with no turn in flight (a refused resume), so a 402 is said', () => {
    expect(claimDispatchError({ current: null }, 's1')).toEqual({
      owner: 'mine',
      notify: undefined,
    });
  });
});
