'use client';

// One piece of the week: its media thumbnail, the caption excerpt, where and when it goes out, and
// whether it can publish (the badge, with what blocks it in words). A draft the planner can move
// is draggable by the whole card and also by a menu ("Mover a…"), so moving a piece never needs a
// pointer. Nothing here writes: a move is proposed to the inbox by the calendar.

import type { LiveModule } from '@continuum/contracts';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, ImageOff, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { ActionButton, ToneBadge, ToneDot } from '@/components/live/archetypes/primitives';
import { SelectableMark } from '@/components/live/ask';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useOrganicCopy } from './copy';
import type { DisplayDay, DisplayPiece } from './model';

type PieceCardProps = {
  module: LiveModule;
  piece: DisplayPiece;
  /** The label of the day the piece sits on (a pending move names it). */
  dayLabel: string;
  /** The days this piece could move to (the ones that take a drop, except its own). */
  destinations: DisplayDay[];
  onMove: (draftId: string, dayKey: string) => void;
  disabled?: boolean;
};

function Thumbnail({ url, title }: { url: string | undefined; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <div
        aria-hidden="true"
        className="flex size-14 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
        data-thumbnail="none"
      >
        <ImageOff className="size-4" />
      </div>
    );
  }
  return (
    <img
      alt={title}
      className="size-14 shrink-0 rounded-md bg-muted object-cover"
      data-thumbnail="image"
      decoding="async"
      loading="lazy"
      onError={() => setFailed(true)}
      src={url}
    />
  );
}

export function PieceCard({
  module,
  piece,
  dayLabel,
  destinations,
  onMove,
  disabled = false,
}: PieceCardProps) {
  const copy = useOrganicCopy();
  const { card, kind, readiness, movedFrom } = piece;
  const movable = kind === 'movable' && !disabled;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: card.id,
    disabled: !movable,
  });
  const style = transform ? { transform: CSS.Translate.toString(transform) } : undefined;
  const pending = movedFrom !== undefined;

  return (
    <div ref={setNodeRef} style={style}>
      <SelectableMark
        as="article"
        className={cn(
          'group/piece flex min-w-0 flex-col gap-1.5 rounded-lg border bg-background p-2 text-left',
          kind === 'suggestion' && 'border-dashed bg-muted/30',
          pending && 'border-primary/50 bg-primary/5',
          isDragging && 'z-20 opacity-80 shadow-lg ring-2 ring-primary/40',
        )}
        data-card={card.id}
        data-kind={kind}
        data-pending-move={pending ? 'true' : undefined}
        data-readiness={readiness ?? undefined}
        element={{ kind: 'card', label: card.title, key: card.id }}
        module={module}
      >
        <div className="flex min-w-0 items-start gap-2">
          {kind !== 'suggestion' ? <Thumbnail title={card.title} url={card.thumbnailUrl} /> : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 items-start gap-1.5">
              {card.tone && kind === 'suggestion' ? (
                <ToneDot className="mt-1.5" tone={card.tone} />
              ) : null}
              <h4 className="line-clamp-2 min-w-0 flex-1 font-medium text-xs leading-snug">
                {card.title}
              </h4>
              {movable ? (
                <button
                  aria-label={copy.dragHandle(card.title)}
                  className="-mr-1 shrink-0 cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing"
                  data-drag-handle={card.id}
                  type="button"
                  {...attributes}
                  {...listeners}
                >
                  <GripVertical aria-hidden="true" className="size-3.5" />
                </button>
              ) : null}
            </div>
            {card.owner ? (
              <p className="truncate text-muted-foreground text-xs">{card.owner}</p>
            ) : null}
          </div>
        </div>

        {card.badge ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <ToneBadge badge={card.badge} />
            {pending ? (
              <Badge
                aria-label={copy.pendingMoveAria(dayLabel)}
                data-testid="pending-move"
                variant="violet"
              >
                {copy.pendingMove}
              </Badge>
            ) : null}
          </div>
        ) : null}

        {readiness && readiness !== 'unchecked' ? (
          <p className="sr-only" data-testid="readiness-sentence">
            {copy.readiness[readiness]}
          </p>
        ) : null}
        {card.body ? (
          <p
            className={cn(
              'line-clamp-3 text-muted-foreground text-xs leading-snug',
              readiness === 'blocked' && 'text-amber-800 dark:text-amber-300',
            )}
          >
            {card.body}
          </p>
        ) : null}
        {card.figures && card.figures.length > 0 ? (
          <p className="text-muted-foreground text-xs tabular-nums">
            {card.figures
              .filter((figure) => figure.value != null)
              .map(
                (figure) =>
                  `${figure.label} ${figure.value}${figure.note ? ` ${figure.note}` : ''}`,
              )
              .join(' · ')}
          </p>
        ) : null}

        <div className="flex items-center gap-1 empty:hidden">
          {card.action && kind !== 'movable' ? (
            <ActionButton
              action={card.action}
              className="self-start"
              module={module}
              variant="ghost"
            />
          ) : null}
          {movable && destinations.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label={`${copy.moveTo} ${card.title}`}
                    data-testid="move-menu"
                    size="xs"
                    type="button"
                    variant="ghost"
                  />
                }
              >
                <MoreHorizontal aria-hidden="true" />
                {copy.moveTo}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {destinations.map((day) => (
                  <DropdownMenuItem
                    data-move-to={day.key}
                    key={day.key}
                    onClick={() => onMove(card.id, day.key)}
                  >
                    {copy.moveToDay(day.label)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </SelectableMark>
    </div>
  );
}
