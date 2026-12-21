'use client';

import {
  DOCUMENT_CATEGORY_DEFAULT,
  type DocumentCategory,
  type DrivePickerSessionResponse,
} from '@continuum/contracts';
import { useCallback, useRef, useState } from 'react';
import {
  type DriveFailure,
  driveFailureOf,
  getDrivePickerSession,
  importDriveFile,
  needsDriveConsent,
} from '@/lib/api/googleDrive';
import { startGoogleWorkspaceSync } from '@/lib/api/integrations';
import { openCenteredPopup, waitForOAuthCompletion } from '@/lib/popup';
import {
  type DriveQueueItem,
  pickedFilesFromPicker,
  runDriveImports,
} from './driveImportQueue';

export type DriveImportPhase =
  | 'idle'
  | 'connecting'
  | 'opening'
  | 'picking'
  | 'importing'
  | 'done'
  | 'failed';

const CONSENT_CONTEXT = 'drive-import';
const CONSENT_TIMEOUT_MS = 180_000;

class DriveConsentError extends Error {
  constructor(readonly failure: DriveFailure) {
    super(failure);
    this.name = 'DriveConsentError';
  }
}

/** The Workspace consent popup, asking only for drive.file (plus identity). */
async function connectGoogleDrive(): Promise<void> {
  const callbackUrl = new URL('/integrations/callback', window.location.origin);
  callbackUrl.searchParams.set('provider', 'google_workspace');
  callbackUrl.searchParams.set('context', CONSENT_CONTEXT);
  const sync = await startGoogleWorkspaceSync(callbackUrl.toString(), 'drive_import');
  const popup = openCenteredPopup(sync.url, 'Connect Google Drive', 600, 700);
  if (!popup) throw new DriveConsentError('popup_blocked');
  const abort = new AbortController();
  try {
    await waitForOAuthCompletion({
      popup,
      signal: abort.signal,
      timeoutMs: CONSENT_TIMEOUT_MS,
      predicate: (message) =>
        message.provider === 'google_workspace' &&
        message.context === CONSENT_CONTEXT &&
        message.state === sync.state,
    });
  } catch {
    throw new DriveConsentError('consent_not_given');
  } finally {
    abort.abort();
    try {
      popup.close();
    } catch {
      // Already closed.
    }
  }
}

/**
 * The whole Drive import for one brand: consent when needed, a Picker session, then the picked
 * files imported a few at a time. New documents reach the list through its own realtime feed.
 */
export type UseGoogleDriveImportOptions = {
  /** Upload category chosen in the surrounding list; the default lets the Backend classify. */
  category?: DocumentCategory;
  /** Called once a queue has finished, with every file's outcome. */
  onFinished?: (items: readonly DriveQueueItem[]) => void;
};

export function useGoogleDriveImport(brandId: string, options: UseGoogleDriveImportOptions = {}) {
  const { category, onFinished } = options;
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;
  const [phase, setPhase] = useState<DriveImportPhase>('idle');
  const [session, setSession] = useState<DrivePickerSessionResponse | null>(null);
  const [items, setItems] = useState<DriveQueueItem[]>([]);
  const [failure, setFailure] = useState<DriveFailure | null>(null);
  const busy = useRef(false);

  const loadSession = useCallback(async (): Promise<DrivePickerSessionResponse> => {
    try {
      return await getDrivePickerSession(brandId);
    } catch (error) {
      const first = driveFailureOf(error);
      if (!needsDriveConsent(first)) throw new DriveConsentError(first);
      setPhase('connecting');
      await connectGoogleDrive();
      setPhase('opening');
      try {
        return await getDrivePickerSession(brandId);
      } catch (retryError) {
        throw new DriveConsentError(driveFailureOf(retryError));
      }
    }
  }, [brandId]);

  const open = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setFailure(null);
    setPhase('opening');
    try {
      // A fresh session per open: the token lives about an hour.
      setSession(await loadSession());
      setPhase('picking');
    } catch (error) {
      setFailure(error instanceof DriveConsentError ? error.failure : driveFailureOf(error));
      setPhase('failed');
    } finally {
      busy.current = false;
    }
  }, [loadSession]);

  const onPicked = useCallback(
    async (detail: unknown) => {
      const files = pickedFilesFromPicker(detail);
      setSession(null);
      if (files.length === 0) {
        setPhase('idle');
        return;
      }
      // The local copy is the queue's record; state mirrors it for rendering.
      const queue: DriveQueueItem[] = files.map((file) => ({ file, status: 'queued' }));
      setItems(queue);
      setPhase('importing');
      const chosen = category && category !== DOCUMENT_CATEGORY_DEFAULT ? category : undefined;
      await runDriveImports(
        files,
        (file) =>
          importDriveFile({ brand_id: brandId, file, ...(chosen ? { category: chosen } : {}) }),
        (index, patch) => {
          const current = queue[index];
          if (current) queue[index] = { ...current, ...patch };
          setItems([...queue]);
        },
      );
      setPhase('done');
      onFinishedRef.current?.(queue);
    },
    [brandId, category],
  );

  const onCanceled = useCallback(() => {
    setSession(null);
    setPhase('idle');
  }, []);

  const onPickerError = useCallback(() => {
    setSession(null);
    setFailure('drive_upstream_error');
    setPhase('failed');
  }, []);

  const reset = useCallback(() => {
    setItems([]);
    setFailure(null);
    setSession(null);
    setPhase('idle');
  }, []);

  return { phase, session, items, failure, open, onPicked, onCanceled, onPickerError, reset };
}
