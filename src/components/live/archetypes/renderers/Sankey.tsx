'use client';

// sankey (V2, F17) — where the money went: budget → platform → campaign → result, one band per
// flow, its width the amount. The diagram is drawn by recharts' Sankey from the measured flows
// only: a flow with no measured amount, a flow to an unknown node, or one that would close a loop
// is listed but never drawn (a band has to stand for a real amount). Under the diagram every flow
// is written out — from, to, amount and why — largest first; that list is what a small module and
// a screen reader read.

import type {
  LiveSankeyFlow,
  LiveSankeyNode,
  LiveSelectionElement,
  SankeyData,
} from '@continuum/contracts';
import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { Sankey } from 'recharts';
import { SelectableRow } from '@/components/live/ask';
import { type ChartConfig, ChartContainer } from '@/components/ui/chart';
import { cn } from '@/lib/utils';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { formatFigureValue } from '../format';
import { ArchetypeRoot, Caption, FigureValue, MoreLine, seriesColor } from '../primitives';
import { type ArchetypeSize, type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

const CHART_HEIGHT: Record<ArchetypeSize, string> = { S: 'h-0', M: 'h-44', L: 'h-64', XL: 'h-72' };

const KIND_SLOT: Record<LiveSankeyNode['kind'], number> = {
  budget: 0,
  platform: 1,
  campaign: 2,
  adset: 2,
  ad: 3,
  result: 4,
  unspent: 4,
  other: 3,
};

export type SankeyGraph = {
  nodes: { name: string; key: string; kind: LiveSankeyNode['kind'] }[];
  links: { source: number; target: number; value: number; key: string }[];
};

/** The measured, acyclic part of the payload, in recharts' index form. */
export function sankeyGraph(data: SankeyData): SankeyGraph {
  const index = new Map(data.nodes.map((node, position) => [node.key, position]));
  const adjacency = new Map<number, Set<number>>();
  const reaches = (from: number, to: number): boolean => {
    const stack = [from];
    const seen = new Set<number>();
    while (stack.length) {
      const current = stack.pop() as number;
      if (current === to) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const next of adjacency.get(current) ?? []) stack.push(next);
    }
    return false;
  };
  const links: SankeyGraph['links'] = [];
  for (const flow of data.flows) {
    const source = index.get(flow.from);
    const target = index.get(flow.to);
    const value = flow.amount.value;
    if (source === undefined || target === undefined || source === target) continue;
    if (value == null || !Number.isFinite(value) || value <= 0) continue;
    if (reaches(target, source)) continue;
    adjacency.set(source, new Set([...(adjacency.get(source) ?? []), target]));
    links.push({ source, target, value, key: flow.key });
  }
  return {
    nodes: data.nodes.map((node) => ({ name: node.label, key: node.key, kind: node.kind })),
    links,
  };
}

type NodeShapeProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  index?: number;
  payload?: { name?: string; kind?: LiveSankeyNode['kind']; sourceLinks?: readonly unknown[] };
};

type LinkShapeProps = {
  sourceX?: number;
  targetX?: number;
  sourceY?: number;
  targetY?: number;
  sourceControlX?: number;
  targetControlX?: number;
  linkWidth?: number;
  index?: number;
};

export function SankeyView({ module, data, size }: ArchetypeViewProps<'sankey'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const graph = useMemo(() => sankeyGraph(data), [data]);
  const labelOf = useMemo(
    () => new Map(data.nodes.map((node) => [node.key, node.label])),
    [data.nodes],
  );
  const flowByKey = useMemo(
    () => new Map(data.flows.map((flow) => [flow.key, flow])),
    [data.flows],
  );
  const ordered = useMemo(
    () =>
      [...data.flows].sort((a, b) => {
        if (a.key === data.highlightKey) return -1;
        if (b.key === data.highlightKey) return 1;
        return (b.amount.value ?? -1) - (a.amount.value ?? -1);
      }),
    [data.flows, data.highlightKey],
  );
  const shown = ordered.slice(0, ROWS_BY_SIZE[size]);
  const drawChart = size !== 'S' && graph.links.length > 0;
  const config = { flow: { label: copy.flows, color: seriesColor(0) } } satisfies ChartConfig;

  const flowElement = (flow: LiveSankeyFlow): LiveSelectionElement => ({
    kind: 'segment',
    label: `${labelOf.get(flow.from) ?? flow.from} → ${labelOf.get(flow.to) ?? flow.to}`,
    key: flow.key,
    ...(flow.amount.value == null
      ? {}
      : { value: flow.amount.value, unit: flow.amount.currency ?? flow.amount.unit }),
  });

  const renderNode = ({ x = 0, y = 0, width = 0, height = 0, payload }: NodeShapeProps) => {
    const kind = payload?.kind ?? 'other';
    // A node money leaves labels to its right; a sink (the last column) to its left.
    const right = (payload?.sourceLinks?.length ?? 0) > 0;
    return (
      <g data-sankey-node={kind}>
        <rect
          fill={seriesColor(KIND_SLOT[kind])}
          height={Math.max(height, 1)}
          rx={1.5}
          width={width}
          x={x}
          y={y}
        />
        {size !== 'M' || height > 12 ? (
          <text
            className="fill-foreground text-[11px]"
            dominantBaseline="middle"
            textAnchor={right ? 'start' : 'end'}
            x={right ? x + width + 6 : x - 6}
            y={y + height / 2}
          >
            {payload?.name}
          </text>
        ) : null}
      </g>
    );
  };

  const renderLink = ({
    sourceX = 0,
    targetX = 0,
    sourceY = 0,
    targetY = 0,
    sourceControlX = 0,
    targetControlX = 0,
    linkWidth = 0,
    index = 0,
  }: LinkShapeProps) => {
    const link = graph.links[index];
    const flow = link ? flowByKey.get(link.key) : undefined;
    const highlighted = flow?.key === data.highlightKey;
    return (
      <path
        d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
        data-sankey-link={flow?.key}
        fill="none"
        stroke={seriesColor(0)}
        strokeOpacity={highlighted ? 0.55 : 0.25}
        strokeWidth={Math.max(linkWidth, 1)}
      >
        {flow ? (
          <title>
            {`${labelOf.get(flow.from)} → ${labelOf.get(flow.to)}: ${formatFigureValue(flow.amount, locale)}${flow.reason ? ` — ${flow.reason}` : ''}`}
          </title>
        ) : null}
      </path>
    );
  };

  return (
    <ArchetypeRoot archetype="sankey" size={size}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
        <Caption>{data.window ?? copy.flows}</Caption>
        {data.total ? (
          <span className="inline-flex items-baseline gap-1.5 text-xs">
            <span className="text-muted-foreground">{data.total.label}</span>
            <FigureValue figure={data.total} />
          </span>
        ) : null}
      </div>
      {drawChart ? (
        <ChartContainer
          aria-hidden="true"
          className={cn('aspect-auto w-full', CHART_HEIGHT[size], fitClass.chart)}
          config={config}
          data-testid="live-sankey-chart"
        >
          <Sankey
            accessibilityLayer={false}
            data={graph}
            iterations={32}
            link={renderLink}
            margin={{ top: 4, right: 4, bottom: 4, left: 4 }}
            node={renderNode}
            nodePadding={size === 'M' ? 10 : 16}
            nodeWidth={8}
          />
        </ChartContainer>
      ) : null}
      {graph.links.length === 0 ? (
        <p className="text-muted-foreground text-xs" data-not-measured="">
          {copy.noFlows}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1.5" data-testid="live-sankey-flows">
        {shown.map((flow) => (
          <SelectableRow
            className={cn(
              'flex min-w-0 flex-col gap-0.5',
              flow.key === data.highlightKey && 'rounded-md bg-muted/50 px-1.5 py-1',
            )}
            data-flow={flow.key}
            element={flowElement(flow)}
            key={flow.key}
            module={module}
          >
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="min-w-0 truncate">{labelOf.get(flow.from) ?? flow.from}</span>
              <ArrowRight
                aria-hidden="true"
                className="size-3 shrink-0 translate-y-0.5 text-muted-foreground"
              />
              <span className="min-w-0 flex-1 truncate">{labelOf.get(flow.to) ?? flow.to}</span>
              <FigureValue compact figure={flow.amount} />
            </span>
            {flow.reason && size !== 'S' ? (
              <span className="text-muted-foreground text-xs leading-snug">
                <span className="sr-only">{copy.why}: </span>
                {flow.reason}
              </span>
            ) : null}
          </SelectableRow>
        ))}
      </ul>
      <MoreLine count={ordered.length - shown.length} />
    </ArchetypeRoot>
  );
}
