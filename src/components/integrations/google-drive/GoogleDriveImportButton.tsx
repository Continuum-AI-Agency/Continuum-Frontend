'use client';

import type { DocumentCategory } from '@continuum/contracts';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { type ComponentProps, type ComponentType, useEffect, useMemo, useState } from 'react';
import type { DocumentView } from '@/components/documents/types';
import { DocumentSourceIcon } from '@/components/onboarding/PlatformIcons';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { DriveImportDialog } from './DriveImportDialog';
import type { DrivePickerLauncherProps } from './DrivePickerLauncher';
import type { DriveQueueItem } from './driveImportQueue';
import { useGoogleDriveImport } from './useGoogleDriveImport';

const DrivePickerLauncher = dynamic(() => import('./DrivePickerLauncher'), { ssr: false });

export type GoogleDriveImportButtonProps = {
  brandId: string;
  category?: DocumentCategory;
  size?: ComponentProps<typeof Button>['size'];
  variant?: ComponentProps<typeof Button>['variant'];
  className?: string;
  onFinished?: (items: readonly DriveQueueItem[]) => void;
  /** True from the click until the picked files are in, also with the dialog closed. */
  onBusyChange?: (busy: boolean) => void;
  /** The brand's documents (useDocuments), so the dialog shows each file's parse progress. */
  documents?: readonly DocumentView[];
  /** Google's Picker by default; the dev-preview harness passes a stand-in. */
  pickerLauncher?: ComponentType<DrivePickerLauncherProps>;
};

/** "Import from Google Drive": consent if needed, Google's Picker, then the import queue. */
export function GoogleDriveImportButton({
  brandId,
  category,
  size = 'sm',
  variant = 'outline',
  className,
  onFinished,
  onBusyChange,
  documents,
  pickerLauncher: Launcher = DrivePickerLauncher,
}: GoogleDriveImportButtonProps) {
  const uiText = useTranslations('common');
  const locale = useLocale();
  const drive = useGoogleDriveImport(brandId, { category, onFinished });
  const documentsById = useMemo(
    () => (documents ? new Map(documents.map((doc) => [doc.id, doc])) : undefined),
    [documents],
  );
  // Closing the dialog mid-queue only hides it; the imports run on.
  const [hidden, setHidden] = useState(false);

  const pending = drive.phase === 'connecting' || drive.phase === 'opening';
  const running = pending || drive.phase === 'picking' || drive.phase === 'importing';
  useEffect(() => {
    onBusyChange?.(running);
    return () => onBusyChange?.(false);
  }, [running, onBusyChange]);
  const dialogOpen =
    !hidden && (drive.phase === 'importing' || drive.phase === 'done' || drive.phase === 'failed');

  const open = () => {
    setHidden(false);
    void drive.open();
  };

  return (
    <>
      <Button
        type="button"
        size={size}
        variant={variant}
        className={className}
        onClick={open}
        disabled={running}
        aria-busy={pending}
        aria-label={uiText('driveImportButtonLabel')}
        title={uiText('driveImportButtonLabel')}
      >
        {pending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <DocumentSourceIcon source="google-drive" size={14} />
        )}
        {drive.phase === 'connecting'
          ? uiText('driveImportConnecting')
          : drive.phase === 'opening'
            ? uiText('driveImportOpening')
            : uiText('driveImportButton')}
      </Button>
      {drive.phase === 'picking' && drive.session ? (
        <Launcher
          session={drive.session}
          locale={locale}
          onPicked={(detail) => void drive.onPicked(detail)}
          onCanceled={drive.onCanceled}
          onError={drive.onPickerError}
        />
      ) : null}
      <DriveImportDialog
        open={dialogOpen}
        phase={drive.phase}
        items={drive.items}
        failure={drive.failure}
        documents={documentsById}
        onRetry={open}
        onClose={() => {
          if (drive.phase === 'importing') setHidden(true);
          else drive.reset();
        }}
      />
    </>
  );
}
