'use client';

// A call's board, around the canvas view. When the board open on the page is the board of a call
// running now (on this computer or on anyone's: a phone that did not start the call sees it too)
// or a board kept from an earlier call, this layer gives the canvas its header and its proposals
// (CallCanvasContext), each module its mark, the fixed «Live está escuchando» banner, the toasts
// of who approved what, and, once the call is stopped here, «La llamada terminó». On any other
// board it draws only its children.

import type { CallCard, CallCardsResponse } from '@continuum/contracts';
import { callCardsForApproveAll } from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { openExecute } from '../execute/events';
import { useOptionalLiveContext } from '../shell/LiveContext';
import { callLiveQueryKeys } from './api';
import { CallBanner } from './CallBanner';
import { CallBoardLede, callMarksOf, KeptNotes } from './CallBoardParts';
import { type CallCanvasCell, CallCanvasProvider, type CallModuleMarks } from './CallCanvasContext';
import { type CallCardActions, type CallCardsView, CallCardView, CallProposals, cardsInSection } from './CallCards';
import { type CallCloseDecision, CallCloseDialog } from './CallCloseDialog';
import { callLiveCopy, useCallLiveLocale } from './copy';
import {
  useCallBoard,
  useCallBoardRefresh,
  useCallBoards,
  useCallCardActions,
  useCallCards,
  useCallClose,
  useCallLiveSession,
  useCallTranscript,
  useLiveCallStreams,
} from './hooks';
import { useCallLiveSnapshot } from './session';

export type CallBoardLayerProps = {
  brandId: string;
  /** The board open on the page (null = Now, which is never a call's board). */
  canvasId: string | null;
  canvasName: string | null;
  readerId: string | null;
  phone: boolean;
  onOpenCanvas(canvasId: string | null): void;
  children: ReactNode;
};

function useApprovalToasts(cards: readonly CallCard[] | undefined, readerId: string | null, copy: ReturnType<typeof callLiveCopy>) {
  const toast = useToastContext();
  const seen = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (!cards) return;
    const before = seen.current;
    const now = new Map(cards.map((card) => [card.id, card.status]));
    seen.current = now;
    if (!before || !toast) return;
    for (const card of cards) {
      const was = before.get(card.id);
      if (was !== 'proposed' || card.status === 'proposed' || !card.approval) continue;
      if (card.approval.userId === readerId || card.status === 'discarded') continue;
      toast.show({
        title:
          card.target.kind === 'change_module'
            ? copy.changedToast(card.approval.name, card.target.moduleTitle)
            : copy.approvedToast(card.approval.name, card.title),
        ...(card.approval.via === 'phone' ? { description: copy.approvedToastPhone } : {}),
        variant: 'success',
      });
    }
  }, [cards, readerId, toast, copy]);
}

/** «Actualizar» is offered to any member but the client (the Backend checks again); the role is
 *  read only on a kept board, never on the boards a call does not touch. */
function WithRefreshRole({
  brandId,
  kept,
  children,
}: {
  brandId: string;
  kept: boolean;
  children: (canRefresh: boolean) => ReactNode;
}) {
  if (!kept) return <>{children(false)}</>;
  return <RefreshRole brandId={brandId}>{children}</RefreshRole>;
}

function RefreshRole({ brandId, children }: { brandId: string; children: (canRefresh: boolean) => ReactNode }) {
  // Null is a role that could not be read: the button shows (useBrandRole), the Backend decides.
  const role: string | null | undefined = useBrandRole(brandId);
  const clientView = useOptionalLiveContext()?.audience === 'client';
  return <>{children(role !== undefined && role !== 'client' && !clientView)}</>;
}

export function CallBoardLayer(props: CallBoardLayerProps) {
  const { brandId, canvasId, phone } = props;
  const locale = useCallLiveLocale();
  const copy = callLiveCopy(locale);
  const toast = useToastContext();
  const client = useQueryClient();
  const session = useCallLiveSession();
  const snapshot = useCallLiveSnapshot(session, brandId);
  const streams = useLiveCallStreams(brandId, canvasId !== null, canvasId !== null);
  const boards = useCallBoards(brandId, canvasId !== null);

  const mineStream =
    snapshot.stream && canvasId && snapshot.stream.canvasId === canvasId && snapshot.phase !== 'idle'
      ? snapshot.stream
      : null;
  const otherStream =
    canvasId && !mineStream
      ? (streams.data?.streams.find((stream) => stream.canvasId === canvasId && stream.status === 'live') ?? null)
      : null;
  const liveStream = mineStream && snapshot.phase !== 'closed' ? mineStream : otherStream;
  const kept = canvasId ? (boards.data?.boards.find((board) => board.canvasId === canvasId) ?? null) : null;
  const boardView = useCallBoard(brandId, kept ? canvasId : null);
  const cardsQuery = useCallCards(brandId, liveStream?.id ?? null, liveStream !== null);
  const cardsData: CallCardsResponse | undefined = cardsQuery.data;
  const cards = cardsData?.cards;
  const actionsApi = useCallCardActions(brandId, liveStream?.id ?? null, locale);
  const refresh = useCallBoardRefresh(brandId, kept ? canvasId : null, locale);
  const close = useCallClose(brandId, mineStream?.id ?? null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [closeProblem, setCloseProblem] = useState<string | null>(null);

  // A chunk whose reply carried a card: the board re-reads now, not at the next poll.
  useEffect(() => {
    if (snapshot.cardsSeen > 0 && mineStream)
      void client.invalidateQueries({ queryKey: callLiveQueryKeys.cards(brandId, mineStream.id) });
  }, [snapshot.cardsSeen, mineStream, brandId, client]);

  useApprovalToasts(cards, props.readerId, copy);

  const via = phone ? 'phone' : 'desktop';
  const withBusy = useCallback(async (id: string, run: () => Promise<unknown>) => {
    setBusy((held) => new Set(held).add(id));
    try {
      await run();
    } catch {
      toast?.show({ title: copy.failed, variant: 'error' });
    } finally {
      setBusy((held) => {
        const next = new Set(held);
        next.delete(id);
        return next;
      });
    }
  }, [toast, copy.failed]);

  const actions = useMemo<CallCardActions>(
    () => ({
      approve: (card) =>
        void withBusy(card.id, async () => {
          const result = await actionsApi.approve.mutateAsync({ card, via });
          if (result.outcome === 'already' && result.firstBy)
            toast?.show({ title: copy.lateClick(result.firstBy.name), variant: 'info' });
          if (result.outcome === 'refused')
            toast?.show({ title: result.reason ?? copy.refusedClick, variant: 'error' });
        }),
      approveAll: () => void withBusy('all', () => actionsApi.approveAll.mutateAsync({ via })),
      press: (button, card) => void withBusy(card.id, () => actionsApi.press.mutateAsync({ button, card })),
      openExecute: (executionId) => openExecute(executionId),
    }),
    [actionsApi, via, withBusy, toast, copy],
  );

  const view = useMemo<CallCardsView>(
    () => ({
      copy,
      locale,
      me: props.readerId,
      canApproveBoard: cardsData?.you.canApproveBoard ?? false,
      canApprovePlatform: cardsData?.you.canApprovePlatform ?? false,
      busy,
      phone,
    }),
    [copy, locale, props.readerId, cardsData, busy, phone],
  );

  const board = boardView.data ?? null;
  const readModule = refresh.mutate;
  const marksMap = useMemo(
    () =>
      callMarksOf({
        cards: cards ?? [],
        view,
        actions,
        board,
        live: liveStream !== null,
        ...(kept ? { onReadAgain: (moduleId: string) => readModule(moduleId) } : {}),
      }),
    [cards, view, actions, board, liveStream, kept, readModule],
  );
  // A card about a module on the board is drawn right after that module (screen 12); a change on
  // Meta stays in the proposals, where it goes through Ejecutar.
  const cells = useMemo<CallCanvasCell[]>(
    () =>
      liveStream
        ? cardsInSection(cards ?? []).flatMap((card) =>
            card.aboutModuleId && card.target.kind !== 'platform_change'
              ? [
                  {
                    cardId: card.id,
                    moduleId: card.aboutModuleId,
                    node: (
                      <div className="h-full min-h-0 overflow-y-auto" data-testid="call-cell">
                        <CallCardView card={card} view={view} actions={actions} />
                      </div>
                    ),
                  },
                ]
              : [],
          )
        : [],
    [liveStream, cards, view, actions],
  );
  const marks = useCallback<CallModuleMarks>((moduleId) => marksMap.get(moduleId) ?? null, [marksMap]);

  const isCallBoard = liveStream !== null || kept !== null;
  const sharing = mineStream !== null && snapshot.phase !== 'closed';
  const sharer = cardsData?.sharer ?? null;
  const banner =
    liveStream && (sharing || phone || sharer) ? (
      <CallBanner
        copy={copy}
        startedAt={liveStream.startedAt}
        sharing={sharing}
        sharerName={sharer?.name ?? null}
        tab={snapshot.tab}
        mic={snapshot.mic}
        levels={snapshot.levels}
        onlyYou={sharing ? snapshot.onlyYou : null}
        micOnly={snapshot.micOnly}
        stopping={snapshot.phase === 'ending'}
        phone={phone}
        {...(sharing && (cardsData?.you.canStop ?? true)
          ? {
              onStop: () => void session.stop(),
              onChooseTab: () => void session.chooseTabAgain(),
              onMicOnly: () => session.continueMicOnly(),
            }
          : {})}
      />
    ) : null;

  const waiting = (cards ?? []).filter((card) => card.status === 'proposed').length;
  const approveAllCount = callCardsForApproveAll(cards ?? []).length;
  const lede = isCallBoard ? (
    <div className={banner && !phone ? 'pt-12' : undefined}>
      {phone && banner ? <div className="mb-4">{banner}</div> : null}
      <WithRefreshRole brandId={brandId} kept={kept !== null}>
        {(canRefresh) => (
          <CallBoardLede
            copy={copy}
            name={kept?.name ?? props.canvasName ?? liveStream?.title ?? ''}
            live={liveStream ? { title: liveStream.title, startedAt: liveStream.startedAt } : null}
            board={kept}
            viewers={cardsData?.viewers ?? []}
            leftover={board?.leftover ?? []}
            progress={board?.progress ?? null}
            refreshing={refresh.isPending}
            canRefresh={canRefresh}
            onRefresh={() => refresh.mutate(undefined)}
            waiting={waiting}
            approveAll={view.canApproveBoard ? approveAllCount : 0}
            onApproveAll={actions.approveAll}
            phone={phone}
          />
        )}
      </WithRefreshRole>
    </div>
  ) : null;
  const after = (beside: ReadonlySet<string>) => (
    <div className="flex min-w-0 flex-col gap-8">
      {kept && board ? <KeptNotes board={board.board} copy={copy} live={liveStream !== null} /> : null}
      {liveStream ? (
        <CallProposals
          cards={cards ?? []}
          view={view}
          actions={actions}
          emptyHint={!kept}
          approveAllHere={!(kept && liveStream) || phone}
          beside={beside}
        />
      ) : null}
    </div>
  );

  const closed = mineStream && snapshot.phase === 'closed' ? snapshot.closed : null;
  const transcript = useCallTranscript(brandId, closed?.call ? closed.stream.id : null);
  const decide = async (decision: CallCloseDecision) => {
    setCloseProblem(null);
    try {
      if (decision.tasks.length > 0) await close.tasks.mutateAsync({ tasks: decision.tasks });
      await close.keep.mutateAsync(
        decision.board.action === 'keep'
          ? { brandId, action: 'keep', name: decision.board.name }
          : { brandId, action: 'archive' },
      );
      session.reset();
      if (decision.board.action === 'archive') props.onOpenCanvas(null);
    } catch {
      setCloseProblem(copy.closeFailed);
    }
  };

  return (
    <CallCanvasProvider
      slots={isCallBoard ? { lede, after, cells } : null}
      marks={isCallBoard ? marks : null}
    >
      {banner && !phone && sharing ? (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-4" data-testid="call-banner-host">
          <div className="pointer-events-auto">{banner}</div>
        </div>
      ) : null}
      {banner && !phone && !sharing ? (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-4" data-testid="call-banner-host">
          <div className="pointer-events-auto w-[420px] max-w-full">{banner}</div>
        </div>
      ) : null}
      {props.children}
      {closed ? (
        <CallCloseDialog
          copy={copy}
          open
          closed={closed}
          boardName={kept?.name ?? closed.stream.title}
          people={[...(sharer ? [sharer] : []), ...(cardsData?.viewers ?? [])]}
          saving={close.tasks.isPending || close.keep.isPending}
          problem={closeProblem}
          onDecide={(decision) => void decide(decision)}
          onNotNow={() => session.reset()}
          onRetryRead={(card) => void actionsApi.press.mutateAsync({ button: 'retry', card }).catch(() => undefined)}
          transcript={{ data: transcript.data, isError: transcript.isError }}
        />
      ) : null}
    </CallCanvasProvider>
  );
}
