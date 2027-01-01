'use client';

// Family "visual" (L05): the parts a compare changed, by name, beside where the two versions' stills
// differ.
import { useLocale, useTranslations as useUiTranslations } from 'next-intl';
import { type Ref, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { ChangeList } from './changes';
import { FOCUS_RING, type ForgeChange } from './shared';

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
  state?: 'ready' | 'pending' | 'missing' | 'refused';
  refused?: string;
} | null;
export type VisualDiff = {
  from?: { tree?: string } | null;
  to?: { tree?: string } | null;
  visual?: ForgeVisual | null;
  stills?: { from?: StillState; to?: StillState } | null;
};

const refusal = (diff: VisualDiff) =>
  [diff.stills?.from, diff.stills?.to].find((side) => side?.state === 'refused');

/**
 * forge-store answers `visual: null` until both versions have a still and marks a side `pending`
 * once a read has started making it, so that answer asks to be read again. An answer from before
 * `stills` was sent says the same by naming both trees.
 */
export const stillPending = (diff: VisualDiff | null | undefined) =>
  Boolean(
    diff &&
      !diff.visual &&
      !refusal(diff) &&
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

/** Short retries and the event loop refresh the same comparison, so either can finish it. */
export function VisualCompare({
  ref,
  diff,
  changes,
  refetch,
  fetching,
}: {
  ref?: Ref<HTMLElement>;
  diff: VisualDiff;
  changes: ForgeChange[];
  refetch: (options: { cancelRefetch: boolean }) => Promise<unknown>;
  fetching: boolean;
}) {
  const translateUi = useUiTranslations('forge');
  const [attempt, setAttempt] = useState(0);
  const pending = stillPending(diff);
  const delay = STILL_WAITS_MS[attempt];
  useEffect(() => {
    if (!pending || delay === undefined || fetching) return;
    const timer = setTimeout(() => {
      setAttempt((n) => n + 1);
      void refetch({ cancelRefetch: false });
    }, delay);
    return () => clearTimeout(timer);
  }, [pending, delay, fetching, refetch]);
  const waiting = fetching || delay !== undefined;
  const visual = diff.visual;
  const refused = refusal(diff);
  const title = translateUi('visual_compare_eedeea61');
  const checkAgain = (
    <Button
      size="sm"
      variant="outline"
      className="self-start"
      disabled={fetching}
      onClick={() => {
        setAttempt(0);
        if (!pending) void refetch({ cancelRefetch: false });
      }}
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
      {visual?.error || refused ? (
        <>
          <p className="text-muted-foreground text-sm">
            {translateUi('the_stills_could_not_be_compared_e53eadd1')}{' '}
            <code className="text-xs">
              {visual?.error?.code ?? refused?.refused ?? translateUi('refused_66b87354')}
            </code>
          </p>
          {checkAgain}
        </>
      ) : visual ? (
        <StillsCompared visual={visual} />
      ) : !pending ? (
        <>
          <p role="status" className="text-muted-foreground text-sm">
            {translateUi('history_stills_missing')}
          </p>
          {checkAgain}
        </>
      ) : (
        <>
          <p aria-live="polite" className="text-muted-foreground text-sm">
            {waiting
              ? translateUi('rendering_stills_of_both_versions_t_9bff3cc6')
              : translateUi('the_stills_are_taking_longer_than_u_d75b6830')}
          </p>
          {waiting ? null : checkAgain}
        </>
      )}
    </section>
  );
}

function StillsCompared({ visual }: { visual: ForgeVisual }) {
  const translateUi = useUiTranslations('forge');
  const numberLocale = intlNumberLocale(useLocale());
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
              changed: new Intl.NumberFormat(numberLocale).format(visual.changed),
              percent: new Intl.NumberFormat(numberLocale, {
                style: 'percent',
                maximumFractionDigits: 2,
              }).format(visual.ratio ?? 0),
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
