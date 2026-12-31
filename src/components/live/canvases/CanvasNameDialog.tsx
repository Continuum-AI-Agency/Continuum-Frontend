'use client';

// The name dialog a canvas is saved or renamed through, and "Guardar este lienzo" — the header
// menu's way to save the canvas being viewed as a named copy, which then opens. It may be locked
// on save ("Bloqueado": a lock, as its tab wears).
// A new board is private (only its maker sees it) unless the person picks "Toda la cuenta" while
// saving. Every member sees the same dialog (one Live, owner 2026-12-30); saving is an operator's or
// above, so anyone else reads it with the save button disabled, under one line saying why.

import { LIVE_DEFAULT_BOARD_VISIBILITY, type LiveBoardVisibility } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Lock } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useSaveLiveCanvas } from '@/lib/live/api';
import { useLiveWriter } from '../liveRoles';
import { UseCasePicker } from '../usecases/UseCasePicker';
import { BoardPrivacyChoice } from './BoardPrivacy';

export type CanvasNameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  initialName: string;
  withLock: boolean;
  /** Offer "Privado / Toda la cuenta" (a new board); absent, the dialog only names. */
  withPrivacy?: boolean;
  pending: boolean;
  onSubmit: (name: string, locked: boolean, boardVisibility: LiveBoardVisibility) => void;
  /** Drawn above the name field (the panel picker's use cases). */
  lead?: ReactNode;
  /** Why this reader may not save (their role): the save button is disabled under this line. */
  refusal?: string;
};

export function CanvasNameDialog({
  open,
  onOpenChange,
  title,
  description,
  initialName,
  withLock,
  withPrivacy = false,
  pending,
  onSubmit,
  lead,
  refusal,
}: CanvasNameDialogProps) {
  const t = useTranslations('dashboard');
  const [name, setName] = useState(initialName);
  const [locked, setLocked] = useState(false);
  const [boardVisibility, setBoardVisibility] = useState<LiveBoardVisibility>(
    LIVE_DEFAULT_BOARD_VISIBILITY,
  );
  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setLocked(false);
    setBoardVisibility(LIVE_DEFAULT_BOARD_VISIBILITY);
  }, [open, initialName]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed && !refusal) onSubmit(trimmed, locked, boardVisibility);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {lead}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="live-canvas-name">{t('live_canvases_name')}</Label>
            <Input
              id="live-canvas-name"
              value={name}
              maxLength={120}
              autoFocus
              placeholder={t('live_canvases_name_placeholder')}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          {withLock ? (
            <div className="flex items-start gap-3">
              <Switch id="live-canvas-lock" checked={locked} onCheckedChange={setLocked} />
              <Label
                htmlFor="live-canvas-lock"
                className="text-sm font-normal leading-snug text-muted-foreground"
              >
                <Lock
                  className="size-3.5 shrink-0 text-[var(--live-primary)]"
                  aria-hidden="true"
                  data-testid="live-canvas-freeze-glyph"
                />
                {t('live_canvases_lock_on_save')}
              </Label>
            </div>
          ) : null}
          {withPrivacy ? (
            <BoardPrivacyChoice value={boardVisibility} onChange={setBoardVisibility} />
          ) : null}
          {refusal ? (
            <p className="text-xs text-muted-foreground" data-testid="live-canvas-save-why">
              {refusal}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('live_canvases_cancel')}
            </Button>
            <Button type="submit" disabled={pending || !name.trim() || Boolean(refusal)}>
              {pending ? t('live_canvases_saving') : t('live_canvases_save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Guardar este lienzo": names the canvas being viewed, saves it, and opens the saved copy. As the
 * "Nuevo panel" picker it first offers the use-case panels (../usecases): picking one opens it,
 * making it when the brand has none yet. `withUseCases={false}` keeps it a plain save.
 */
export function SaveCanvasDialog({
  brandId,
  open,
  onOpenChange,
  onSaved,
  withUseCases = true,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (canvasId: string) => void;
  withUseCases?: boolean;
}) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  const save = useSaveLiveCanvas(brandId);
  const canSave = useLiveWriter(brandId);
  return (
    <CanvasNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('live_canvases_save_title')}
      description={t('live_canvases_save_body')}
      initialName=""
      withLock
      withPrivacy
      pending={save.isPending}
      refusal={canSave ? undefined : t('live_canvases_save_role')}
      lead={
        withUseCases ? (
          <>
            <UseCasePicker
              brandId={brandId}
              onOpened={(canvasId) => {
                onOpenChange(false);
                onSaved(canvasId);
              }}
            />
            <div className="flex items-center gap-3 text-[11px] uppercase tracking-wide text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              {t('live_usecases_or_save')}
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        ) : null
      }
      onSubmit={(name, locked, boardVisibility) =>
        save.mutate(
          { name, locked, boardVisibility },
          {
            onSuccess: (response) => {
              onOpenChange(false);
              onSaved(response.canvas.id);
            },
            onError: () => toast?.show({ title: t('live_canvases_failed'), variant: 'error' }),
          },
        )
      }
    />
  );
}
