import { PhotoProjectError } from '@/lib/api/photoProjects.client';
import type { LayerDoc } from '@/StudioCanvas/utils/layers/layerDocReducer';
import type { PhotoOutput, PhotoProject } from './photoProject';

export type PhotoSaveChange = { document?: LayerDoc; output?: PhotoOutput };

export type PhotoSaveState =
  | { status: 'saved' | 'saving' | 'conflict' | 'failed' }
  | { status: 'missing_source'; layerNames: string[] };

/**
 * One save at a time, always the newest document, each carrying the token the last one returned.
 *
 * Two saves in flight would race each other for the same token and report a conflict with
 * ourselves. A real conflict stops the queue: retrying it would only fail again, and which copy
 * wins is the person's decision (`keepMine`, or reload the page's copy). A failed change is never dropped.
 */
export function createPhotoSaveQueue(input: {
  updatedAt: string;
  save: (change: PhotoSaveChange, expectedUpdatedAt: string) => Promise<PhotoProject>;
  onState: (state: PhotoSaveState) => void;
}) {
  let token = input.updatedAt;
  let pending: PhotoSaveChange | null = null;
  let running: Promise<boolean> | null = null;
  let conflicted = false;

  const drain = async (): Promise<boolean> => {
    while (pending) {
      const sent: PhotoSaveChange = pending;
      pending = null;
      input.onState({ status: 'saving' });
      try {
        token = (await input.save(sent, token)).updatedAt;
      } catch (error) {
        const newer = pending as PhotoSaveChange | null;
        pending = { ...sent, ...newer };
        const code = error instanceof PhotoProjectError ? error.code : 'failed';
        conflicted = code === 'conflict';
        // An edit made meanwhile may be the fix (the unsaveable layer removed): try that one.
        if (newer && !conflicted) continue;
        input.onState(
          error instanceof PhotoProjectError && code === 'missing_source'
            ? { status: code, layerNames: error.layerNames }
            : { status: conflicted ? 'conflict' : 'failed' },
        );
        return false;
      }
    }
    input.onState({ status: 'saved' });
    return true;
  };

  /** Resolves true once everything pushed so far is stored. */
  const flush = (): Promise<boolean> => {
    if (conflicted) return Promise.resolve(false);
    if (!running && !pending) return Promise.resolve(true);
    running ??= drain().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    flush,
    push(change: PhotoSaveChange): Promise<boolean> {
      pending = { ...pending, ...change };
      return flush();
    },
    /** Save this copy over the one that won, starting from that one's token. */
    keepMine(updatedAt: string, document: LayerDoc): Promise<boolean> {
      token = updatedAt;
      conflicted = false;
      pending = { ...pending, document };
      return flush();
    },
    hasUnsaved: (): boolean => pending !== null || running !== null,
  };
}
