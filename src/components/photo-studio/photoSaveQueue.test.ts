import { describe, expect, it } from 'bun:test';
import { PhotoProjectError } from '@/lib/api/photoProjects.client';
import type { PhotoProject } from './photoProject';
import { createPhotoSaveQueue, type PhotoSaveChange, type PhotoSaveState } from './photoSaveQueue';
import { photoProject } from './photoTestSupport.testing';

function setup() {
  const calls: {
    change: PhotoSaveChange;
    token: string;
    settle: (outcome: string | Error) => void;
  }[] = [];
  const states: PhotoSaveState[] = [];
  const queue = createPhotoSaveQueue({
    updatedAt: 't0',
    onState: (state) => states.push(state),
    save: (change, token) =>
      new Promise<PhotoProject>((resolve, reject) => {
        calls.push({
          change,
          token,
          settle: (outcome) =>
            typeof outcome === 'string'
              ? resolve({ ...photoProject(), updatedAt: outcome })
              : reject(outcome),
        });
      }),
  });
  return { calls, states, queue };
}

const doc = (background: string) => ({ ...photoProject().document, background });

describe('createPhotoSaveQueue', () => {
  it('sends one save at a time and only the newest edit after it', async () => {
    const { calls, queue } = setup();
    void queue.push({ document: doc('#000001') });
    void queue.push({ document: doc('#000002') });
    const done = queue.push({ document: doc('#000003') });
    expect(calls).toHaveLength(1);
    calls[0].settle('t1');
    await Bun.sleep(0);
    expect(calls).toHaveLength(2);
    expect(calls[1].token).toBe('t1');
    expect(calls[1].change.document?.background).toBe('#000003');
    calls[1].settle('t2');
    expect(await done).toBe(true);
    expect(queue.hasUnsaved()).toBe(false);
  });

  it('keeps a failed change and sends it again on retry', async () => {
    const { calls, states, queue } = setup();
    const failed = queue.push({ document: doc('#000001') });
    calls[0].settle(new Error('offline'));
    expect(await failed).toBe(false);
    expect(states.at(-1)).toEqual({ status: 'failed' });
    expect(queue.hasUnsaved()).toBe(true);
    const retried = queue.flush();
    expect(calls[1]).toMatchObject({
      token: 't0',
      change: { document: { background: '#000001' } },
    });
    calls[1].settle('t1');
    expect(await retried).toBe(true);
  });

  it('tries the edit that arrived while an unsaveable one was refused', async () => {
    const { calls, queue } = setup();
    void queue.push({ document: doc('#000001') });
    const fixed = queue.push({ document: doc('#000002') });
    calls[0].settle(new PhotoProjectError('missing_source', ['Logo']));
    await Bun.sleep(0);
    expect(calls[1].change.document?.background).toBe('#000002');
    calls[1].settle('t1');
    expect(await fixed).toBe(true);
  });

  it('stops on a conflict until the person keeps their copy', async () => {
    const { calls, states, queue } = setup();
    const refused = queue.push({ document: doc('#000001') });
    calls[0].settle(new PhotoProjectError('conflict'));
    expect(await refused).toBe(false);
    expect(states.at(-1)).toEqual({ status: 'conflict' });
    expect(await queue.push({ document: doc('#000002') })).toBe(false);
    expect(calls).toHaveLength(1);
    const kept = queue.keepMine('t9', doc('#000002'));
    expect(calls[1]).toMatchObject({
      token: 't9',
      change: { document: { background: '#000002' } },
    });
    calls[1].settle('t10');
    expect(await kept).toBe(true);
  });
});
