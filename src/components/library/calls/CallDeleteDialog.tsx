'use client';

// «Borrar» on a call (L3's note: it asks what to delete), drawn as the retention setting (L4) draws
// the same choice: the two cards with what goes (✗) and what stays (✓), then the warning box that
// names the call and says it goes now, and its «Entiendo…» checkbox; nothing is deleted until it is
// ticked. «Solo las palabras» takes the transcript and the quoted phrases, what stayed remains;
// «La llamada entera» takes the call. The brand's owner and admins only; a call still being heard
// in Live is refused by the Backend (409) and the dialog says why.

import type { CallExpireScope } from '@continuum/contracts';
import { useEffect, useState } from 'react';
import { Trash2 } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup } from '@/components/ui/radio-group';
import type { CallsCopy } from './copy';
import { CALLS_SCRIM, CallsWarning, ChoiceCard, ChoiceList, UnderstandCheck } from './parts';

export type CallDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The words are already gone: only the whole call is left to delete. */
  wordsGone: boolean;
  callTitle: string;
  /** The call's day, as the page says it («mié 25 nov»). */
  callDay: string;
  copy: CallsCopy;
  onDelete: (scope: CallExpireScope) => void;
  deleting?: boolean;
  error?: 'live' | 'failed' | null;
};

export function CallDeleteDialog({
  open,
  onOpenChange,
  wordsGone,
  callTitle,
  callDay,
  copy,
  onDelete,
  deleting = false,
  error = null,
}: CallDeleteDialogProps) {
  const [scope, setScope] = useState<CallExpireScope>(wordsGone ? 'all' : 'words');
  const [understood, setUnderstood] = useState(false);
  useEffect(() => {
    if (!open) return;
    setScope(wordsGone ? 'all' : 'words');
    setUnderstood(false);
  }, [open, wordsGone]);
  const all = scope === 'all';
  const [lead, named, tail] = copy.deleteImpact(all, callTitle);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName={CALLS_SCRIM}
        className="gap-0 rounded-2xl p-0 sm:max-w-[760px]"
        data-testid="delete-dialog"
      >
        <div className="border-b border-[var(--live-chrome-line)] px-6 pt-5 pb-3.5">
          <DialogTitle className="flex items-center gap-2 text-lg font-[650]">
            <Trash2 aria-hidden="true" className="size-[18px] text-[var(--live-bad)]" />
            {copy.deleteTitle}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-[var(--live-chrome-ink-muted)]">
            {copy.deleteOf(callTitle, callDay)}
          </DialogDescription>
        </div>
        <div className="flex flex-col gap-4 px-6 py-4">
          <RadioGroup
            aria-label={copy.deleteTitle}
            value={scope}
            onValueChange={(value) => {
              setScope(value === 'all' ? 'all' : 'words');
              setUnderstood(false);
            }}
            className="grid-cols-2 gap-2.5"
          >
            <ChoiceCard value="words" title={copy.deleteWords} disabled={wordsGone}>
              <ChoiceList items={copy.wordsList} />
            </ChoiceCard>
            <ChoiceCard value="all" title={copy.deleteAll}>
              <ChoiceList items={copy.allList} />
            </ChoiceCard>
          </RadioGroup>
          <CallsWarning testId="delete-impact">
            {lead}
            <b>{named}</b>
            {tail}
            <div className="mt-1.5">{copy.deleteImpactAfter(all)}</div>
            <UnderstandCheck checked={understood} onChange={setUnderstood}>
              {copy.deleteUnderstand(all)}
            </UnderstandCheck>
          </CallsWarning>
        </div>
        <div className="flex items-center gap-2.5 border-t border-[var(--live-chrome-line)] px-6 py-3.5">
          <small className="text-xs text-[var(--live-chrome-ink-muted)]">
            {error === 'live' ? (
              <span className="text-[var(--live-bad-ink)]">{copy.deleteLive}</span>
            ) : error === 'failed' ? (
              <span className="text-[var(--live-bad-ink)]">{copy.deleteFailed}</span>
            ) : (
              copy.deleteWho
            )}
          </small>
          <span className="flex-1" />
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {copy.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={!understood || deleting}
            aria-busy={deleting || undefined}
            onClick={() => onDelete(scope)}
            data-testid="delete-confirm"
          >
            {deleting ? copy.deleting : copy.deleteConfirm(all)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
