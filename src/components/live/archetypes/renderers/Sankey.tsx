'use client';

// sankey (V2, F17) — where the money went: budget → platform → campaign → result, one band per
// flow, its width the amount. The diagram is the flow form's own drawing (forms/families/flow.tsx)
// from the measured flows only: a flow with no measured amount, a flow to an unknown node, or one
// that would close a loop is listed but never drawn (a band has to stand for a real amount). Under
// the diagram every flow is written out — from, to, amount and why — largest first; that list is
// what a small module and a screen reader read.

import type {
  LiveSankeyFlow,
  LiveSankeyNode,
  LiveSelectionElement,
  SankeyData,
} from '@continuum/contracts';
import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { SelectableRow } from '@/components/live/ask';
import { cn } from '@/lib/utils';
import { FlowChart } from '../../forms/families/flow';
import { drawableFlows, flowsShape } from '../../forms/shape';
import { FittedSlot } from '../../forms/slot';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { ArchetypeRoot, Caption, FigureValue, MoreLine } from '../primitives';
import { type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

export type SankeyGraph = {
  nodes: { name: string; key: string; kind: LiveSankeyNode['kind'] }[];
  links: { source: number; target: number; value: number; key: string }[];
};

/** The measured, acyclic part of the payload, as node indexes. */
export function sankeyGraph(data: SankeyData): SankeyGraph {
  const index = new Map(data.nodes.map((node, position) => [node.key, position]));
  return {
    nodes: data.nodes.map((node) => ({ name: node.label, key: node.key, kind: node.kind })),
    links: drawableFlows(data).map((flow) => ({
      source: index.get(flow.from) as number,
      target: index.get(flow.to) as number,
      value: flow.value,
      key: flow.key,
    })),
  };
}

export function SankeyView({ module, data, size }: ArchetypeViewProps<'sankey'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const shape = useMemo(() => flowsShape(data), [data]);
  const labelOf = useMemo(
    () => new Map(data.nodes.map((node) => [node.key, node.label])),
    [data.nodes],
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
  const drawChart = size !== 'S' && shape !== null;
  const flowElement = (flow: LiveSankeyFlow): LiveSelectionElement => ({
    kind: 'segment',
    label: `${labelOf.get(flow.from) ?? flow.from} → ${labelOf.get(flow.to) ?? flow.to}`,
    key: flow.key,
    ...(flow.amount.value == null
      ? {}
      : { value: flow.amount.value, unit: flow.amount.currency ?? flow.amount.unit }),
  });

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
      {drawChart && shape ? (
        <FittedSlot className={cn('w-full', fitClass.chart)}>
          <div aria-hidden="true" data-testid="live-sankey-chart">
            <FlowChart decorative locale={locale} shape={shape} size={size} />
          </div>
        </FittedSlot>
      ) : null}
      {shape === null ? (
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
