'use client';

// board (V2) — columns of cards: a campaign board, a handoff plan, a week of organic work. On a
// wide module the columns sit side by side (scrolling inside the module, never the page); on a
// narrow one each column stacks with its first cards; at S each column is one line with its count.
// A card carries its title, a short body, who owns it and when it is due, a badge, up to three
// figures and an action.

import type { BoardData, LiveBoardCard, LiveSelectionElement } from '@continuum/contracts';
import { SelectableMark } from '@/components/live/ask';
import { cn } from '@/lib/utils';
import { LiveEmpty } from '../../states';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { formatLiveDate } from '../format';
import {
  ActionButton,
  ArchetypeRoot,
  FigureValue,
  MoreLine,
  ToneBadge,
  ToneDot,
} from '../primitives';
import type { ArchetypeSize, ArchetypeViewProps } from '../types';

const CARDS_BY_SIZE: Record<ArchetypeSize, number> = { S: 0, M: 2, L: 4, XL: 6 };

function cardElement(card: LiveBoardCard): LiveSelectionElement {
  const first = card.figures?.find((figure) => figure.value != null);
  return {
    kind: 'card',
    label: card.title,
    key: card.id,
    ...(first?.value == null ? {} : { value: first.value, unit: first.currency ?? first.unit }),
  };
}

function BoardCard({
  card,
  module,
  dense,
}: {
  card: LiveBoardCard;
  module: ArchetypeViewProps<'board'>['module'];
  dense: boolean;
}) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const meta = [card.owner, card.due ? `${copy.due} ${formatLiveDate(card.due, locale)}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <SelectableMark
      as="article"
      className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-background p-2.5"
      data-card={card.id}
      element={cardElement(card)}
      module={module}
    >
      <div className="flex min-w-0 items-start gap-2">
        {card.tone ? <ToneDot className="mt-1.5" tone={card.tone} /> : null}
        <h4 className="min-w-0 flex-1 font-medium text-sm leading-snug">{card.title}</h4>
        {card.badge ? <ToneBadge badge={card.badge} className="shrink-0" /> : null}
      </div>
      {card.body && !dense ? (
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
      {card.action && !dense ? (
        <ActionButton action={card.action} className="self-start" module={module} variant="ghost" />
      ) : null}
    </SelectableMark>
  );
}

export function BoardView({ module, data, size }: ArchetypeViewProps<'board'>) {
  const copy = useArchetypeCopy();
  const limit = CARDS_BY_SIZE[size];
  const total = (column: BoardData['columns'][number]) => column.cards.length + (column.more ?? 0);
  if (size === 'S') {
    return (
      <ArchetypeRoot archetype="board" size={size}>
        <ul className="flex flex-col gap-1.5" data-layout="summary">
          {data.columns.map((column) => {
            // The column's lead figure: the first card that carries one.
            const lead = column.cards
              .flatMap((card) => card.figures ?? [])
              .find((figure) => figure.value != null);
            return (
              <li
                className="flex min-w-0 items-center gap-2"
                data-column={column.key}
                key={column.key}
              >
                {column.tone ? <ToneDot tone={column.tone} /> : null}
                <span className="min-w-0 flex-1 truncate">{column.label}</span>
                {lead ? <FigureValue className="text-xs" compact figure={lead} /> : null}
                <span className="text-muted-foreground text-xs tabular-nums">{total(column)}</span>
              </li>
            );
          })}
        </ul>
      </ArchetypeRoot>
    );
  }
  const wide = size === 'L' || size === 'XL';
  return (
    <ArchetypeRoot archetype="board" size={size}>
      <div
        className={cn(
          wide
            ? 'grid auto-cols-[minmax(13rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-1'
            : 'flex flex-col gap-3',
        )}
        data-layout={wide ? 'columns' : 'stacked'}
      >
        {data.columns.map((column) => (
          <section
            aria-label={column.label}
            className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted/40 p-2"
            data-column={column.key}
            key={column.key}
          >
            <header className="flex min-w-0 items-center gap-2 px-0.5">
              {column.tone ? <ToneDot tone={column.tone} /> : null}
              <h3 className="min-w-0 flex-1 truncate font-medium text-xs">{column.label}</h3>
              <span className="text-muted-foreground text-xs tabular-nums">{total(column)}</span>
            </header>
            {column.cards.length === 0 ? (
              <LiveEmpty className="px-0.5" inline message={copy.emptyColumn} />
            ) : null}
            {column.cards.slice(0, limit).map((card) => (
              <BoardCard card={card} dense={!wide} key={card.id} module={module} />
            ))}
            <MoreLine
              className="px-0.5"
              count={total(column) - Math.min(column.cards.length, limit)}
            />
          </section>
        ))}
      </div>
    </ArchetypeRoot>
  );
}
