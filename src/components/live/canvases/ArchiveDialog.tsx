'use client';

// The Archivo (demo 2026-12-14: "old sessions become archived"): the saved boards and the
// conversations moved out of the lists. Nothing here is deleted — a board can be opened as it is
// or restored to the rail, a conversation restored to the sessions list.

import type { LiveCanvas, LiveSession } from '@continuum/contracts';
import { useLocale } from 'next-intl';
import { Archive, LayoutGrid, MessagesSquare, RotateCcw } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveSessions } from '@/lib/live/api';
import {
  isArchiveUnavailable,
  useLiveArchivedCanvases,
  useSetLiveCanvasArchived,
  useSetLiveSessionArchived,
} from '@/lib/live/archive';
import { relativeTime } from '@/lib/live/format';
import { LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { useNavCopy } from './navCopy';

const ROW = 'flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50';

/** The conversations the reader archived, newest archive first. */
export function archivedSessionsOf(sessions: readonly LiveSession[]): LiveSession[] {
  return sessions
    .filter((session) => !!session.archivedAt)
    .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));
}

export function ArchiveDialog({
  brandId,
  open,
  onOpenChange,
  onOpenCanvas,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenCanvas: (canvasId: string) => void;
}) {
  const copy = useNavCopy();
  const locale = useLocale();
  const toast = useToastContext();
  const canvases = useLiveArchivedCanvases(brandId, open);
  const sessions = useLiveSessions(brandId, open);
  const setCanvas = useSetLiveCanvasArchived(brandId);
  const setSession = useSetLiveSessionArchived(brandId);
  const failed = (error: unknown) =>
    toast?.show({
      title: isArchiveUnavailable(error) ? copy.archiveUnavailable : copy.archiveFailed,
      variant: 'error',
    });
  const archivedSessions = archivedSessionsOf(sessions.data ?? []);
  const boards = canvases.data ?? [];

  const restoreCanvas = (canvas: LiveCanvas) =>
    setCanvas.mutate(
      { canvasId: canvas.id, archived: false },
      {
        onSuccess: () => toast?.show({ title: copy.restored(canvas.name) }),
        onError: failed,
      },
    );
  const restoreSession = (session: LiveSession) =>
    setSession.mutate(
      { sessionId: session.id, archived: false },
      {
        onSuccess: () =>
          toast?.show({ title: copy.restored(session.title || copy.archiveConversations) }),
        onError: failed,
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="live-archive">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Archive className="size-4" aria-hidden="true" />
            {copy.archiveTitle}
          </DialogTitle>
          <DialogDescription>{copy.archiveBody}</DialogDescription>
        </DialogHeader>

        <section className="flex flex-col gap-1" aria-label={copy.archiveBoards}>
          <h3 className="px-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {copy.archiveBoards}
          </h3>
          {canvases.isPending ? (
            <LiveLoading className="gap-1 px-2">
              <LiveShimmer className="h-7" />
            </LiveLoading>
          ) : canvases.isError ? (
            <LiveError className="min-h-0 px-2 py-1" onRetry={() => void canvases.refetch()} />
          ) : boards.length === 0 ? (
            <p className="px-2 text-xs text-muted-foreground" data-testid="live-archive-no-boards">
              {copy.archiveEmpty}
            </p>
          ) : (
            <ul className="flex flex-col">
              {boards.map((canvas) => (
                <li
                  key={canvas.id}
                  className={ROW}
                  data-testid="live-archive-board"
                  data-canvas-id={canvas.id}
                >
                  <LayoutGrid
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{canvas.name}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenCanvas(canvas.id);
                    }}
                  >
                    {copy.open}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={setCanvas.isPending}
                    onClick={() => restoreCanvas(canvas)}
                    data-testid="live-archive-restore-board"
                  >
                    <RotateCcw />
                    {copy.restore}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-1" aria-label={copy.archiveConversations}>
          <h3 className="px-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {copy.archiveConversations}
          </h3>
          {sessions.isPending ? (
            <LiveLoading className="gap-1 px-2">
              <LiveShimmer className="h-7" />
            </LiveLoading>
          ) : archivedSessions.length === 0 ? (
            <p
              className="px-2 text-xs text-muted-foreground"
              data-testid="live-archive-no-sessions"
            >
              {copy.archiveEmpty}
            </p>
          ) : (
            <ul className="flex flex-col">
              {archivedSessions.map((session) => (
                <li
                  key={session.id}
                  className={ROW}
                  data-testid="live-archive-session"
                  data-session-id={session.id}
                >
                  <MessagesSquare
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{session.title || session.preview}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {[
                        relativeTime(session.lastActivityAt, locale),
                        session.canvases?.map((canvas) => canvas.name).join(', '),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={setSession.isPending}
                    onClick={() => restoreSession(session)}
                    data-testid="live-archive-restore-session"
                  >
                    <RotateCcw />
                    {copy.restore}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
