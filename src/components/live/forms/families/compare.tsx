// Compare: two to four subjects (platforms, periods, campaigns) frente a frente, each with the
// same figures in the same order. Figures may carry different units, so each one is formatted in
// its own unit; only forms that put values on one axis require a shared unit.

import type { LiveFigure } from '@continuum/contracts';
import type { ArchetypeLocale } from '../../archetypes/copy';
import { formatFigureValue } from '../../archetypes/format';
import { metricOf, type SubjectsShape } from '../shape';
import { Chart, clip, INK, Label, Legend, n1, partColor, VIEW_W } from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, say } from '../types';

const fv = (figure: LiveFigure, locale: ArchetypeLocale) =>
  formatFigureValue(figure, locale, { compact: true });
const isNum = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value);

/** The figure labels, in the first subject's order. */
function labelsOf(shape: SubjectsShape): string[] {
  return shape.subjects[0]?.figures.map((figure) => figure.label) ?? [];
}

function figureOf(
  subject: SubjectsShape['subjects'][number],
  label: string,
): LiveFigure | undefined {
  return subject.figures.find((figure) => figure.label === label);
}

/** Labels every subject measured. */
function sharedLabels(shape: SubjectsShape): string[] {
  return labelsOf(shape).filter((label) =>
    shape.subjects.every((subject) => isNum(figureOf(subject, label)?.value)),
  );
}

/** Index of the subject that wins on a label (lowest for a cost), or -1 on a tie / no data. */
function winnerOn(shape: SubjectsShape, label: string): number {
  const values = shape.subjects.map((subject) => figureOf(subject, label)?.value);
  const first = shape.subjects[0] ? figureOf(shape.subjects[0], label) : undefined;
  if (!first || !values.every(isNum)) return -1;
  const low = metricOf(first).lowIsGood;
  const target = low ? Math.min(...(values as number[])) : Math.max(...(values as number[]));
  const hits = values.filter((value) => value === target).length;
  return hits === 1 ? values.indexOf(target) : -1;
}

/** Wins per subject across the given labels. */
function winsOf(shape: SubjectsShape, labels: readonly string[]): number[] {
  const wins = shape.subjects.map(() => 0);
  for (const label of labels) {
    const winner = winnerOn(shape, label);
    if (winner >= 0) wins[winner] = (wins[winner] ?? 0) + 1;
  }
  return wins;
}

function winsTake(
  shape: SubjectsShape,
  labels: readonly string[],
  locale: ArchetypeLocale,
): string {
  const wins = winsOf(shape, labels);
  const top = Math.max(...wins);
  const leader = shape.subjects[wins.indexOf(top)];
  if (!leader || top === 0) return say(locale, 'Ninguno gana con claridad.', 'No clear winner.');
  return say(
    locale,
    `${leader.label} gana en ${top} de ${labels.length} métricas.`,
    `${leader.label} wins ${top} of ${labels.length} metrics.`,
  );
}

// --- side-by-side ----------------------------------------------------------------------------

function SideBySideChart({ shape, locale }: FormChartProps<'subjects'>) {
  const first = labelsOf(shape)[0] ?? '';
  const winner = shape.winnerKey ?? shape.subjects[winnerOn(shape, first)]?.key;
  return (
    <div
      className="grid gap-3"
      data-testid="live-form-chart"
      style={{ gridTemplateColumns: `repeat(${shape.subjects.length}, minmax(0, 1fr))` }}
    >
      {shape.subjects.map((subject, index) => {
        const [lead, ...rest] = subject.figures;
        const wins = subject.key === winner;
        return (
          <div
            className="flex min-w-0 flex-col gap-1"
            data-form-item={subject.key}
            key={subject.key}
          >
            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[13px]">
              <i
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full"
                style={{ background: partColor(index) }}
              />
              <span className="truncate">{subject.label}</span>
            </span>
            {lead ? (
              <>
                <span className="truncate text-muted-foreground text-xs">{lead.label}</span>
                <span
                  className="font-mono font-semibold text-2xl tabular-nums leading-none"
                  style={wins ? { color: INK.good } : undefined}
                >
                  {fv(lead, locale)}
                </span>
              </>
            ) : null}
            {rest.slice(0, 3).map((figure) => (
              <span
                className="flex min-w-0 items-baseline justify-between gap-2 text-xs"
                key={figure.label}
              >
                <span className="truncate text-muted-foreground">{figure.label}</span>
                <span className="font-mono font-medium tabular-nums">{fv(figure, locale)}</span>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

const sideBySide = defineForm({
  id: 'side-by-side',
  kind: 'subjects' as const,
  family: 'compare',
  rank: 100,
  fits: (shape) =>
    shape.subjects.length >= 2 &&
    shape.subjects.length <= 4 &&
    shape.subjects.filter((subject) => isNum(subject.figures[0]?.value)).length >= 2,
  Chart: SideBySideChart,
  read: (shape, locale) => {
    const label = labelsOf(shape)[0] ?? '';
    const winner =
      shape.subjects.find((subject) => subject.key === shape.winnerKey) ??
      shape.subjects[winnerOn(shape, label)];
    const figure = winner ? figureOf(winner, label) : undefined;
    if (!winner || !figure)
      return {
        take: say(
          locale,
          'Frente a frente, con las mismas métricas.',
          'Side by side, same metrics.',
        ),
      };
    return {
      hero: { value: fv(figure, locale), caption: winner.label },
      take: say(locale, `${winner.label} gana en ${label}.`, `${winner.label} wins on ${label}.`),
    };
  },
});

// --- grouped-columns -------------------------------------------------------------------------

/** The largest set of shared labels (≥2) that share one unit, at most four. */
function oneUnitLabels(shape: SubjectsShape): string[] {
  const first = shape.subjects[0];
  if (!first) return [];
  const groups = new Map<string, string[]>();
  for (const label of sharedLabels(shape)) {
    const figure = figureOf(first, label);
    if (!figure) continue;
    const key = `${figure.unit}:${figure.currency ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), label]);
  }
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  return best.slice(0, 4);
}

function GroupedColumnsChart({ shape, locale }: FormChartProps<'subjects'>) {
  const labels = oneUnitLabels(shape);
  const subjects = shape.subjects.slice(0, 4);
  const height = 150;
  const base = height - 22;
  const values = labels.flatMap((label) =>
    subjects.map((subject) => figureOf(subject, label)?.value ?? 0),
  );
  const max = Math.max(...values, 0);
  const groupW = VIEW_W / Math.max(labels.length, 1);
  const colW = Math.min(30, (groupW - 12) / subjects.length - 4);
  const y = (value: number) => (max <= 0 ? base : base - (value / max) * (base - 16));
  return (
    <>
      <Chart height={height} label={say(locale, 'Columnas agrupadas', 'Grouped columns')}>
        <line stroke={INK.line} x1={0} x2={VIEW_W} y1={base} y2={base} />
        {labels.map((label, li) => {
          const groupX = li * groupW + groupW / 2 - (subjects.length * (colW + 4) - 4) / 2;
          return (
            <g key={label}>
              {subjects.map((subject, si) => {
                const figure = figureOf(subject, label);
                const value = figure?.value ?? 0;
                const x = groupX + si * (colW + 4);
                return (
                  <g data-form-item={`${subject.key}:${label}`} key={subject.key}>
                    <rect
                      fill={partColor(si)}
                      height={n1(Math.max(base - y(value), 1))}
                      rx={3}
                      width={n1(colW)}
                      x={n1(x)}
                      y={n1(y(value))}
                    />
                    {figure && subjects.length <= 3 ? (
                      <Label
                        anchor="middle"
                        size={9.5}
                        tone="value"
                        x={x + colW / 2}
                        y={y(value) - 4}
                      >
                        {fv(figure, locale)}
                      </Label>
                    ) : null}
                  </g>
                );
              })}
              <Label
                anchor="middle"
                max={Math.max(6, Math.floor(groupW / 6.5))}
                tone="text"
                x={li * groupW + groupW / 2}
                y={height - 6}
              >
                {label}
              </Label>
            </g>
          );
        })}
      </Chart>
      <Legend
        entries={subjects.map((subject, index) => ({
          label: subject.label,
          color: partColor(index),
        }))}
      />
    </>
  );
}

const groupedColumns = defineForm({
  id: 'grouped-columns',
  kind: 'subjects' as const,
  family: 'compare',
  rank: 90,
  fits: (shape) => shape.subjects.length >= 2 && oneUnitLabels(shape).length >= 2,
  Chart: GroupedColumnsChart,
  read: (shape, locale) => ({ take: winsTake(shape, oneUnitLabels(shape), locale) }),
});

// --- radar -----------------------------------------------------------------------------------

function radarLabels(shape: SubjectsShape): string[] {
  return sharedLabels(shape)
    .filter((label) =>
      shape.subjects.every((subject) => (figureOf(subject, label)?.value ?? -1) >= 0),
    )
    .filter(
      (label) =>
        Math.max(...shape.subjects.map((subject) => figureOf(subject, label)?.value ?? 0)) > 0,
    )
    .slice(0, 6);
}

function RadarChart({ shape, locale }: FormChartProps<'subjects'>) {
  const labels = radarLabels(shape);
  const cx = VIEW_W / 2;
  const cy = 96;
  const radius = 70;
  const point = (k: number, r: number): [number, number] => {
    const a = -Math.PI / 2 + (k / labels.length) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const maxOf = (label: string) =>
    Math.max(...shape.subjects.map((subject) => figureOf(subject, label)?.value ?? 0));
  return (
    <>
      <Chart height={196} label={say(locale, 'Radar', 'Radar')}>
        {[0.5, 1].map((ring) => (
          <polygon
            fill="none"
            key={ring}
            points={labels
              .map((_, k) =>
                point(k, radius * ring)
                  .map(n1)
                  .join(','),
              )
              .join(' ')}
            stroke={INK.line}
          />
        ))}
        {labels.map((label, k) => {
          const [x, y] = point(k, radius);
          const [lx, ly] = point(k, radius + 16);
          return (
            <g key={label}>
              <line stroke={INK.line} x1={cx} x2={n1(x)} y1={cy} y2={n1(y)} />
              <Label
                anchor={Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end'}
                max={16}
                tone="text"
                x={lx}
                y={ly + 4}
              >
                {label}
              </Label>
            </g>
          );
        })}
        {shape.subjects.map((subject, si) => (
          <polygon
            data-form-item={subject.key}
            fill={partColor(si)}
            fillOpacity={0.2}
            key={subject.key}
            points={labels
              .map((label, k) =>
                point(k, radius * ((figureOf(subject, label)?.value ?? 0) / maxOf(label)))
                  .map(n1)
                  .join(','),
              )
              .join(' ')}
            stroke={partColor(si)}
            strokeWidth={2}
          />
        ))}
      </Chart>
      <Legend
        entries={shape.subjects.map((subject, index) => ({
          label: subject.label,
          color: partColor(index),
        }))}
      />
    </>
  );
}

const radar = defineForm({
  id: 'radar',
  kind: 'subjects' as const,
  family: 'compare',
  rank: 80,
  fits: (shape) =>
    shape.subjects.length >= 2 && shape.subjects.length <= 3 && radarLabels(shape).length >= 3,
  Chart: RadarChart,
  read: (shape, locale) => ({ take: winsTake(shape, radarLabels(shape), locale) }),
});

// --- dumbbell --------------------------------------------------------------------------------

function DumbbellChart({ shape, locale }: FormChartProps<'subjects'>) {
  const labels = sharedLabels(shape).slice(0, 6);
  const [a, b] = shape.subjects;
  if (!a || !b) return null;
  const rowH = 28;
  const labelW = 96;
  const plotEnd = 236;
  const height = labels.length * rowH;
  return (
    <>
      <Chart height={height} label={say(locale, 'Mancuerna', 'Dumbbell')}>
        {labels.map((label, index) => {
          const fa = figureOf(a, label) as LiveFigure;
          const fb = figureOf(b, label) as LiveFigure;
          const va = fa.value as number;
          const vb = fb.value as number;
          const rowMax = Math.max(Math.abs(va), Math.abs(vb)) || 1;
          const x = (value: number) => labelW + (Math.max(value, 0) / rowMax) * (plotEnd - labelW);
          const y = index * rowH + 14;
          const winner = winnerOn(shape, label);
          const lineColor = winner < 0 ? INK.dim : partColor(winner);
          return (
            <g data-form-item={label} key={label}>
              <Label max={15} tone="text" x={0} y={y + 4}>
                {label}
              </Label>
              <line
                stroke={lineColor}
                strokeWidth={3}
                x1={n1(x(Math.min(va, vb)))}
                x2={n1(x(Math.max(va, vb)))}
                y1={y}
                y2={y}
              />
              <circle cx={n1(x(va))} cy={y} fill={partColor(0)} r={5.5} />
              <circle cx={n1(x(vb))} cy={y} fill={partColor(1)} r={5.5} />
              <Label anchor="end" size={10} tone="value" x={VIEW_W} y={y + 4}>
                {`${clip(fv(fa, locale), 9)} / ${clip(fv(fb, locale), 9)}`}
              </Label>
            </g>
          );
        })}
      </Chart>
      <Legend
        entries={[
          { label: a.label, color: partColor(0) },
          { label: b.label, color: partColor(1) },
        ]}
      />
    </>
  );
}

const dumbbell = defineForm({
  id: 'dumbbell',
  kind: 'subjects' as const,
  family: 'compare',
  rank: 70,
  fits: (shape) => shape.subjects.length === 2 && sharedLabels(shape).length >= 2,
  Chart: DumbbellChart,
  read: (shape, locale) => ({ take: winsTake(shape, sharedLabels(shape).slice(0, 6), locale) }),
});

export const COMPARE_FORMS: AnyFormSpec[] = [sideBySide, groupedColumns, radar, dumbbell];
