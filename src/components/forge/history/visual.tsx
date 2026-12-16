'use client';

// Family "visual" (L05): the parts a compare changed, by name, beside where the two versions' stills
// differ.
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations as useUiTranslations } from 'next-intl';
import type { Ref } from 'react';
import { Button } from '@/components/ui/button';
import { readForgeHistory } from '@/lib/library/templateSources';
import { ChangeList } from './changes';
import { Refusal } from './refusals';
import { FOCUS_RING, type ForgeChange, type HistoryScope, useHistoryKeys } from './shared';

/** A version's still as forge-store's producer records it (stills.rs), with `url` when the answer gives one. */
type ForgeStill = {
  blob?: string;
  width?: number;
  height?: number;
  renderer?: string;
  url?: string;
};
/** One changed area of the frame, in still pixels: x, y, width, height. */
type ForgeBox = [number, number, number, number];
/** `diff`'s visual part (forge-store catalog.rs `visual`). */
export type ForgeVisual = {
  from: ForgeStill;
  to: ForgeStill;
  width?: number;
  height?: number;
  changed?: number;
  ratio?: number;
  boxes?: ForgeBox[];
  error?: { code: string; message?: string };
};
/** Where each side's still stands (catalog.rs `still_state`): `pending` once a read has started it. */
type StillState = {
  tree?: string;
  state?: 'ready' | 'pending' | 'missing';
} | null;
export type VisualDiff = {
  from?: { tree?: string } | null;
  to?: { tree?: string } | null;
  visual?: ForgeVisual | null;
  stills?: { from?: StillState; to?: StillState } | null;
};

/**
 * forge-store answers `visual: null` until both versions have a still and marks a side `pending`
 * once a read has started making it, so that answer asks to be read again. An answer from before
 * `stills` was sent says the same by naming both trees.
 */
export const stillPending = (diff: VisualDiff | null | undefined) =>
  Boolean(
    diff &&
    !diff.visual &&
    (diff.stills
      ? [diff.stills.from, diff.stills.to].some((side) => side?.state === 'pending')
      : diff.from?.tree && diff.to?.tree),
  );

/** A compare that has, or is making, its visual part. */
export const hasVisual = (diff: VisualDiff | null | undefined) =>
  Boolean(diff?.visual || (diff?.stills?.from && diff.stills.to)) || stillPending(diff);

/**
 * The waits before each read again of a pending compare: a warm still lands within them. A slower
 * one is left to "Check again", which waits as long once more, so the reads stay bounded.
 */
export const STILL_WAITS_MS = [400, 800, 1200];

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

/**
 * The parts the compare changed, by layer and property, with the two versions' stills side by
 * side, their changed areas outlined. `diff` is the compare's first answer; while its stills are
 * pending the compare is read again, a bounded number of times. Once in, it never changes.
 */
export function VisualCompare({
  ref,
  brandId,
  assetId,
  from,
  to,
  diff,
  changes,
}: HistoryScope & {
  ref?: Ref<HTMLElement>;
  from: string;
  to: string;
  diff: VisualDiff;
  changes: ForgeChange[];
}) {
  const translateUi = useUiTranslations('forge');
  const { key } = useHistoryKeys({ brandId, assetId });
  const stills = useQuery({
    queryKey: key('stills', from, to),
    queryFn: async ({ signal }) => {
      let answer: VisualDiff = diff;
      for (const wait of STILL_WAITS_MS) {
        await pause(wait, signal);
        answer = await readForgeHistory<VisualDiff>(brandId, assetId, 'diff', {
          from,
          to,
          preview: 'inline',
        });
        if (!stillPending(answer)) break;
      }
      return answer;
    },
    enabled: stillPending(diff),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const latest = stills.data ?? diff;
  const visual = latest.visual;
  const title = translateUi('visual_compare_eedeea61');
  const checkAgain = (
    <Button
      size="sm"
      variant="outline"
      className="self-start"
      disabled={stills.isFetching}
      onClick={() => void stills.refetch()}
    >
      {translateUi('check_again_fb7099ad')}
    </Button>
  );
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      className={`flex flex-col gap-2 ${FOCUS_RING}`}
    >
      <h4 className="font-medium text-sm">{title}</h4>
      <ChangeList changes={changes} />
      {stills.error ? (
        <Refusal error={stills.error} request={null} onRefresh={() => stills.refetch()} />
      ) : visual?.error ? (
        <>
          <p className="text-muted-foreground text-sm">
            {translateUi('the_stills_could_not_be_compared_e53eadd1')}{' '}
            <code className="text-xs">{visual.error.code}</code>
          </p>
          {checkAgain}
        </>
      ) : visual ? (
        <StillsCompared visual={visual} />
      ) : !stillPending(latest) ? (
        <>
          <p role="status" className="text-muted-foreground text-sm">
            {translateUi('history_stills_missing')}
          </p>
          {checkAgain}
        </>
      ) : (
        <>
          <p aria-live="polite" className="text-muted-foreground text-sm">
            {stills.isFetching || !stills.data
              ? translateUi('rendering_stills_of_both_versions_t_9bff3cc6')
              : translateUi('the_stills_are_taking_longer_than_u_d75b6830')}
          </p>
          {stills.isFetching || !stills.data ? null : checkAgain}
        </>
      )}
    </section>
  );
}

function StillsCompared({ visual }: { visual: ForgeVisual }) {
  const translateUi = useUiTranslations('forge');
  const format = useFormatter();
  const width = visual.width ?? visual.to.width ?? 1;
  const height = visual.height ?? visual.to.height ?? 1;
  const boxes = visual.boxes ?? [];
  return (
    <>
      <p className="text-sm">
        {visual.changed
          ? // The plural sits in its own message: next-intl types ICU arguments, and a plural inside
            // a sentence with other arguments made tsc need over 14 GB (the 8 GB Vercel build hung).
            translateUi('changed_pixels_changed_percent_in_areas_3b9c51e4', {
              changed: format.number(visual.changed),
              percent: format.number(visual.ratio ?? 0, {
                style: 'percent',
                maximumFractionDigits: 2,
              }),
              areas: translateUi('count_areas_8f2d6a10', {
                count: boxes.length,
              }),
            })
          : translateUi('no_pixel_changed_between_these_vers_6283cad5')}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Still
          label={translateUi('before_9bb72500')}
          still={visual.from}
          size={[width, height]}
          boxes={boxes}
        />
        <Still
          label={translateUi('after_7b68fe55')}
          still={visual.to}
          size={[width, height]}
          boxes={boxes}
        />
      </div>
    </>
  );
}

function Still({
  label,
  still,
  size: [width, height],
  boxes,
}: {
  label: string;
  still: ForgeStill;
  size: [number, number];
  boxes: ForgeBox[];
}) {
  return (
    <figure className="flex flex-col gap-1">
      <div
        className="relative overflow-hidden rounded-md border bg-muted"
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        {still.url ? (
          // biome-ignore lint/performance/noImgElement: a forge-store still at the URL its answer gives, not a Next-optimisable asset
          <img alt={label} src={still.url} className="absolute inset-0 size-full object-contain" />
        ) : null}
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="absolute inset-0 size-full"
          aria-hidden="true"
        >
          {boxes.map(([x, y, w, h]) => (
            <rect
              key={`${x}-${y}-${w}-${h}`}
              x={x}
              y={y}
              width={w}
              height={h}
              fill="none"
              className="stroke-destructive"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
      <figcaption className="text-muted-foreground text-xs">{label}</figcaption>
    </figure>
  );
}
