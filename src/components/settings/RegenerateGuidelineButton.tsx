'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { regenerateBrandGuidelineAction } from '@/app/[locale]/(post-auth)/settings/actions';
import { RefreshCw, RotateCcwClock, Spinner } from '@/components/icons';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { trackSettingsChange } from '@/lib/settings/telemetry';

type RegenerateGuidelineButtonProps = {
  brandId: string;
  disabled?: boolean;
  blockReason?: string | null;
};

export function RegenerateGuidelineButton({
  brandId,
  disabled,
  blockReason,
}: RegenerateGuidelineButtonProps) {
  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('settings');

  const [pending, startTransition] = useTransition();
  const [, setLastError] = useState<string | null>(null);
  const { show } = useToast();

  const handleClick = () => {
    startTransition(async () => {
      try {
        const result = await regenerateBrandGuidelineAction(brandId);
        trackSettingsChange('guideline_regenerated', { skipped: Boolean(result.skipped) });
        if (result.skipped) {
          show({
            title: tUi('m_832c03df3e'),
            description: tUi('m_1f88c1b3aa'),
            variant: 'success',
          });
        } else {
          show({
            title: tUi('m_f09643aa08'),
            description: result.version
              ? tUi('m_8d1392ca2b', { v0: String(result.version) })
              : tUi('m_e2bcda84fa'),
            variant: 'success',
          });
        }
      } catch (err) {
        const message = err instanceof Error ? uiErrorMessage(err) : tUi('m_46c644c7b9');
        setLastError(message);
        show({ title: tUi('m_5818a33758'), description: message, variant: 'error' });
      }
    });
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || pending}
      onClick={handleClick}
      title={blockReason ?? tUi('m_68fe20d9d8')}
    >
      {pending ? (
        <Spinner className="mr-1.5 h-3.5 w-3.5 animate-spin" />
      ) : (
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
      )}
      {tUi('m_b04c991e58')}
    </Button>
  );
}

type RestoreGuidelineVersionButtonProps = {
  brandId: string;
  guidelineId: string;
  version: number;
  currentVersion: number;
  restoreAction: (
    brandId: string,
    guidelineId: string,
  ) => Promise<{ guidelineId?: string; version?: number }>;
};

/**
 * Restore an earlier guideline version: the dialog is the preview (which version comes back and
 * that the current one is archived, not lost), Restore is the confirm.
 */
export function RestoreGuidelineVersionButton({
  brandId,
  guidelineId,
  version,
  currentVersion,
  restoreAction,
}: RestoreGuidelineVersionButtonProps) {
  const uiErrorMessage = useUiErrorMessage();
  const tUi = useTranslations('settings');
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const { show } = useToast();

  const handleConfirm = () => {
    startTransition(async () => {
      try {
        const result = await restoreAction(brandId, guidelineId);
        setOpen(false);
        show({
          title: tUi('guidelineRestored'),
          description: tUi('guidelineRestoredBody', {
            from: String(version),
            version: String(result.version ?? ''),
          }),
          variant: 'success',
        });
      } catch (err) {
        show({
          title: tUi('guidelineRestoreFailed'),
          description: err instanceof Error ? uiErrorMessage(err) : tUi('m_46c644c7b9'),
          variant: 'error',
        });
      }
    });
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={pending}
        aria-label={tUi('guidelineRestoreTitle', { version: String(version) })}
      >
        <RotateCcwClock className="mr-1.5 h-3.5 w-3.5" />
        {tUi('guidelineRestore')}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tUi('guidelineRestoreTitle', { version: String(version) })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tUi('guidelineRestoreBody', {
                version: String(version),
                current: String(currentVersion),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {tUi('guidelineRestoreCancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="cta"
              disabled={pending}
              aria-busy={pending}
              onClick={handleConfirm}
            >
              {pending ? <Spinner className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              {tUi('guidelineRestoreConfirm', { version: String(version) })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
