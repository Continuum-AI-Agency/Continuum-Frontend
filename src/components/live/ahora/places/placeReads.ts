// What Ahora's places read from the modules the Backend serves, in the modules' own shapes: the
// month's pace off the pacing table's head row, the best pieces off each grid, the Library pieces
// waiting for review, the tiring ad and what ran overnight. Pure: the places draw what these return.

import {
  type AlertData,
  type FeedData,
  type LiveAction,
  type LiveFigure,
  type LiveLocale,
  type LiveModule,
  type MediaGridData,
  parseArchetypeData,
  type TableData,
} from '@continuum/contracts';
import { formatFigureValue } from '../../archetypes/format';
import { lowerFirst } from './copy';
import { type WaitingMark, waitingMarkOf } from './waitingRows';

export type PacingRead = {
  spent: LiveFigure;
  plan: LiveFigure | null;
  projected: LiveFigure | null;
  /** Spent and the close at this pace, as shares of the plan (0..1.2); null without a plan. */
  spentShare: number | null;
  projectedShare: number | null;
  /** How far the close at this pace lands from the plan (−0.03 = 3% under); null without one. */
  off: number | null;
};

const measured = (figure: LiveFigure | undefined | null): LiveFigure | null =>
  figure && figure.value !== null && Number.isFinite(figure.value) ? figure : null;

/** The pacing table's head row (the brand, or the account): what was spent against the plan. */
export function pacingOf(data: TableData): PacingRead | null {
  const head = data.rows[0];
  if (!head) return null;
  const figure = (key: string) => measured(head.cells[key]?.figure);
  const spent = figure('spent');
  if (!spent) return null;
  const plan = figure('plan');
  const projected = figure('projected');
  const total = plan?.value ?? null;
  const share = (value: number | null | undefined) =>
    total !== null && total > 0 && value != null ? Math.min(1.2, Math.max(0, value / total)) : null;
  return {
    spent,
    plan,
    projected,
    spentShare: share(spent.value),
    projectedShare: share(projected?.value),
    off:
      total !== null && total > 0 && projected?.value != null
        ? (projected.value - total) / total
        : null,
  };
}

/** Days from the brand's day (YYYY-MM-DD) to its month's last day: 0 when it closes today. */
export function daysToMonthEnd(today: string): number {
  const [year, month, day] = today.split('-').map(Number);
  if (!year || !month || !day) return Number.NaN;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return last - day;
}

export type BestTile = {
  id: string;
  thumbnailUrl: string | null;
  caption: string;
  video: boolean;
  /** Its ranked figure, short («12.4 mil»). */
  badge: string | null;
  href: string | null;
  action: LiveAction | null;
};

export type BestRead = {
  /** What the grid is ranked on, lower case («clases de prueba», «alcance»). */
  label: string | null;
  /** The window, when the grid says it («7 días»). */
  window: string | null;
  tiles: BestTile[];
};

const WINDOW = /(\d+)\s*(d[ií]as|days)/i;

/** A best-pieces grid: its first three, each with its ranked figure. */
export function bestOf(data: MediaGridData, locale: LiveLocale, shown = 3): BestRead | null {
  const items = data.items.slice(0, shown);
  if (items.length === 0) return null;
  const first = items[0]?.figures?.[0];
  const window = data.orderedBy ? WINDOW.exec(data.orderedBy) : null;
  return {
    label: first ? lowerFirst(first.label) : null,
    window: window ? `${window[1]} ${locale === 'es' ? 'días' : 'days'}` : null,
    tiles: items.map((item) => {
      const figure = measured(item.figures?.[0]);
      const value = figure ? formatFigureValue(figure, locale, { compact: true }) : null;
      // The item's own mark («Nuevo 1.º») follows its figure on the corner.
      const mark = item.badge ? lowerFirst(item.badge.label) : null;
      return {
        id: item.id,
        thumbnailUrl: item.thumbnailUrl,
        caption: item.caption ?? item.entity?.name ?? '',
        video: item.kind === 'video',
        badge: value && mark ? `${value} · ${mark}` : (value ?? mark),
        href: item.mediaUrl ?? null,
        action: item.action ?? null,
      };
    }),
  };
}

export type StudioPiece = { key: string; name: string; video: boolean };

/** The Library pieces waiting for review, by name. */
export function studioOf(data: TableData): { pieces: StudioPiece[] } {
  return {
    pieces: data.rows.flatMap((row) => {
      const name = row.cells.asset?.text;
      if (!name) return [];
      return [{ key: row.key, name, video: row.cells.kind?.badge?.label === 'video' }];
    }),
  };
}

export type FadingRead = {
  name: string;
  figures: LiveFigure[];
  body: string | null;
  actions: LiveAction[];
  /** An ad is tiring and still spending (not only «nothing is»). */
  tiring: boolean;
};

/** The tiring ad: its name, what was seen, the reason, the buttons. */
export function fadingOf(data: AlertData): FadingRead {
  return {
    name: data.entity?.name ?? data.headline,
    figures: [data.observed, data.threshold].flatMap((figure) => measured(figure) ?? []),
    body: data.body ?? null,
    actions: data.actions ?? [],
    tiring: data.severity !== 'info' && data.entity !== undefined,
  };
}

// ── off a module: what a place draws, or null when it has nothing (the slot then draws as before) ──

export type OvernightItem = {
  id: string;
  /** Its time in the brand's day («02:00»). */
  time: string;
  title: string;
  body: string | null;
  actor: string | null;
  mark: WaitingMark;
};

const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * What ran on its own last night, as the plan counts it (contracts now/signals.ts M3): between
 * 22:00 the day before and 07:00 today in the brand's time zone, oldest first.
 */
export function overnightOf(data: FeedData, today: string, timeZone: string): OvernightItem[] {
  const yesterday = dayBefore(today);
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return data.items
    .flatMap((item) => {
      const at = Date.parse(item.at ?? '');
      if (Number.isNaN(at)) return [];
      const parts = format.formatToParts(at);
      const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
      const day = `${part('year')}-${part('month')}-${part('day')}`;
      const hour = Number(part('hour'));
      const night = (day === yesterday && hour >= 22) || (day === today && hour < 7);
      if (!night) return [];
      return [
        {
          at,
          item: {
            id: item.id,
            time: `${part('hour')}:${part('minute')}`,
            title: item.title,
            body: item.body ?? null,
            actor: item.actor ?? null,
            mark: waitingMarkOf(item.entity?.platform ?? null),
          } satisfies OvernightItem,
        },
      ];
    })
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

function dataOf<A extends 'table' | 'alert' | 'media_grid' | 'feed'>(
  module: LiveModule,
  archetype: A,
) {
  if (module.envelope.status !== 'ready') return null;
  const parsed = parseArchetypeData(archetype, module.envelope.data);
  return parsed.ok ? parsed.data : null;
}

export function pacingOfModule(module: LiveModule): PacingRead | null {
  const data = dataOf(module, 'table');
  return data ? pacingOf(data as TableData) : null;
}

export function fadingOfModule(module: LiveModule): FadingRead | null {
  const data = dataOf(module, 'alert');
  const read = data ? fadingOf(data as AlertData) : null;
  return read?.tiring ? read : null;
}

export function studioOfModule(
  module: LiveModule,
): { pieces: StudioPiece[]; review: LiveAction | null } | null {
  const data = dataOf(module, 'table') as TableData | null;
  if (!data) return null;
  const { pieces } = studioOf(data);
  return pieces.length > 0 ? { pieces, review: data.rows[0]?.action ?? null } : null;
}

export function bestOfModule(module: LiveModule, locale: LiveLocale): BestRead | null {
  const data = dataOf(module, 'media_grid');
  return data ? bestOf(data as MediaGridData, locale) : null;
}

export function overnightOfModule(
  module: LiveModule,
  today: string | null,
  timeZone: string | null,
): OvernightItem[] | null {
  const data = dataOf(module, 'feed') as FeedData | null;
  if (!data || !today || !timeZone) return null;
  const night = overnightOf(data, today, timeZone);
  return night.length > 0 ? night : null;
}
