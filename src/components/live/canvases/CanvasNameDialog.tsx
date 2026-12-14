'use client';

// The name dialog a canvas is saved or renamed through, and "Guardar este lienzo" — the header
// menu's way to save the canvas being viewed as a named copy, which then opens. It may be frozen
// on save ("Congelado": a snowflake, never the privacy lock).
// A new board is private (only its maker sees it) unless the person picks "Toda la cuenta" while
// saving; a client-role reader is not offered the choice (BoardPrivacy.tsx).

import { LIVE_DEFAULT_BOARD_VISIBILITY, type LiveBoardVisibility } from '@continuum/contracts';
import { Snowflake } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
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
import { BoardPrivacyChoice, useIsClientReader } from './BoardPrivacy';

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
    if (trimmed) onSubmit(trimmed, locked, boardVisibility);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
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
                <Snowflake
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
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('live_canvases_cancel')}
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending ? t('live_canvases_saving') : t('live_canvases_save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Guardar este lienzo": names the canvas being viewed, saves it, and opens the saved copy. */
export function SaveCanvasDialog({
  brandId,
  open,
  onOpenChange,
  onSaved,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (canvasId: string) => void;
}) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  const save = useSaveLiveCanvas(brandId);
  const client = useIsClientReader(brandId);
  return (
    <CanvasNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('live_canvases_save_title')}
      description={t('live_canvases_save_body')}
      initialName=""
      withLock
      withPrivacy={!client}
      pending={save.isPending}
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
