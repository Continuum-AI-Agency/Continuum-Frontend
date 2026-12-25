import { afterEach, beforeEach, expect, it, jest } from 'bun:test';
import type { OrganicAssignment } from '@continuum/contracts';
import { type KnownAssignments, watchAssignments } from './assignmentEvents';

const job = (revision: number, phase: OrganicAssignment['phase'] = 'running') =>
  ({ id: 'job', revision, phase }) as OrganicAssignment;
type Options = Partial<Parameters<typeof watchAssignments>[0]>;
let caller: AbortController;
beforeEach(() => {
  jest.useFakeTimers();
  caller = new AbortController();
});
afterEach(() => {
  caller.abort();
  jest.useRealTimers();
});
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const advance = async (ms: number) => {
  jest.advanceTimersByTime(ms);
  await flush();
};
function follow(options: Options = {}) {
  const sent: KnownAssignments[] = [];
  const replies: { resolve: (jobs: OrganicAssignment[]) => void; reject: (e: Error) => void }[] =
    [];
  const done = watchAssignments({
    signal: caller.signal,
    chatBusy: false,
    read: (known) => {
      sent.push(known);
      return new Promise((resolve, reject) => replies.push({ resolve, reject }));
    },
    ...options,
  });
  return { sent, replies, done };
}

it('waits with the shown revisions while work is active, then settles to a minute', async () => {
  const { sent, replies } = follow();
  await flush();
  expect(sent).toEqual([undefined]);
  replies[0]?.resolve([job(1)]);
  await flush();
  expect(sent[1]).toEqual([{ id: 'job', revision: 1 }]);
  await advance(20_000);
  expect(sent).toHaveLength(2);
  replies[1]?.resolve([job(2, 'complete')]);
  await flush();
  await advance(59_000);
  expect(sent).toHaveLength(2);
  await advance(1_000);
  expect(sent[2]).toBeUndefined();
  expect(sent).toHaveLength(3);
});

it('waits for a first task while chat is busy, without spinning when it is not held', async () => {
  const { sent, replies } = follow({ chatBusy: true });
  await flush();
  replies[0]?.resolve([]);
  await flush();
  expect(sent[1]).toEqual([]);
  replies[1]?.resolve([]);
  await flush();
  expect(sent).toHaveLength(2);
  await advance(4_500);
  expect(sent).toHaveLength(3);
});

it('backs off after errors and recovers with a plain read', async () => {
  const { sent, replies } = follow({ after: [job(4)] });
  await flush();
  expect(sent[0]).toEqual([{ id: 'job', revision: 4 }]);
  for (const ms of [2_000, 4_000, 8_000]) {
    const count = sent.length;
    replies.at(-1)?.reject(new Error('offline'));
    await flush();
    await advance(ms - 1);
    expect(sent).toHaveLength(count);
    await advance(1);
    expect(sent).toHaveLength(count + 1);
    expect(sent.at(-1)).toBeUndefined();
  }
});

it('keeps a failed write visible before reading again', async () => {
  const { sent } = follow({ after: null });
  await flush();
  expect(sent).toHaveLength(0);
  await advance(2_000);
  expect(sent).toHaveLength(1);
});

it('stops during a read or a pause when aborted', async () => {
  const { sent, replies, done } = follow();
  await flush();
  replies[0]?.resolve([job(1, 'complete')]);
  await flush();
  caller.abort();
  await done;
  await advance(120_000);
  expect(sent).toHaveLength(1);
});
