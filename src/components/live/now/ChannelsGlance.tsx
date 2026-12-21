'use client';

// "Canales de un vistazo": one card per paid channel the brand has connected — Meta, Google,
// TikTok, LinkedIn — each with its spend and its leading result and that result's cost, each
// against the window before. The cards share the row: one channel fills it, four split it. The
// Backend sends a table (read-only surfaces draw it as one); here each row is a card.

import type { LiveFigure, TableData } from '@continuum/contracts';
import { tableDataSchema } from '@continuum/contracts';
import { cn } from '@/lib/utils';
import { DeltaChip, FigureValue } from '../archetypes/primitives';

/** Logos the app ships, by the platform key the Backend uses. */
const LOGO: Record<string, string> = {
  meta: '/logos/meta.svg',
  google: '/logos/google.svg',
  google_ads: '/logos/google.svg',
  tiktok: '/logos/tiktok-icon-light.svg',
  tiktok_ads: '/logos/tiktok-icon-light.svg',
};

export const LIVE_CHANNELS_GLANCE_TYPE = 'paid-channels-glance';

/** The table a channels module carries, or null when it is not one this view can draw. */
export function channelsGlanceDataOf(data: unknown): TableData | null {
  const parsed = tableDataSchema.safeParse(data);
  if (!parsed.success || parsed.data.rows.length === 0) return null;
  return parsed.data.rows.every((row) => row.cells.spend?.figure) ? parsed.data : null;
}

function Small({ figure }: { figure: LiveFigure }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="truncate text-muted-foreground text-xs">{figure.label}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-2">
        <FigureValue className="text-base" figure={figure} />
        {figure.delta ? <DeltaChip delta={figure.delta} figure={figure} /> : null}
      </dd>
    </div>
  );
}

export function ChannelsGlance({ data }: { data: TableData }) {
  return (
    <ul
      className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-3"
      data-testid="live-channels-glance"
    >
      {data.rows.map((row) => {
        const name = row.cells.platform?.text ?? row.key;
        const spend = row.cells.spend?.figure;
        const results = row.cells.results?.figure;
        const cpr = row.cells.cpr?.figure;
        const logo = LOGO[row.key];
        return (
          <li
            className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4"
            data-channel={row.key}
            key={row.key}
          >
            <div className="flex items-center gap-2">
              {logo ? (
                // biome-ignore lint/performance/noImgElement: a 16px static logo, no optimisation to gain
                <img alt="" aria-hidden="true" className="size-4" src={logo} />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex size-4 items-center justify-center rounded bg-muted font-semibold text-[10px]"
                >
                  {name.slice(0, 1)}
                </span>
              )}
              <span className="font-medium text-sm">{name}</span>
            </div>
            {spend ? (
              <div className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-xs">{spend.label}</span>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <FigureValue className="text-2xl" figure={spend} />
                  {spend.delta ? <DeltaChip delta={spend.delta} figure={spend} /> : null}
                </div>
              </div>
            ) : null}
            <dl className={cn('grid grid-cols-2 gap-3 border-border border-t pt-3')}>
              {results ? <Small figure={results} /> : null}
              {cpr ? <Small figure={cpr} /> : null}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
