'use client';

// The left column of Live: the brand's Now canvas, its saved canvases (open, rename, lock), the
// "Save current" action, and the way to every module Live can place.
//
// A saved canvas is a named copy of Now. Locked, it does not change with new context, and agents
// may read it as context ("the board we agreed on"). "Use as template" (F06) copies one into
// another brand the person can open in Live.
//
// V2 (F39 / F40): a saved canvas row shares its read-only link from its menu, and an eye marks the
// canvases the client can see.

import type { LiveCanvas } from '@continuum/contracts';
import {
  Copy,
  Eye,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Radio,
  Share2,
  Unlock,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { UseAsTemplateDialog } from '@/components/live/recipe';
import { ShareDialog, useShareCopy } from '@/components/live/share';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToastContext } from '@/components/ui/ToastProvider';
import { Link } from '@/i18n/navigation';
import {
  useLiveCanvases,
  useRenameLiveCanvas,
  useSaveLiveCanvas,
  useSetLiveCanvasLock,
} from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useLiveContext } from '../shell/LiveContext';

const ROW =
  'group flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

type NameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  initialName: string;
  withLock: boolean;
  pending: boolean;
  onSubmit: (name: string, locked: boolean) => void;
};

function NameDialog({
  open,
  onOpenChange,
  title,
  description,
  initialName,
  withLock,
  pending,
  onSubmit,
}: NameDialogProps) {
  const t = useTranslations('dashboard');
  const [name, setName] = useState(initialName);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setLocked(false);
  }, [open, initialName]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed) onSubmit(trimmed, locked);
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
                {t('live_canvases_lock_on_save')}
              </Label>
            </div>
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

function SavedCanvasRow({
  canvas,
  active,
  onOpen,
  onRename,
  onTemplate,
  onShare,
}: {
  canvas: LiveCanvas;
  active: boolean;
  onOpen: (canvasId: string) => void;
  onRename: (canvas: LiveCanvas) => void;
  onTemplate: (canvas: LiveCanvas) => void;
  onShare: (canvas: LiveCanvas) => void;
}) {
  const t = useTranslations('dashboard');
  const shareCopy = useShareCopy();
  const { brandId } = useLiveContext();
  const toast = useToastContext();
  const lock = useSetLiveCanvasLock(brandId);
  return (
    <li
      className="flex items-center gap-1"
      data-testid="live-canvas-row"
      data-canvas-id={canvas.id}
    >
      <button
        type="button"
        onClick={() => onOpen(canvas.id)}
        aria-current={active ? 'page' : undefined}
        className={cn(
          ROW,
          active
            ? 'bg-muted font-medium text-foreground'
            : 'text-muted-foreground hover:bg-muted/60',
        )}
      >
        <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{canvas.name}</span>
        {canvas.visibility === 'client' ? (
          <Eye
            className="size-3 shrink-0"
            aria-label={shareCopy.canvasVisibleToClient}
            data-testid="live-canvas-client-visible"
          />
        ) : null}
        {canvas.locked ? (
          <Lock className="size-3 shrink-0" aria-label={t('live_canvases_locked')} />
        ) : null}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              className="shrink-0 text-muted-foreground"
              aria-label={t('live_canvases_actions')}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => onRename(canvas)}>
            <Pencil />
            {t('live_canvases_rename')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              lock.mutate(
                { canvasId: canvas.id, locked: !canvas.locked },
                {
                  onError: () =>
                    toast?.show({ title: t('live_canvases_failed'), variant: 'error' }),
                },
              )
            }
          >
            {canvas.locked ? <Unlock /> : <Lock />}
            {canvas.locked ? t('live_canvases_unlock') : t('live_canvases_lock')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onShare(canvas)} data-testid="live-canvas-share">
            <Share2 />
            {shareCopy.share}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onTemplate(canvas)} data-testid="live-canvas-template">
            <Copy />
            {t('live_canvases_use_as_template')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

type CanvasRailProps = {
  onOpenCanvas: (canvasId: string | null) => void;
  className?: string;
};

export function CanvasRail({ onOpenCanvas, className }: CanvasRailProps) {
  const t = useTranslations('dashboard');
  const { brandId, canvasId } = useLiveContext();
  const toast = useToastContext();
  const canvases = useLiveCanvases(brandId);
  const save = useSaveLiveCanvas(brandId);
  const rename = useRenameLiveCanvas(brandId);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState<LiveCanvas | null>(null);
  const [templating, setTemplating] = useState<LiveCanvas | null>(null);
  const [sharing, setSharing] = useState<LiveCanvas | null>(null);
  const failed = () => toast?.show({ title: t('live_canvases_failed'), variant: 'error' });
  const saved = (canvases.data ?? []).filter((canvas) => canvas.kind === 'saved');

  return (
    <nav
      className={cn('flex flex-col gap-4 text-sm', className)}
      aria-label={t('live_canvases_heading')}
      data-testid="live-canvas-rail"
    >
      <div className="flex flex-col gap-0.5">
        <button
          type="button"
          onClick={() => onOpenCanvas(null)}
          aria-current={canvasId === null ? 'page' : undefined}
          className={cn(
            ROW,
            canvasId === null
              ? 'bg-muted font-medium text-foreground'
              : 'text-muted-foreground hover:bg-muted/60',
          )}
          data-testid="live-canvas-now"
        >
          <Radio className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span>{t('live_canvases_now')}</span>
            <span className="truncate text-[11px] font-normal text-muted-foreground">
              {t('live_canvases_now_hint')}
            </span>
          </span>
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between px-2">
          <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {t('live_canvases_heading')}
          </h2>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground"
            aria-label={t('live_canvases_save_current')}
            title={t('live_canvases_save_current')}
            onClick={() => setSaving(true)}
            data-testid="live-canvas-save"
          >
            <Plus />
          </Button>
        </div>
        {canvases.isPending ? (
          <div className="flex flex-col gap-1 px-2">
            <Skeleton className="h-6 rounded bg-muted/70" />
            <Skeleton className="h-6 rounded bg-muted/70" />
          </div>
        ) : saved.length === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">{t('live_canvases_empty')}</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {saved.map((canvas) => (
              <SavedCanvasRow
                key={canvas.id}
                canvas={canvas}
                active={canvasId === canvas.id}
                onOpen={onOpenCanvas}
                onRename={setRenaming}
                onTemplate={setTemplating}
                onShare={setSharing}
              />
            ))}
          </ul>
        )}
        <Button
          variant="outline"
          size="sm"
          className="mx-2 mt-1 justify-start"
          onClick={() => setSaving(true)}
        >
          <Plus />
          {t('live_canvases_save_current')}
        </Button>
      </div>

      <Link
        href="/dashboard/modules"
        className={cn(ROW, 'text-muted-foreground hover:bg-muted/60')}
        data-testid="live-all-modules-link"
      >
        <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1">{t('live_canvases_all_modules')}</span>
      </Link>

      <NameDialog
        open={saving}
        onOpenChange={setSaving}
        title={t('live_canvases_save_title')}
        description={t('live_canvases_save_body')}
        initialName=""
        withLock
        pending={save.isPending}
        onSubmit={(name, locked) =>
          save.mutate(
            { name, locked },
            {
              onSuccess: (response) => {
                setSaving(false);
                onOpenCanvas(response.canvas.id);
              },
              onError: failed,
            },
          )
        }
      />
      {sharing ? (
        <ShareDialog
          brandId={brandId}
          canvasId={sharing.id}
          canvasName={sharing.name}
          open
          onOpenChange={(open) => {
            if (!open) setSharing(null);
          }}
        />
      ) : null}
      {templating ? (
        <UseAsTemplateDialog
          brandId={brandId}
          canvasId={templating.id}
          canvasName={templating.name}
          open
          onOpenChange={(open) => {
            if (!open) setTemplating(null);
          }}
        />
      ) : null}
      <NameDialog
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
        title={t('live_canvases_rename_title')}
        initialName={renaming?.name ?? ''}
        withLock={false}
        pending={rename.isPending}
        onSubmit={(name) => {
          if (!renaming) return;
          rename.mutate(
            { canvasId: renaming.id, name },
            { onSuccess: () => setRenaming(null), onError: failed },
          );
        }}
      />
    </nav>
  );
}

/** The narrow-screen switcher: Now and the saved canvases as one scrollable row of chips. */
export function CanvasChips({
  onOpenCanvas,
  className,
}: {
  onOpenCanvas: (canvasId: string | null) => void;
  className?: string;
}) {
  const t = useTranslations('dashboard');
  const { brandId, canvasId } = useLiveContext();
  const canvases = useLiveCanvases(brandId);
  const saved = (canvases.data ?? []).filter((canvas) => canvas.kind === 'saved');
  const chip = (active: boolean) =>
    cn(
      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
      active
        ? 'border-foreground/20 bg-muted font-medium text-foreground'
        : 'border-border/70 text-muted-foreground hover:bg-muted/60',
    );
  return (
    // No negative margin: the caller pads the strip, and a bleed past the padding is what made a
    // phone-width page scroll sideways. Only the strip itself scrolls.
    <div
      className={cn('flex min-w-0 gap-1.5 overflow-x-auto pb-1', className)}
      data-testid="live-canvas-chips"
    >
      <button type="button" className={chip(canvasId === null)} onClick={() => onOpenCanvas(null)}>
        <Radio className="size-3 text-primary" aria-hidden="true" />
        {t('live_canvases_now')}
      </button>
      {saved.map((canvas) => (
        <button
          key={canvas.id}
          type="button"
          className={chip(canvasId === canvas.id)}
          onClick={() => onOpenCanvas(canvas.id)}
        >
          {canvas.locked ? <Lock className="size-3" aria-hidden="true" /> : null}
          {canvas.name}
        </button>
      ))}
      <Link href="/dashboard/modules" className={chip(false)}>
        <LayoutGrid className="size-3" aria-hidden="true" />
        {t('live_canvases_all_modules')}
      </Link>
    </div>
  );
}
