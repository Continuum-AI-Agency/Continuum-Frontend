'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DesignSystemCard } from '@/components/design-system/DesignSystemCard';
import { DocumentUploader } from '@/components/onboarding/shared/DocumentUploader';
import { useHoldingFiles } from '../drafts';

type DocumentsScreenProps = {
  brandId?: string | null;
  /**
   * Raised while a design system is being read.
   *
   * The parent holds the way into the product for the duration. A design system is the single
   * highest-signal input we ever receive about a brand, and everything downstream —
   * the Brand DNA reveal, the creative prewarm, the first generations — is derived
   * from what we know at the moment it runs. Letting the customer in mid-parse
   * would produce a brand built from the website guess and then quietly contradicted
   * a few seconds later.
   */
  onDesignSystemBusyChange?: (busy: boolean) => void;
  onWorkBusyChange?: (busy: boolean) => void;
  /** Brand files given with the first answer, uploaded as soon as this mounts. */
  initialFiles?: File[];
  onInitialFilesTaken?: () => void;
};

export function DocumentsScreen({
  brandId,
  onDesignSystemBusyChange,
  onWorkBusyChange,
  initialFiles,
  onInitialFilesTaken,
}: DocumentsScreenProps) {
  const tUi = useTranslations('onboarding');
  const [holdingFiles, setHoldingFiles] = useState(false);
  useHoldingFiles('documents', holdingFiles);
  return (
    <div className="space-y-3">
      <DocumentUploader
        initialFiles={initialFiles}
        onInitialFilesTaken={onInitialFilesTaken}
        onHoldingFilesChange={setHoldingFiles}
        onWorkBusyChange={onWorkBusyChange}
      />
      {brandId && (
        <details className="text-sm">
          <summary className="cursor-pointer py-2 text-muted-foreground hover:text-foreground">
            {tUi('xpGuidelines')}
          </summary>
          <DesignSystemCard
            brandId={brandId}
            variant="onboarding"
            onBusyChange={onDesignSystemBusyChange}
          />
        </details>
      )}
    </div>
  );
}
