'use client';

// impersonate-user refuses a link without a reason. This dialog collects one and points support
// at View as first; the admin user list opens it in place of calling impersonate-user directly.

import { useTranslations } from 'next-intl';
import { useState } from 'react';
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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const MAX_REASON_LENGTH = 500;

export function ImpersonationReasonDialog({
  open,
  onOpenChange,
  targetEmail,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetEmail: string;
  onConfirm: (reason: string) => void;
}) {
  const t = useTranslations('admin');
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();
  const close = (next: boolean) => {
    if (!next) setReason('');
    onOpenChange(next);
  };

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('viewAs.impersonationTitle', { email: targetEmail })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t('viewAs.impersonationDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <Label htmlFor="impersonation-reason">{t('viewAs.impersonationReasonLabel')}</Label>
        <Textarea
          id="impersonation-reason"
          value={reason}
          maxLength={MAX_REASON_LENGTH}
          onChange={(event) => setReason(event.target.value)}
          required
        />
        <AlertDialogFooter>
          <AlertDialogCancel>{t('cancel_19766ed')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={!trimmed}
            onClick={() => {
              close(false);
              onConfirm(trimmed);
            }}
          >
            {t('viewAs.impersonationConfirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
