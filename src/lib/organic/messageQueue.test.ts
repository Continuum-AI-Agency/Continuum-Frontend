import { beforeEach, describe, expect, it } from 'bun:test';
import { selectQueued, useMessageQueue } from './messageQueue';

const message = (text: string) => ({ text, attachments: [], references: [] });
const queued = (sessionId: string | null) => selectQueued(sessionId)(useMessageQueue.getState());

beforeEach(() => useMessageQueue.setState({ bySession: {} }));

describe('useMessageQueue', () => {
  it('keeps each conversation its own messages, in the order they were sent', () => {
    const { add } = useMessageQueue.getState();
    add('a', message('one'));
    add('b', message('other'));
    add('a', message('two'));
    expect(queued('a').map(({ text }) => text)).toEqual(['one', 'two']);
    expect(queued('b').map(({ text }) => text)).toEqual(['other']);
  });

  it('gives a message to one taker only', () => {
    const { add, take } = useMessageQueue.getState();
    add('a', message('one'));
    const [{ id }] = queued('a') as [{ id: string }];
    expect(take('a', id)?.text).toBe('one');
    expect(take('a', id)).toBeUndefined();
    expect(queued('a')).toEqual([]);
  });

  it('answers the same empty list every time, so nothing re-renders over it', () => {
    expect(queued(null)).toBe(queued('nobody'));
  });
});

describe('a queued message that could not be sent', () => {
  it('goes back first, whole, and waits until it is asked for again', () => {
    const { add, take, hold, release } = useMessageQueue.getState();
    const file = { id: 'f1' } as never;
    add('a', { ...message('one'), attachments: [file] });
    add('a', message('two'));
    const one = take('a', queued('a')[0]!.id)!;
    hold('a', one);
    expect(queued('a').map(({ text, held }) => [text, held])).toEqual([
      ['one', true],
      ['two', undefined],
    ]);
    expect(queued('a')[0]?.attachments).toEqual([file]);
    release('a', one.id);
    expect(queued('a')[0]?.held).toBe(false);
  });
});
