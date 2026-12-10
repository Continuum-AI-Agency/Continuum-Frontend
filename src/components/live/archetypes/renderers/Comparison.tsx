'use client';

// comparison — two or more subjects side by side (Meta vs TikTok, this week vs last). On a wide
// container it is a grid: one row per figure, one column per subject. On a narrow one each
// subject stacks as its own block. The subject the comparison favours carries a word, not just a
// colour. V2: the optional event_marks overlay names a threshold beside the figure row it applies
// to, marks every cell past it (with words, not colour alone), and lists the window's events.

import { Trophy } from 'lucide-react';
import {
  comparisonFigureElement,
  comparisonSubjectElement,
  SelectableMark,
} from '@/components/live/ask';
import { cn } from '@/lib/utils';
import { useArchetypeCopy } from '../copy';
import {
  ArchetypeRoot,
  DeltaChip,
  FigureValue,
  ReadContext,
  seriesColor,
  ToneBadge,
  ToneDot,
} from '../primitives';
import { type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';
import { breaches, EventMarksList, thresholdFigure } from './EventMarks';

export function ComparisonView({ module, data, size }: ArchetypeViewProps<'comparison'>) {
  const copy = useArchetypeCopy();
  const labels = data.subjects[0]?.figures.map((figure) => figure.label) ?? [];
  const rowLimit = size === 'S' ? 3 : labels.length;
  const rows = labels.slice(0, rowLimit);
  const thresholds = data.eventMarks?.thresholds ?? [];
  const thresholdOf = (label: string) =>
    thresholds.find((threshold) => threshold.appliesTo === label);
  return (
    <ArchetypeRoot archetype="comparison" size={size}>
      <ReadContext>{data.basis}</ReadContext>
      <table
        className="@md/archetype:table hidden w-full table-fixed border-collapse"
        data-layout="grid"
      >
        <thead>
          <tr>
            <td className="w-1/4" />
            {data.subjects.map((subject, index) => (
              <th
                className="px-2 pb-2 text-left align-bottom font-normal"
                key={subject.key}
                scope="col"
              >
                <SelectableMark
                  as="span"
                  className="flex min-w-0 flex-col gap-1"
                  element={comparisonSubjectElement(subject)}
                  module={module}
                >
                  <span className="flex min-w-0 items-center gap-1.5 font-medium">
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: seriesColor(index) }}
                    />
                    <span className="truncate">{subject.label}</span>
                    {data.winnerKey === subject.key ? (
                      <span
                        className="inline-flex items-center gap-0.5 text-emerald-700 text-xs dark:text-emerald-300"
                        data-winner=""
                      >
                        <Trophy aria-hidden="true" className="size-3" />
                        {copy.winner}
                      </span>
                    ) : null}
                  </span>
                  {subject.badge ? <ToneBadge badge={subject.badge} /> : null}
                </SelectableMark>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((label, rowIndex) => {
            const threshold = thresholdOf(label);
            return (
              <tr className="border-t" key={label}>
                <th
                  className="truncate py-2 pr-2 text-left font-normal text-muted-foreground text-xs"
                  scope="row"
                >
                  {label}
                  {threshold ? (
                    <span className="block truncate" data-row-threshold="">
                      {threshold.label}{' '}
                      <FigureValue
                        className="font-normal"
                        compact
                        figure={thresholdFigure(threshold)}
                      />
                    </span>
                  ) : null}
                </th>
                {data.subjects.map((subject) => {
                  const figure = subject.figures[rowIndex];
                  const past = figure && threshold ? breaches(figure, threshold) : false;
                  return (
                    <td className="px-2 py-2 align-top" key={subject.key}>
                      {figure ? (
                        <SelectableMark
                          as="span"
                          className="flex min-w-0 flex-col gap-0.5"
                          element={comparisonFigureElement(subject, figure)}
                          module={module}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <FigureValue
                              className={cn(size === 'S' ? 'text-base' : 'text-lg')}
                              compact
                              figure={figure}
                            />
                            {past ? (
                              <span className="inline-flex items-center" data-past-threshold="">
                                <ToneDot tone={threshold?.tone ?? 'warning'} />
                                <span className="sr-only">{copy.pastThreshold}</span>
                              </span>
                            ) : null}
                          </span>
                          {figure.delta ? <DeltaChip delta={figure.delta} figure={figure} /> : null}
                        </SelectableMark>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex flex-col gap-3 @md/archetype:hidden" data-layout="stacked">
        {data.subjects.map((subject, index) => (
          <SelectableMark
            aria-label={subject.label}
            as="section"
            className="flex min-w-0 flex-col gap-1.5"
            element={comparisonSubjectElement(subject)}
            key={subject.key}
            module={module}
          >
            <div className="flex min-w-0 items-center gap-1.5 font-medium">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full"
                style={{ background: seriesColor(index) }}
              />
              <span className="truncate">{subject.label}</span>
              {data.winnerKey === subject.key ? (
                <span className="text-emerald-700 text-xs dark:text-emerald-300">
                  {copy.winner}
                </span>
              ) : null}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
              {subject.figures.slice(0, rowLimit).map((figure) => (
                <div className="flex min-w-0 flex-col" key={figure.label}>
                  <dt className="truncate text-muted-foreground text-xs">{figure.label}</dt>
                  <dd>
                    <FigureValue compact figure={figure} />
                  </dd>
                </div>
              ))}
            </dl>
          </SelectableMark>
        ))}
      </div>
      {data.verdict ? (
        <p
          className="line-clamp-1 text-muted-foreground text-xs leading-snug @md/archetype:text-sm"
          data-comparison-verdict=""
          title={data.verdict}
        >
          {data.verdict}
        </p>
      ) : null}
      {data.eventMarks ? (
        <EventMarksList limit={ROWS_BY_SIZE[size]} marks={data.eventMarks} module={module} />
      ) : null}
    </ArchetypeRoot>
  );
}
