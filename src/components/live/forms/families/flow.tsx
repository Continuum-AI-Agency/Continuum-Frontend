'use client';

// Where the money went: budget → platform → campaign → result as columns of nodes, one band per
// measured flow, its width the amount. Laid out here, no library: a node's column is its longest
// path from a source (a node money only leaves through sits in the last column), its height the
// larger of what enters and what leaves it on ONE scale shared by every column, and each band
// leaves its source and enters its target in the order of the other end's height, so bands cross
// as little as they can. The flow the payload highlights is drawn stronger.

import { type KeyboardEvent, useState } from 'react';
import type { ArchetypeLocale } from '../../archetypes/copy';
import { DrawIn, Grow } from '../motion';
import { prefer } from '../prefers';
import { moveBetweenSlots, Readout, slotProps, useSlotTouch } from '../readout';
import type { DrawableFlow, FlowsShape } from '../shape';
import {
  Chart,
  clipToWidth,
  fitHeight,
  fmt,
  fmtFull,
  INK,
  n1,
  partColor,
  pctOf,
  useChartBox,
} from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, say } from '../types';

const NODE_W = 8;
const NODE_GAP = 10;

const KIND_SLOT: Record<FlowsShape['nodes'][number]['kind'], number> = {
  budget: 0,
  platform: 1,
  campaign: 2,
  adset: 2,
  ad: 3,
  result: 4,
  unspent: 4,
  other: 3,
};

export type PlacedNode = {
  key: string;
  label: string;
  kind: FlowsShape['nodes'][number]['kind'];
  column: number;
  x: number;
  y: number;
  height: number;
  value: number;
  /** Money leaves it: its label sits to its right; a sink's sits to its left. */
  source: boolean;
};

export type PlacedLink = DrawableFlow & {
  width: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
};

/** Columns, node boxes and band ends for a width × height drawing. */
export function layoutFlows(
  shape: FlowsShape,
  width: number,
  height: number,
): { nodes: PlacedNode[]; links: PlacedLink[]; columns: number } {
  const used = new Set(shape.links.flatMap((link) => [link.from, link.to]));
  const nodes = shape.nodes.filter((node) => used.has(node.key));
  const outgoing = new Map<string, DrawableFlow[]>();
  const incoming = new Map<string, DrawableFlow[]>();
  for (const link of shape.links) {
    outgoing.set(link.from, [...(outgoing.get(link.from) ?? []), link]);
    incoming.set(link.to, [...(incoming.get(link.to) ?? []), link]);
  }
  // Longest path from a source: the graph is acyclic (drawableFlows), so this settles.
  const depth = new Map<string, number>();
  const depthOf = (key: string, seen: Set<string>): number => {
    const known = depth.get(key);
    if (known !== undefined) return known;
    if (seen.has(key)) return 0;
    seen.add(key);
    const parents = incoming.get(key) ?? [];
    const value = parents.length
      ? Math.max(...parents.map((link) => depthOf(link.from, seen) + 1))
      : 0;
    depth.set(key, value);
    return value;
  };
  for (const node of nodes) depthOf(node.key, new Set());
  const last = Math.max(0, ...depth.values());
  // A sink sits in the last column, where what the money bought is read.
  const columnOf = (key: string) =>
    (outgoing.get(key)?.length ?? 0) === 0 ? last : (depth.get(key) ?? 0);
  const sum = (links: readonly DrawableFlow[] | undefined) =>
    (links ?? []).reduce((total, link) => total + link.value, 0);
  const throughput = (key: string) => Math.max(sum(incoming.get(key)), sum(outgoing.get(key)));

  const byColumn = new Map<number, typeof nodes>();
  for (const node of nodes) {
    const column = columnOf(node.key);
    byColumn.set(column, [...(byColumn.get(column) ?? []), node]);
  }
  // One value scale for every column: the fullest column fills the height.
  const scale = Math.min(
    ...[...byColumn.values()].map((column) => {
      const total = column.reduce((acc, node) => acc + throughput(node.key), 0);
      const room = height - NODE_GAP * (column.length - 1);
      return total > 0 ? Math.max(room, 1) / total : Number.POSITIVE_INFINITY;
    }),
  );
  const k = Number.isFinite(scale) ? scale : 0;
  const x = (column: number) => (last === 0 ? 0 : (column / last) * (width - NODE_W));
  const placed = new Map<string, PlacedNode>();
  for (const [column, members] of byColumn) {
    const total =
      members.reduce((acc, node) => acc + throughput(node.key) * k, 0) +
      NODE_GAP * (members.length - 1);
    let y = Math.max(0, (height - total) / 2);
    for (const node of members) {
      const h = Math.max(throughput(node.key) * k, 1);
      placed.set(node.key, {
        key: node.key,
        label: node.label,
        kind: node.kind,
        column,
        x: x(column),
        y,
        height: h,
        value: throughput(node.key),
        source: (outgoing.get(node.key)?.length ?? 0) > 0,
      });
      y += h + NODE_GAP;
    }
  }
  // Each band takes its slice of its source's right edge and its target's left edge, in the order
  // of the other end's height.
  const centre = (key: string) => {
    const node = placed.get(key);
    return node ? node.y + node.height / 2 : 0;
  };
  // Reading order, which is also the keyboard's: by the source's column, then down the drawing.
  const columnAt = (key: string) => placed.get(key)?.column ?? 0;
  const ordered = [...shape.links].sort(
    (a, b) =>
      columnAt(a.from) - columnAt(b.from) ||
      centre(a.from) - centre(b.from) ||
      centre(a.to) - centre(b.to),
  );
  const sliceOut = new Map<string, number>();
  for (const from of placed.keys()) {
    let offset = 0;
    for (const link of (outgoing.get(from) ?? [])
      .slice()
      .sort((a, b) => centre(a.to) - centre(b.to))) {
      sliceOut.set(link.key, offset);
      offset += link.value * k;
    }
  }
  const sliceIn = new Map<string, number>();
  for (const to of placed.keys()) {
    let offset = 0;
    for (const link of (incoming.get(to) ?? [])
      .slice()
      .sort((a, b) => centre(a.from) - centre(b.from))) {
      sliceIn.set(link.key, offset);
      offset += link.value * k;
    }
  }
  const links: PlacedLink[] = [];
  for (const link of ordered) {
    const source = placed.get(link.from);
    const target = placed.get(link.to);
    if (!source || !target) continue;
    const band = link.value * k;
    links.push({
      ...link,
      width: Math.max(band, 1),
      sx: source.x + NODE_W,
      sy: source.y + (sliceOut.get(link.key) ?? 0) + band / 2,
      tx: target.x,
      ty: target.y + (sliceIn.get(link.key) ?? 0) + band / 2,
    });
  }
  return { nodes: [...placed.values()], links, columns: last + 1 };
}

const bandPath = (link: PlacedLink) => {
  const mid = (link.sx + link.tx) / 2;
  return `M${n1(link.sx)},${n1(link.sy)} C${n1(mid)},${n1(link.sy)} ${n1(mid)},${n1(link.ty)} ${n1(link.tx)},${n1(link.ty)}`;
};

/** The sankey drawing. `decorative`: a data view's picture above its list, with no tab stop. */
export function FlowChart({
  shape,
  locale,
  decorative = false,
}: FormChartProps<'flows'> & { decorative?: boolean }) {
  const box = useChartBox();
  const width = box.w;
  const height = fitHeight(box, 190, 150, 340);
  const { nodes, links, columns } = layoutFlows(shape, width, height);
  const [at, setAt] = useState<number | null>(null);
  const touch = useSlotTouch(at, setAt);
  const names = new Map(shape.nodes.map((node) => [node.key, node.label]));
  const flows = new Map(shape.flows.map((flow) => [flow.key, flow]));
  const name = (key: string) => names.get(key) ?? key;
  // Labels share the gap between two columns.
  const labelRoom = columns > 1 ? width / (columns - 1) - NODE_W - 14 : width - NODE_W - 14;
  const pointed = at === null ? undefined : links[at];
  const pointedFlow = pointed ? flows.get(pointed.key) : undefined;
  return (
    <Chart interactive={!decorative} label={shape.metric.label} width={width} height={height}>
      <DrawIn>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the bands inside are the controls; the group only moves focus between them */}
        <g
          onKeyDown={(event: KeyboardEvent<SVGGElement>) => moveBetweenSlots(event, links.length)}
          onPointerLeave={touch.onPointerLeave}
          ref={touch.ref}
        >
          {links.map((link, index) => {
            const label = `${name(link.from)} → ${name(link.to)}`;
            const strong = link.key === shape.highlightKey || at === index;
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: an SVG mark, a button unless decorative
              <path
                {...slotProps(index, label, decorative)}
                className="outline-none"
                d={bandPath(link)}
                data-form-item={link.key}
                data-sankey-link={link.key}
                fill="none"
                key={link.key}
                onBlur={() => setAt(null)}
                onFocus={() => setAt(index)}
                onPointerDown={() => setAt(index)}
                onPointerEnter={() => setAt(index)}
                stroke={partColor(0)}
                strokeOpacity={strong ? 0.55 : 0.25}
                strokeWidth={n1(link.width)}
              />
            );
          })}
        </g>
      </DrawIn>
      {nodes.map((node, index) => {
        const labelX = node.source ? node.x + NODE_W + 6 : node.x - 6;
        const shown = node.height > 9 || nodes.length <= 6;
        return (
          <g data-sankey-node={node.kind} key={node.key} pointerEvents="none">
            <Grow from="bottom" index={index}>
              <rect
                fill={partColor(KIND_SLOT[node.kind])}
                height={n1(node.height)}
                rx={1.5}
                width={NODE_W}
                x={n1(node.x)}
                y={n1(node.y)}
              />
            </Grow>
            {shown ? (
              <text
                dominantBaseline="middle"
                fill={INK.text}
                fontSize={11}
                paintOrder="stroke"
                stroke={INK.card}
                strokeWidth={3}
                textAnchor={node.source ? 'start' : 'end'}
                x={n1(labelX)}
                y={n1(node.y + node.height / 2)}
              >
                {clipToWidth(node.label, Math.max(labelRoom, 30))}
                <title>{`${node.label} · ${fmtFull(shape.metric, node.value, locale)}`}</title>
              </text>
            ) : null}
          </g>
        );
      })}
      {pointed ? (
        <Readout
          height={height}
          lines={[
            {
              text: fmtFull(shape.metric, pointed.value, locale),
              color: partColor(0),
            },
            ...(pointedFlow?.reason ? [{ text: pointedFlow.reason, tone: 'muted' as const }] : []),
          ]}
          title={`${name(pointed.from)} → ${name(pointed.to)}`}
          width={width}
          x={(pointed.sx + pointed.tx) / 2}
          y={(pointed.sy + pointed.ty) / 2}
        />
      ) : null}
    </Chart>
  );
}

/** What enters the diagram: the payload's total, or what leaves the first column. */
function totalOf(shape: FlowsShape): number {
  if (shape.total?.value != null) return shape.total.value;
  const targets = new Set(shape.links.map((link) => link.to));
  return shape.links
    .filter((link) => !targets.has(link.from))
    .reduce((sum, link) => sum + link.value, 0);
}

function readFlows(shape: FlowsShape, locale: ArchetypeLocale) {
  const names = new Map(shape.nodes.map((node) => [node.key, node.label]));
  const total = totalOf(shape);
  const lead =
    shape.links.find((link) => link.key === shape.highlightKey) ??
    [...shape.links].sort((a, b) => b.value - a.value)[0];
  const hero = {
    value: fmt(shape.metric, total, locale),
    caption: shape.total?.label ?? say(locale, 'en total', 'in total'),
  };
  if (!lead) return { hero, take: shape.metric.label };
  const from = names.get(lead.from) ?? lead.from;
  const to = names.get(lead.to) ?? lead.to;
  const share = pctOf(lead.value, total);
  return {
    hero,
    take: say(
      locale,
      `${from} → ${to} lleva ${fmt(shape.metric, lead.value, locale)}, el ${share}% del total.`,
      `${from} → ${to} carries ${fmt(shape.metric, lead.value, locale)}, ${share}% of the total.`,
    ),
  };
}

const sankeyFlow = defineForm({
  id: 'sankey-flow',
  kind: 'flows' as const,
  family: 'flow',
  rank: 100,
  prefers: (shape) => prefer(6, shape.nodes.length > 8 ? 12 : 8, 'both', true),
  fits: (shape) => shape.links.length >= 1,
  Chart: FlowChart,
  read: readFlows,
});

export const FLOW_FORMS: AnyFormSpec[] = [sankeyFlow];
