'use client';

import { useTranslations } from 'next-intl';
import * as React from 'react';
import { revokeIntegrationFromBrandAction } from '@/app/[locale]/(post-auth)/settings/integrations/actions';
import { Spinner, X } from '@/components/icons';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { useRouter } from '@/i18n/navigation';
import { trackSettingsChange } from '@/lib/settings/telemetry';

type RevokeGrantButtonProps = {
  grantId: string;
  brandProfileId: string;
  integrationLabel: string;
};

/** Revoking reaches everyone on the brand at once, so it asks first. */
export function RevokeGrantButton({
  grantId,
  brandProfileId,
  integrationLabel,
}: RevokeGrantButtonProps) {
  const getUiErrorMessage = useUiErrorMessage();

  const uiText = useTranslations('common');
  const router = useRouter();
  const { show } = useToast();
  const [isPending, setIsPending] = React.useState(false);

  const handleRevoke = async () => {
    setIsPending(true);
    try {
      await revokeIntegrationFromBrandAction(grantId, brandProfileId);
      trackSettingsChange('connection_unshared');
      show({
        title: uiText('m_7d420ec72f'),
        description: uiText('m_8f2143c002', { v0: String(integrationLabel) }),
      });
      router.refresh();
    } catch (error) {
      show({
        title: uiText('m_a73da5ed22'),
        description: getUiErrorMessage(error),
        variant: 'error',
      });
    } finally {
      setIsPending(false);
    }
  };

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button variant="ghost" size="sm" disabled={isPending}>
            {isPending ? <Spinner className="size-4 animate-spin" /> : <X className="size-4" />}
            <span className="ml-1.5">{uiText('revoke_87e6d00')}</span>
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{uiText('revokeGrantTitle', { label: integrationLabel })}</AlertDialogTitle>
          <AlertDialogDescription>{uiText('revokeGrantBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{uiText('revokeGrantKeep')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => void handleRevoke()}
          >
            {uiText('revoke_87e6d00')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}