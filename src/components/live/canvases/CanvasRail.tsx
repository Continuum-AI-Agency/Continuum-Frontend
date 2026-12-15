'use client';

// The left column of Live — the demo's sidebar: "Ahora" and the brand's saved canvases (open, and
// from each row's menu rename, freeze, share, use as template). Nothing else: saving the canvas being
// viewed and the gallery of every module are entries of the header's "…" menu.
//
// A saved canvas is a named copy of Now. Frozen ("Congelado", a snowflake — never the privacy
// lock), new context does not change it and Jaina does not touch it; agents may read it as context ("the board we agreed on"). "Use as template" (F06) copies one into
// another brand the person can open in Live.
//
// V2 (F39): a saved canvas row shares its read-only link from its menu.
//
// Who sees a board (2026-12-13): the rail lists the reader's own private boards and the account's
// boards together, a private one marked by a small violet lock; its row menu switches it between
// "Privado" and "Toda la cuenta" for its maker or an admin / the owner (BoardPrivacy.tsx).
//
// Reading the list, a failed read and no saved canvas yet are the shared Live states (states/).
//
// The Archivo (demo 2026-12-14): a saved canvas's menu archives it (it leaves the rail, nothing is
// deleted); "Archivo" at the foot of the rail lists archived canvases and conversations, to open
// or restore (ArchiveDialog).

import { type LiveCanvas, liveBoardVisibilityOf, liveCanvasIsArchived } from '@continuum/contracts';
import {
  Archive,
  Copy,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Radio,
  Share2,
  Snowflake,
  Sun,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Suspense, useState } from 'react';
import { useShareCopy } from '@/components/live/share/copy';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveCanvases, useRenameLiveCanvas, useSetLiveCanvasLock } from '@/lib/live/api';
import { isArchiveUnavailable, useSetLiveCanvasArchived } from '@/lib/live/archive';
import { cn } from '@/lib/utils';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { useLiveContext } from '../shell/LiveContext';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { ArchiveDialog } from './ArchiveDialog';
import { BoardPrivacyMenuItems, PrivateBoardGlyph, useCanSetBoardPrivacy } from './BoardPrivacy';
import { CanvasNameDialog } from './CanvasNameDialog';
import { useNavCopy } from './navCopy';

// The share and template dialogs open from a saved canvas's row: chunks of their own, loaded on
// the first open (or when idle), never with the canvas.
const ShareDialogPart = lazyPart('ShareDialog', () =>
  import('@/components/live/share/ShareDialog').then((loaded) => loaded.ShareDialog),
);
const TemplateDialogPart = lazyPart('UseAsTemplateDialog', () =>
  import('@/components/live/recipe/UseAsTemplateDialog').then(
    (loaded) => loaded.UseAsTemplateDialog,
  ),
);
preloadWhenIdle([ShareDialogPart, TemplateDialogPart]);

/** The saved canvases the rail lists: archived ones wait in the Archivo. */
export const railCanvases = (canvases: readonly LiveCanvas[] | undefined): LiveCanvas[] =>
  (canvases ?? []).filter((canvas) => canvas.kind === 'saved' && !liveCanvasIsArchived(canvas));

const ROW =
  'group flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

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
  onOpen: (canvasId: string | null) => void;
  onRename: (canvas: LiveCanvas) => void;
  onTemplate: (canvas: LiveCanvas) => void;
  onShare: (canvas: LiveCanvas) => void;
}) {
  const t = useTranslations('dashboard');
  const shareCopy = useShareCopy();
  const { brandId } = useLiveContext();
  const toast = useToastContext();
  const lock = useSetLiveCanvasLock(brandId);
  const archive = useSetLiveCanvasArchived(brandId);
  const nav = useNavCopy();
  const canSetPrivacy = useCanSetBoardPrivacy(brandId, canvas);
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
        {liveBoardVisibilityOf(canvas) === 'private' ? <PrivateBoardGlyph /> : null}
        {canvas.locked ? (
          <Snowflake
            className="size-3 shrink-0"
            aria-label={t('live_canvases_locked')}
            data-testid="live-canvas-frozen"
            role="img"
          />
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
            {canvas.locked ? <Sun /> : <Snowflake />}
            {canvas.locked ? t('live_canvases_unlock') : t('live_canvases_lock')}
          </DropdownMenuItem>
          {canSetPrivacy ? (
            <>
              <DropdownMenuSeparator />
              <BoardPrivacyMenuItems brandId={brandId} canvas={canvas} />
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onShare(canvas)} data-testid="live-canvas-share">
            <Share2 />
            {shareCopy.share}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onTemplate(canvas)} data-testid="live-canvas-template">
            <Copy />
            {t('live_canvases_use_as_template')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() =>
              archive.mutate(
                { canvasId: canvas.id, archived: true },
                {
                  onSuccess: () => {
                    toast?.show({ title: nav.archived(canvas.name) });
                    if (active) onOpen(null);
                  },
                  onError: (error) =>
                    toast?.show({
                      title: isArchiveUnavailable(error)
                        ? nav.archiveUnavailable
                        : nav.archiveFailed,
                      variant: 'error',
                    }),
                },
              )
            }
            data-testid="live-canvas-archive"
          >
            <Archive />
            {nav.archiveBoard}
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
  const rename = useRenameLiveCanvas(brandId);
  const [renaming, setRenaming] = useState<LiveCanvas | null>(null);
  const [templating, setTemplating] = useState<LiveCanvas | null>(null);
  const [sharing, setSharing] = useState<LiveCanvas | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const nav = useNavCopy();
  const failed = () => toast?.show({ title: t('live_canvases_failed'), variant: 'error' });
  const saved = railCanvases(canvases.data);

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
        <h2 className="px-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {t('live_canvases_heading')}
        </h2>
        {canvases.isPending ? (
          <LiveLoading className="gap-1 px-2" data-testid="live-canvases-loading">
            <LiveShimmer className="h-6" />
            <LiveShimmer className="h-6" />
          </LiveLoading>
        ) : canvases.isError ? (
          <LiveError
            className="min-h-0 px-2 py-1"
            data-testid="live-canvases-error"
            onRetry={() => void canvases.refetch()}
          />
        ) : saved.length === 0 ? (
          <LiveEmpty
            className="px-2"
            data-testid="live-canvases-empty"
            inline
            message={t('live_canvases_empty')}
          />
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
      </div>

      <div className="mt-auto flex flex-col gap-0.5 border-t border-border/50 pt-2">
        <button
          type="button"
          onClick={() => setArchiveOpen(true)}
          className={cn(ROW, 'text-muted-foreground hover:bg-muted/60')}
          title={nav.archiveHint}
          data-testid="live-canvas-archive-open"
        >
          <Archive className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{nav.archive}</span>
        </button>
      </div>
      {archiveOpen ? (
        <ArchiveDialog
          brandId={brandId}
          open
          onOpenChange={setArchiveOpen}
          onOpenCanvas={(id) => onOpenCanvas(id)}
        />
      ) : null}

      {sharing ? (
        <Suspense fallback={null}>
          <ShareDialogPart.Component
            brandId={brandId}
            canvasId={sharing.id}
            canvasName={sharing.name}
            open
            onOpenChange={(open) => {
              if (!open) setSharing(null);
            }}
          />
        </Suspense>
      ) : null}
      {templating ? (
        <Suspense fallback={null}>
          <TemplateDialogPart.Component
            brandId={brandId}
            canvasId={templating.id}
            canvasName={templating.name}
            open
            onOpenChange={(open) => {
              if (!open) setTemplating(null);
            }}
          />
        </Suspense>
      ) : null}
      <CanvasNameDialog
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
  const saved = railCanvases(canvases.data);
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
          {liveBoardVisibilityOf(canvas) === 'private' ? <PrivateBoardGlyph /> : null}
          {canvas.locked ? <Snowflake className="size-3" aria-hidden="true" /> : null}
          {canvas.name}
        </button>
      ))}
    </div>
  );
}
