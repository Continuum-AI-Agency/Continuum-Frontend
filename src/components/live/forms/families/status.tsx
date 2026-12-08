// State: what is doing well, what is in line, what needs attention. Items read against their
// own mean (or the tone the payload already gave them) and drawn as coloured tiles.

import type { LiveTone } from '@continuum/contracts';
import { cn } from '@/lib/utils';
import { type ItemsShape, meanOf, measuredItems, type VisualItem } from '../shape';
import { fmt } from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, say } from '../types';

export type LightState = 'good' | 'inline' | 'bad';

const TONE_STATE: Partial<Record<LiveTone, LightState>> = {
  good: 'good',
  bad: 'bad',
  warning: 'bad',
  neutral: 'inline',
  info: 'inline',
};

/** Good when 5% better than the mean, bad when 10% worse, in line otherwise; a tone wins. */
export function lightOf(
  shape: ItemsShape,
  item: VisualItem & { value: number },
  mean: number,
): LightState {
  const fromTone = item.tone ? TONE_STATE[item.tone] : undefined;
  if (fromTone) return fromTone;
  if (mean === 0) return 'inline';
  const ratio = item.value / mean;
  if (shape.metric.lowIsGood) return ratio <= 0.95 ? 'good' : ratio > 1.1 ? 'bad' : 'inline';
  return ratio >= 1.05 ? 'good' : ratio < 0.9 ? 'bad' : 'inline';
}

function lights(shape: ItemsShape) {
  const items = measuredItems(shape);
  const mean = meanOf(items.map((item) => item.value));
  return items.map((item) => ({ item, state: lightOf(shape, item, mean) }));
}

const TILE: Record<LightState, string> = {
  good: 'border-transparent bg-success/15',
  inline: 'border-border',
  bad: 'border-transparent bg-destructive/15',
};

function TrafficLightChart({ shape, locale }: FormChartProps<'items'>) {
  const tiles = lights(shape);
  return (
    <div
      aria-label={shape.metric.label}
      className="grid grid-cols-4 gap-1.5"
      data-testid="live-form-tiles"
      role="img"
    >
      {tiles.map(({ item, state }) => (
        <div
          className={cn('grid min-w-0 gap-0.5 rounded-lg border px-2 py-1.5', TILE[state])}
          data-form-item={item.key}
          data-light={state}
          key={item.key}
        >
          <b className="truncate font-mono text-[13px] tabular-nums">
            {fmt(shape.metric, item.value, locale)}
          </b>
          <span className="truncate text-[11px] text-muted-foreground" title={item.label}>
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}

const trafficLight = defineForm({
  id: 'traffic-light',
  kind: 'items' as const,
  family: 'status',
  rank: 50,
  fits: (shape) => {
    const count = measuredItems(shape).length;
    return count >= 3 && count <= 12;
  },
  Chart: TrafficLightChart,
  read: (shape, locale) => {
    const tiles = lights(shape);
    const count = (state: LightState) => tiles.filter((tile) => tile.state === state).length;
    const good = count('good');
    const inline = count('inline');
    const bad = count('bad');
    return {
      take: say(
        locale,
        `${good} ${good === 1 ? 'va' : 'van'} bien, ${inline} en línea y ${bad} ${bad === 1 ? 'pide' : 'piden'} atención.`,
        `${good} doing well, ${inline} in line and ${bad} need${bad === 1 ? 's' : ''} attention.`,
      ),
    };
  },
});

export const STATUS_FORMS: AnyFormSpec[] = [trafficLight];
