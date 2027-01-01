'use client';

// The pieces a tab's index draws with on both screens: a row's icon, its right side and the model
// read from what the page already drew. The desktop menu (TabIndexMenu) and the phone's sheet
// (TabIndexSheet) lay them out each in their own geometry.

import { skipToken, useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { type ReactNode, useMemo } from 'react';
import {
  Activity,
  CalendarCheck,
  Calendar as CalendarIcon,
  ChartArea,
  ChartBar,
  ChartLine,
  ChartPie,
  CirclePlay,
  ClipboardList,
  Columns2,
  Funnel,
  Gauge,
  Hash,
  Hourglass,
  type IconComponent,
  Images,
  Kanban,
  List,
  ListChecks,
  Map as MapIcon,
  MessageSquare,
  Quote,
  Rocket,
  Spinner,
  Table,
  TextAlignStart,
  TriangleAlert,
  Waypoints,
} from '@/components/icons';
import type { LiveToolTab } from '@/components/navigation/toolCatalog';
import { cn } from '@/lib/utils';
import { relativeTimeShort } from '../header/relativeTimeShort';
import { inboxQueryKeys } from '../inbox/keys';
import type { IndexCopy } from './copy';
import {
  buildCanvasIndex,
  buildExecuteIndex,
  type TabIndexIcon,
  type TabIndexModel,
  type TabIndexRow,
} from './model';
import { tabIndexKey, useTabIndexEntry } from './store';

/**
 * The tab an index is for, as its tab draws it. `tools`: the default tab whose «Herramientas» the
 * index ends with (Ahora, a starter panel, Ejecutar); absent for a tab a person made.
 */
export type IndexTab = {
  key: string;
  label: string;
  icon: ReactNode;
  tools?: LiveToolTab | null;
};

const ICONS: Record<TabIndexIcon, IconComponent> = {
  opening: Quote,
  narrative: TextAlignStart,
  metric_hero: Hash,
  kpi_strip: Hash,
  gauge: Gauge,
  timeseries: ChartLine,
  comparison: Columns2,
  ranked_list: ChartBar,
  table: Table,
  breakdown: ChartPie,
  funnel: Funnel,
  feed: List,
  alert: TriangleAlert,
  calendar: CalendarIcon,
  media_grid: Images,
  questionnaire: ClipboardList,
  executable_form: ClipboardList,
  sankey: Waypoints,
  scenario: ChartArea,
  retention: ChartLine,
  bubble_map: MapIcon,
  board: Kanban,
  question: MessageSquare,
  'execute-hero': CirclePlay,
  'execute-acciones': ListChecks,
  'execute-plan': CalendarCheck,
  'execute-falta': Hourglass,
  'execute-lanzamientos': Rocket,
  'execute-funciono': Activity,
};

/** What kind of part a row is, as a glyph. */
export function RowIcon({ icon }: { icon: TabIndexIcon }) {
  const Glyph = ICONS[icon] ?? List;
  return <Glyph aria-hidden />;
}

/**
 * A tab's index, read from what its page published (no request of its own); null until the page
 * has drawn. The recommended actions' "por decidir" is the inbox count the page already holds.
 */
export function useTabIndexModel(brandId: string, tab: string | null): TabIndexModel | null {
  const entry = useTabIndexEntry(tab ? tabIndexKey(brandId, tab) : null);
  const count = useQuery<{ pending?: number }>({
    queryKey: inboxQueryKeys.count(brandId),
    queryFn: skipToken,
  }).data;
  const pending = count?.pending ?? 0;
  return useMemo(() => {
    if (!entry) return null;
    if (entry.execute) return buildExecuteIndex(entry.execute);
    if (!entry.base && !entry.personal) return null;
    return buildCanvasIndex({
      base: entry.base ?? null,
      personal: entry.personal ?? null,
      pendingDecisions: pending,
    });
  }, [entry, pending]);
}

/** "7 partes · 12 preguntas". */
export function modelSummary(model: TabIndexModel, copy: IndexCopy): string {
  const parts = copy.parts(model.parts);
  return model.questions > 0 ? `${parts} · ${copy.questions(model.questions)}` : parts;
}

/** The tone a row's right side is drawn in. */
export function trailTone(row: TabIndexRow, here: boolean): string | undefined {
  if (row.state !== 'ready' || here || row.trail?.kind !== 'count') return undefined;
  if (row.trail.tone === 'hot') return 'font-semibold text-[var(--live-chrome-bad)]';
  if (row.trail.tone === 'accent') return 'font-semibold text-[var(--live-chrome-accent-ink)]';
  return undefined;
}

/** A row's right side: its state when it is not ready, "aquí" when it is in view, else its count. */
export function RowTrail({
  row,
  here,
  copy,
  spinnerClass,
}: {
  row: TabIndexRow;
  here: boolean;
  copy: IndexCopy;
  spinnerClass?: string;
}): ReactNode {
  const locale = useLocale();
  if (row.state === 'loading') {
    return (
      <>
        <Spinner aria-hidden className={cn('animate-spin', spinnerClass)} />
        {copy.loading}
      </>
    );
  }
  if (row.state === 'failed') return copy.failed;
  if (row.state === 'empty') return row.emptyNote ?? copy.empty;
  if (here) return copy.here;
  if (!row.trail) return null;
  if (row.trail.kind === 'time') return relativeTimeShort(row.trail.at, locale);
  return row.trail.unit === 'decide' ? copy.decide(row.trail.value) : String(row.trail.value);
}
