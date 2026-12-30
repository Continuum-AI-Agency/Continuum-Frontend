'use client';

import { useCallback, useEffect, useState } from 'react';
import { fetchOnboardingStateAction } from '@/app/[locale]/onboarding/actions';
import { DocumentManager } from '@/components/documents';
import { changedDocuments, type DriveQueueItem } from '@/components/integrations/google-drive';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';

export function DocumentUploader({
  initialFiles,
  onInitialFilesTaken,
  onHoldingFilesChange,
  onWorkBusyChange,
}: {
  initialFiles?: File[];
  onInitialFilesTaken?: () => void;
  onHoldingFilesChange?: (holding: boolean) => void;
  onWorkBusyChange?: (busy: boolean) => void;
}) {
  const { brandId, state, reloadState, adoptDocumentStatuses } = useOnboarding();
  const [working, setWorking] = useState(false);
  const [reloading, setReloading] = useState(0);
  useEffect(() => {
    onWorkBusyChange?.(working || reloading > 0);
    return () => onWorkBusyChange?.(false);
  }, [working, reloading, onWorkBusyChange]);
  // A Drive import writes its documents through the Backend, not an onboarding action, so no
  // state comes back with it; and the live list never adds documents to the wizard's copy.
  // Load the state once instead: the server reconciles it from the document rows, so Continue
  // waits on the imported files exactly as it does on uploads.
  const onDriveImportFinished = useCallback(
    (items: readonly DriveQueueItem[]) => {
      if (!changedDocuments(items)) return;
      setReloading((count) => count + 1);
      fetchOnboardingStateAction(brandId)
        .then(reloadState)
        .catch((error: unknown) =>
          console.warn('[onboarding] reload after Drive import failed', error),
        )
        .finally(() => setReloading((count) => count - 1));
    },
    [brandId, reloadState],
  );
  // Every document action returns the state the server just saved. Adopt it: re-saving it as a
  // patch cost a second full onboarding load per file and raced the next upload's write.
  return (
    <DocumentManager
      brandId={brandId}
      seed={state.documents ?? []}
      density="compact"
      onStateChange={reloadState}
      // Continue waits on these statuses, and only the list hears a document finish.
      onDocumentsChange={adoptDocumentStatuses}
      onDriveImportFinished={onDriveImportFinished}
      initialFiles={initialFiles}
      onInitialFilesTaken={onInitialFilesTaken}
      onHoldingFilesChange={onHoldingFilesChange}
      onWorkBusyChange={setWorking}
    />
  );
}
