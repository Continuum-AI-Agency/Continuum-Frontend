'use client';

// The campaign goal, drawn from the `campaign-board` module: a column per stage (brief, pieces,
// approvals, launch) and a card per document, open request and the launch, each with the state the
// goal really holds it in.
//
// Nothing here writes to a goal or an account. "Approve" on a document in review and "Launch" on
// the launch card each PROPOSE: the move lands in the inbox as an Action, the card shows
// "Proposed", and it runs only when someone approves it there. A module that is not ready (missing,
// unavailable) is drawn by the generic archetype body.

import {
  type BoardData,
  boardDataSchema,
  type LiveBoardCard,
  type LiveModule,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';
import { useCallback, useMemo, useState } from 'react';
import { CheckCheck, Inbox, Rocket } from '@/components/icons';
import { ArchetypeBody } from '@/components/live/archetypes/ArchetypeBody';
import { formatLiveDate } from '@/components/live/archetypes/format';
import { FigureValue, ToneBadge, ToneDot } from '@/components/live/archetypes/primitives';
import { openInbox } from '@/components/live/organic/api';
import { Button } from '@/components/ui/button';
import { useToastContext } from '@/components/ui/ToastProvider';
import { cn } from '@/lib/utils';
import { refusalCodeOf, useProposeBoardMove } from './api';
import { LIVE_BOARD_CARD_LEVEL, type LiveBoardStage } from './contracts';
import { boardLocaleOf, useBoardCopy } from './copy';

const LAUNCH_PREFIX = 'launch:';

type Column = BoardData['columns'][number];

type CardProps = {
  card: LiveBoardCard;
  stage: string;
  proposed: boolean;
  busy: boolean;
  onApprove: (card: LiveBoardCard) => void;
  onLaunch: (card: LiveBoardCard) => void;
};

function BoardCardView({ card, stage, proposed, busy, onApprove, onLaunch }: CardProps) {
  const copy = useBoardCopy();
  const locale = boardLocaleOf(useLocale());
  const level = card.entity?.level;
  const canApprove = stage === 'approvals' && level === LIVE_BOARD_CARD_LEVEL.artifact;
  const canLaunch = level === LIVE_BOARD_CARD_LEVEL.launch;
  const meta = [card.owner, card.due ? formatLiveDate(card.due, locale) : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <article
      className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-background p-2.5"
      data-card={card.id}
      data-level={level}
      data-proposed={proposed ? 'true' : undefined}
    >
      <div className="flex min-w-0 items-start gap-2">
        {card.tone ? <ToneDot className="mt-1.5" tone={card.tone} /> : null}
        <h4 className="min-w-0 flex-1 font-medium text-sm leading-snug">{card.title}</h4>
        {proposed ? (
          <ToneBadge badge={{ label: copy.proposed, tone: 'info' }} className="shrink-0" />
        ) : card.badge ? (
          <ToneBadge badge={card.badge} className="shrink-0" />
        ) : null}
      </div>
      {card.body ? (
        <p className="line-clamp-2 text-muted-foreground text-xs leading-snug">{card.body}</p>
      ) : null}
      {card.figures && card.figures.length > 0 ? (
        <dl className="flex flex-wrap gap-x-3 gap-y-0.5">
          {card.figures.map((figure) => (
            <div className="flex min-w-0 items-baseline gap-1" key={figure.label}>
              <dt className="truncate text-muted-foreground text-xs">{figure.label}</dt>
              <dd>
                <FigureValue className="text-xs" compact figure={figure} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {meta ? <p className="truncate text-muted-foreground text-xs">{meta}</p> : null}
      {canApprove ? (
        <Button
          aria-label={copy.approveAria(card.title)}
          className="self-start"
          data-testid="approve-piece"
          disabled={busy || proposed}
          onClick={() => onApprove(card)}
          size="xs"
          type="button"
          variant="outline"
        >
          <CheckCheck aria-hidden="true" />
          {copy.approve}
        </Button>
      ) : null}
      {canLaunch ? (
        <Button
          aria-label={copy.launchAria}
          className="self-start"
          data-testid="launch-campaign"
          disabled={busy || proposed}
          onClick={() => onLaunch(card)}
          size="xs"
          type="button"
          variant="default"
        >
          <Rocket aria-hidden="true" />
          {copy.launch}
        </Button>
      ) : null}
    </article>
  );
}

function StageColumn({
  column,
  ...rest
}: { column: Column } & Omit<CardProps, 'card' | 'stage' | 'proposed'> & {
    pending: ReadonlySet<string>;
  }) {
  const copy = useBoardCopy();
  const { pending, ...handlers } = rest;
  return (
    <section
      aria-label={column.label}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg bg-muted/40 p-2',
        column.tone === 'warning' && 'ring-1 ring-warning/30',
      )}
      data-stage={column.key}
    >
      <header className="flex min-w-0 items-center gap-2 px-0.5">
        <h3 className="min-w-0 flex-1 truncate font-medium text-xs">{column.label}</h3>
        <span className="text-muted-foreground text-xs tabular-nums">
          {column.cards.length + (column.more ?? 0)}
        </span>
      </header>
      {column.cards.length === 0 ? (
        <p className="px-0.5 text-muted-foreground text-xs">{copy.columnEmpty}</p>
      ) : null}
      {column.cards.map((card) => (
        <BoardCardView
          card={card}
          key={card.id}
          proposed={pending.has(card.id)}
          stage={column.key}
          {...handlers}
        />
      ))}
      {column.more ? <p className="px-0.5 text-muted-foreground text-xs">+{column.more}</p> : null}
    </section>
  );
}

export type CampaignBoardProps = { module: LiveModule };

export function CampaignBoard({ module }: CampaignBoardProps) {
  const parsed = useMemo(
    () =>
      module.envelope.status === 'ready' ? boardDataSchema.safeParse(module.envelope.data) : null,
    [module.envelope],
  );
  if (!parsed?.success) return <ArchetypeBody module={module} />;
  return <CampaignBoardBody data={parsed.data} module={module} />;
}

/** The goal the board draws, from its launch card (`launch:<goalId>`), which every board carries. */
const goalIdOf = (data: BoardData): string | null => {
  const launch = data.columns
    .flatMap((column) => column.cards)
    .find((card) => card.entity?.level === LIVE_BOARD_CARD_LEVEL.launch);
  return launch?.id.startsWith(LAUNCH_PREFIX) ? launch.id.slice(LAUNCH_PREFIX.length) : null;
};

function CampaignBoardBody({ module, data }: { module: LiveModule; data: BoardData }) {
  const copy = useBoardCopy();
  const toast = useToastContext();
  const propose = useProposeBoardMove(module.brandId);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const goalId = goalIdOf(data);

  const file = useCallback(
    (card: LiveBoardCard, to: LiveBoardStage, body: string) => {
      if (!goalId) return;
      propose.mutate(
        { goalId, cardId: card.id, to },
        {
          onSuccess: () => {
            setPending((current) => new Set(current).add(card.id));
            toast?.show({
              title: copy.filed,
              description: body,
              variant: 'success',
              action: { label: copy.openInbox, onClick: openInbox },
            });
          },
          onError: (error) => {
            const code = refusalCodeOf(error);
            toast?.show({
              title: copy.failed,
              description: (code && copy.errors[code]) || copy.fallbackError,
              variant: 'error',
            });
          },
        },
      );
    },
    [copy, goalId, propose, toast],
  );

  return (
    <div
      className="flex min-w-0 flex-col gap-3"
      data-goal={goalId ?? undefined}
      data-testid="campaign-board"
    >
      <section
        aria-label={copy.boardAria}
        className="grid auto-cols-[minmax(12rem,1fr)] grid-flow-col gap-2 overflow-x-auto pb-1"
        data-testid="board-grid"
      >
        {data.columns.map((column) => (
          <StageColumn
            busy={propose.isPending}
            column={column}
            key={column.key}
            onApprove={(card) => file(card, 'launch', copy.filedApprove)}
            onLaunch={(card) => file(card, 'launch', copy.filedLaunch)}
            pending={pending}
          />
        ))}
      </section>
      {pending.size > 0 ? (
        <Button className="self-start" onClick={openInbox} size="xs" type="button" variant="ghost">
          <Inbox aria-hidden="true" />
          {copy.openInbox}
        </Button>
      ) : null}
    </div>
  );
}
