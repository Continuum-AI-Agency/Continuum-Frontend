'use client';

// «Borrar» on a call (L3's note: it asks what to delete): only the words — the transcript and the
// quoted phrases, what stayed remains — or the whole call. The brand's owner and admins only; a
// call still being heard in Live is refused by the Backend (409) and the dialog says why.

import type { CallExpireScope } from '@continuum/contracts';
import { useEffect, useState } from 'react';
import { Trash2 } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup } from '@/components/ui/radio-group';
import type { CallsCopy } from './copy';
import { CALLS_SCRIM, ChoiceCard } from './parts';

export type CallDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The words are already gone: only the whole call is left to delete. */
  wordsGone: boolean;
  copy: CallsCopy;
  onDelete: (scope: CallExpireScope) => void;
  deleting?: boolean;
  error?: 'live' | 'failed' | null;
};

export function CallDeleteDialog({
  open,
  onOpenChange,
  wordsGone,
  copy,
  onDelete,
  deleting = false,
  error = null,
}: CallDeleteDialogProps) {
  const [scope, setScope] = useState<CallExpireScope>(wordsGone ? 'all' : 'words');
  useEffect(() => {
    if (open) setScope(wordsGone ? 'all' : 'words');
  }, [open, wordsGone]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName={CALLS_SCRIM}
        className="gap-0 rounded-2xl p-0 sm:max-w-[560px]"
        data-testid="delete-dialog"
      >
        <div className="px-6 pt-5 pb-3">
          <DialogTitle className="flex items-center gap-2 text-lg font-[650]">
            <Trash2 aria-hidden="true" className="size-[18px] text-[var(--live-bad)]" />
            {copy.deleteTitle}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-[var(--live-chrome-ink-muted)]">
            {copy.deleteNoUndo}
          </DialogDescription>
        </div>
        <RadioGroup
          aria-label={copy.deleteTitle}
          value={scope}
          onValueChange={(value) => setScope(value === 'all' ? 'all' : 'words')}
          className="gap-2.5 px-6 pb-4"
        >
          <ChoiceCard value="words" title={copy.deleteWords} disabled={wordsGone}>
            {copy.deleteWordsHint}
          </ChoiceCard>
          <ChoiceCard value="all" title={copy.deleteAll}>
            {copy.deleteAllHint}
          </ChoiceCard>
        </RadioGroup>
        <div className="flex items-center gap-2.5 border-t border-[var(--live-chrome-line)] px-6 py-3.5">
          <small className="text-xs text-[var(--live-bad-ink)]">
            {error === 'live' ? copy.deleteLive : error === 'failed' ? copy.deleteFailed : null}
          </small>
          <span className="flex-1" />
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {copy.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={deleting}
            aria-busy={deleting || undefined}
            onClick={() => onDelete(scope)}
            data-testid="delete-confirm"
          >
            {deleting ? copy.deleting : copy.deleteConfirm(scope === 'all')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
