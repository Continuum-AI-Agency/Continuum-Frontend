'use client';

// table — dense rows the person can sort by any column. Figures sort by value (not measured last,
// whichever the direction), dates by time, badges and text by their words. The read's own order is
// the default. A narrow container (the rail beside an open chat) never clips a column: headers wrap,
// prose takes less room, and the trailing columns step out as the table narrows (the first ones
// name the row, the rest add to it). Anything still too wide scrolls sideways inside the module,
// never the page.

import type { LiveModule, LiveTableCell, LiveTableColumn, TableData } from '@continuum/contracts';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { tableRowElement, useSelectable } from '@/components/live/ask';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { formatLiveDate } from '../format';
import {
  ActionButton,
  ArchetypeRoot,
  EntityLabel,
  FigureValue,
  MoreLine,
  ToneBadge,
} from '../primitives';
import type { ArchetypeSize, ArchetypeViewProps } from '../types';

const TABLE_ROWS: Record<ArchetypeSize, number> = { S: 4, M: 6, L: 10, XL: 20 };

/**
 * Which columns a narrow table keeps, by position: two always, a third from 14rem, a fourth from
 * 18rem (the rail beside an open chat sits just under it), a fifth from 24rem, the rest from 28rem.
 * A header and its cells hide together.
 */
/** The fit of a column in a table that may end with an action column: the action takes a column's
 *  room, so the trailing data columns step out one breakpoint sooner. */
export function tableColumnFitWith(index: number, hasActions: boolean): string | undefined {
  return tableColumnFit(hasActions && index >= 2 ? index + 1 : index);
}

export function tableColumnFit(index: number): string | undefined {
  // About 7–8rem a column: a card shows the columns it can hold in full and drops the rest
  // (they are a "Ver datos" away) instead of cutting the last one at its edge.
  if (index < 2) return undefined;
  if (index === 2) return '@max-[18rem]/archetype:hidden';
  if (index === 3) return '@max-[29rem]/archetype:hidden';
  if (index === 4) return '@max-[38rem]/archetype:hidden';
  return '@max-[46rem]/archetype:hidden';
}

type Sort = { key: string; direction: 'asc' | 'desc' } | null;
type Row = TableData['rows'][number];

function sortValue(
  cell: LiveTableCell | undefined,
  kind: LiveTableColumn['kind'],
): number | string | null {
  if (!cell) return null;
  switch (kind) {
    case 'figure':
      return cell.figure?.value ?? null;
    case 'date': {
      const time = cell.date ? Date.parse(cell.date) : Number.NaN;
      return Number.isNaN(time) ? null : time;
    }
    case 'badge':
      return cell.badge?.label ?? null;
    case 'entity':
      return cell.entity?.name ?? null;
    default:
      return cell.text ?? null;
  }
}

/** Rows in the chosen order; values that are not there sort last in both directions. */
export function sortTableRows(
  rows: readonly Row[],
  columns: readonly LiveTableColumn[],
  sort: Sort,
  locale: string,
): Row[] {
  if (!sort) return [...rows];
  const column = columns.find((candidate) => candidate.key === sort.key);
  if (!column) return [...rows];
  const sign = sort.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return [...rows].sort((a, b) => {
    const left = sortValue(a.cells[column.key], column.kind);
    const right = sortValue(b.cells[column.key], column.kind);
    if (left === null && right === null) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * sign;
    return collator.compare(String(left), String(right)) * sign;
  });
}

function nextSort(current: Sort, key: string, kind: LiveTableColumn['kind']): Sort {
  const first = kind === 'figure' || kind === 'date' ? 'desc' : 'asc';
  if (!current || current.key !== key) return { key, direction: first };
  if (current.direction === first) return { key, direction: first === 'asc' ? 'desc' : 'asc' };
  return null;
}

function SelectableTableRow({
  module,
  row,
  columns,
  children,
}: {
  module: LiveModule;
  row: Row;
  columns: TableData['columns'];
  children: ReactNode;
}) {
  const selectable = useSelectable({
    module,
    element: tableRowElement(row, columns),
    semantics: 'row',
  });
  return (
    <TableRow data-row-key={row.key} {...selectable}>
      {children}
    </TableRow>
  );
}

function Cell({ cell, column }: { cell: LiveTableCell | undefined; column: LiveTableColumn }) {
  const locale = useArchetypeLocale();
  if (!cell) return null;
  switch (column.kind) {
    case 'figure':
      return cell.figure ? (
        <FigureValue className="font-medium" compact figure={cell.figure} />
      ) : null;
    case 'badge':
      return cell.badge ? <ToneBadge badge={cell.badge} /> : null;
    case 'date':
      return cell.date ? (
        <time dateTime={cell.date} className="tabular-nums">
          {formatLiveDate(cell.date, locale, { withTime: cell.date.length > 10 })}
        </time>
      ) : null;
    case 'entity':
      return cell.entity ? <EntityLabel entity={cell.entity} stacked /> : null;
    default:
      // Prose cells (a decision's "why") hold one line; the whole sentence is the tooltip.
      return cell.text ? (
        <span className="line-clamp-1" data-table-text="" title={cell.text}>
          {cell.text}
        </span>
      ) : null;
  }
}

export function TableView({ module, data, size }: ArchetypeViewProps<'table'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const [sort, setSort] = useState<Sort>(null);
  const [expanded, setExpanded] = useState(false);
  const sorted = useMemo(
    () => sortTableRows(data.rows, data.columns, sort, locale),
    [data, sort, locale],
  );
  const limit = expanded ? sorted.length : TABLE_ROWS[size];
  const shown = sorted.slice(0, limit);
  const hiddenHere = sorted.length - shown.length;
  const hasActions = data.rows.some((row) => row.action);
  return (
    <ArchetypeRoot archetype="table" size={size}>
      {data.rows.length === 0 ? (
        <p className="text-muted-foreground text-xs">{copy.noRows}</p>
      ) : (
        <div className="-mx-1 overflow-x-auto">
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                {data.columns.map((column, index) => {
                  const active = sort?.key === column.key ? sort.direction : null;
                  const Icon =
                    active === 'asc' ? ArrowUp : active === 'desc' ? ArrowDown : ArrowUpDown;
                  return (
                    <TableHead
                      aria-sort={
                        active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none'
                      }
                      className={cn(
                        'h-8 px-1 whitespace-normal',
                        column.align === 'end' && 'text-right',
                        tableColumnFitWith(index, hasActions),
                      )}
                      data-column-index={index}
                      key={column.key}
                    >
                      <button
                        aria-label={copy.sortBy(column.label)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-sm text-left font-medium leading-tight text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
                          active && 'text-foreground',
                          column.align === 'end' && 'flex-row-reverse',
                        )}
                        data-sort-key={column.key}
                        onClick={() =>
                          setSort((current) => nextSort(current, column.key, column.kind))
                        }
                        type="button"
                      >
                        {column.label}
                        <Icon
                          aria-hidden="true"
                          className={cn('size-3', !active && 'opacity-40')}
                        />
                      </button>
                    </TableHead>
                  );
                })}
                {hasActions ? <TableHead className="h-8 px-1" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((row) => (
                <SelectableTableRow columns={data.columns} key={row.key} module={module} row={row}>
                  {data.columns.map((column, index) => (
                    <TableCell
                      className={cn(
                        'max-w-64 px-1 py-1.5 align-top',
                        // Prose wraps to its two-line clamp instead of running off a narrow card.
                        column.kind === 'text' &&
                          'min-w-24 whitespace-normal @sm/archetype:min-w-36',
                        // A name wraps inside its column (two lines at most) instead of pushing
                        // into the next one.
                        column.kind === 'entity' && 'min-w-28 whitespace-normal',
                        column.align === 'end' && 'text-right',
                        tableColumnFitWith(index, hasActions),
                      )}
                      data-column-index={index}
                      key={column.key}
                    >
                      <Cell cell={row.cells[column.key]} column={column} />
                    </TableCell>
                  ))}
                  {hasActions ? (
                    <TableCell className="px-1 py-1 text-right">
                      {row.action ? (
                        <ActionButton action={row.action} module={module} variant="ghost" />
                      ) : null}
                    </TableCell>
                  ) : null}
                </SelectableTableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex items-center gap-3">
        <MoreLine count={hiddenHere + (data.more ?? 0)} />
        {sorted.length > TABLE_ROWS[size] ? (
          <button
            className="text-primary text-xs underline-offset-4 hover:underline"
            onClick={() => setExpanded((open) => !open)}
            type="button"
          >
            {expanded ? copy.showLess : copy.showAll}
          </button>
        ) : null}
      </div>
    </ArchetypeRoot>
  );
}
