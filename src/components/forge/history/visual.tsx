'use client';

// Family "visual" (L05): where the two compared versions' stills differ, beside the compare.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { readForgeHistory } from '@/lib/library/templateSources';
import { forgeQueryKeys } from '../queryKeys';
import { type HistoryScope, useHistoryKeys } from './shared';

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
type VisualDiff = {
  from?: { tree?: string } | null;
  to?: { tree?: string } | null;
  visual?: ForgeVisual | null;
};

const POLL_MS = 3000;
// About a minute of asking; after that the designer asks again by hand.
const POLL_FOR_MS = 60_000;

/**
 * forge-store answers `visual: null` until both versions have a still, and starts producing a
 * missing one on that read, so a null with both trees named means "being made": ask again.
 */
export const stillPending = (diff: VisualDiff | undefined) =>
  Boolean(diff && !diff.visual && diff.from?.tree && diff.to?.tree);

/**
 * The two versions the compare (history/core.tsx) has on screen, read from its diff query: the
 * compare owns the picks, so this follows the last diff it started observing.
 */
function useComparedPair({ brandId, assetId }: HistoryScope): [string, string] | null {
  const queryCache = useQueryClient().getQueryCache();
  const [pair, setPair] = useState<[string, string] | null>(null);
  useEffect(() => {
    const prefix = forgeQueryKeys.forgeHistory(brandId, assetId, 'diff');
    return queryCache.subscribe((event) => {
      if (event.type !== 'observerAdded') return;
      const key = event.query.queryKey;
      if (key.length !== prefix.length + 2 || !prefix.every((part, i) => part === key[i])) return;
      const [from, to] = key.slice(prefix.length) as [string, string];
      // A diff not yet asked (a closed search result, a branch whose merge base is pending) names no pair.
      if (!from || !to || event.observer.options.enabled === false) return;
      setPair((now) => (now?.[0] === from && now[1] === to ? now : [from, to]));
    });
  }, [queryCache, brandId, assetId]);
  return pair;
}

/** The compared versions' stills side by side, their changed areas outlined. */
export function VisualCompare(scope: HistoryScope) {
  const pair = useComparedPair(scope);
  return pair ? <VisualPair {...scope} from={pair[0]} to={pair[1]} /> : null;
}

function VisualPair({ brandId, assetId, from, to }: HistoryScope & { from: string; to: string }) {
  const translateUi = useUiTranslations('forge');
  const { key } = useHistoryKeys({ brandId, assetId });
  // Polling runs a minute from here; "Check again" moves it so a slow still gets another minute.
  const [pollSince, setPollSince] = useState(() => Date.now());
  const diff = useQuery({
    queryKey: key('diff', from, to),
    queryFn: () => readForgeHistory<VisualDiff>(brandId, assetId, 'diff', { from, to }),
    staleTime: Number.POSITIVE_INFINITY,
    refetchInterval: (query) =>
      stillPending(query.state.data) && query.state.dataUpdatedAt - pollSince < POLL_FOR_MS
        ? POLL_MS
        : false,
  });
  const pending = stillPending(diff.data);
  const polling = diff.dataUpdatedAt - pollSince < POLL_FOR_MS;
  const visual = diff.data?.visual;
  if (!pending && !visual) return null;
  const checkAgain = (
    <Button
      size="sm"
      variant="outline"
      className="self-start"
      onClick={() => {
        setPollSince(Date.now());
        void diff.refetch();
      }}
    >
      {translateUi('check_again_fb7099ad')}
    </Button>
  );
  const title = translateUi('visual_compare_eedeea61');
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="font-medium text-sm">{title}</h3>
      {pending || !visual ? (
        <>
          <p aria-live="polite" className="text-muted-foreground text-sm">
            {polling
              ? translateUi('rendering_stills_of_both_versions_t_9bff3cc6')
              : translateUi('the_stills_are_taking_longer_than_u_d75b6830')}
          </p>
          {polling ? null : checkAgain}
        </>
      ) : visual.error ? (
        <>
          <p className="text-muted-foreground text-sm">
            {translateUi('the_stills_could_not_be_compared_e53eadd1')}{' '}
            <code className="text-xs">{visual.error.code}</code>
          </p>
          {checkAgain}
        </>
      ) : (
        <StillsCompared visual={visual} />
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
              areas: translateUi('count_areas_8f2d6a10', { count: boxes.length }),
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
