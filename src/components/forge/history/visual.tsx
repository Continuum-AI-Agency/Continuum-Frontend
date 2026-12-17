'use client';

// Family "visual" (L05): where the two compared versions' stills differ, inside the compare. A still
// forge-store has not drawn (`missing`) or could not draw (`refused`, most often a font it was not
// sent) is asked for once per version while the compare is open: the Backend sends the brand's fonts
// with that request. A still being drawn (`pending`) is read again, with backoff, for about 2 minutes.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { readForgeHistory, requestForgeStill } from '@/lib/library/templateSources';
import { Refusal } from './refusals';
import { type HistoryScope, refusalCode, useHistoryKeys } from './shared';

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
/**
 * Where one side's still stands (catalog.rs `still_state`): `ready` with its URL, `pending` while a
 * render is under way, `missing` when none was made, `refused` when micro-render refused it
 * (`refused` names why, e.g. `text:font:missing:Inter-Light`; forge-store does not retry it alone).
 */
export type StillState = {
  tree?: string;
  state?: 'ready' | 'pending' | 'missing' | 'refused';
  refused?: string;
  comp?: string;
} & ForgeStill;
export type VisualDiff = {
  from?: { tree?: string } | null;
  to?: { tree?: string } | null;
  visual?: ForgeVisual | null;
  stills?: { from?: StillState | null; to?: StillState | null } | null;
};

const SIDES = ['from', 'to'] as const;
type Side = (typeof SIDES)[number];

/**
 * forge-store answers `visual: null` until both versions have a still and marks a side `pending`
 * while it is drawn, so that answer asks to be read again. An answer from before `stills` was sent
 * says the same by naming both trees.
 */
export const stillPending = (diff: VisualDiff | null | undefined) =>
  Boolean(
    diff &&
      !diff.visual &&
      (diff.stills
        ? SIDES.some((side) => diff.stills?.[side]?.state === 'pending')
        : diff.from?.tree && diff.to?.tree),
  );

/** A side forge-store will not draw unless asked: never drawn, or refused without the brand's fonts. */
const needsAsking = (still: StillState | null | undefined) =>
  still?.state === 'missing' || still?.state === 'refused';

/** A compare that has, is drawing, or can ask for its visual part. */
export const hasVisual = (diff: VisualDiff | null | undefined) =>
  Boolean(diff?.visual) ||
  stillPending(diff) ||
  SIDES.some((side) => needsAsking(diff?.stills?.[side]));

/** The waits between reads of a compare whose still is being drawn, the last one repeating. */
export const STILL_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
/** How long a compare waits on a still being drawn (a render takes a few seconds up to ~60 s). */
export const STILL_WAIT_FOR_MS = 120_000;

/** Where asking for the stills ended. */
export type StillsOutcome = {
  /** The compare as last read. */
  answer: VisualDiff;
  /** This deployment draws no stills (STILLS_UNAVAILABLE): the compare shows no visual part. */
  unavailable: boolean;
  /** A still was still being drawn when the wait ran out. */
  slow: boolean;
  /** Why micro-render refused a side, as a 422 STILL_REFUSED named it (the compare's state wins). */
  refused: Partial<Record<Side, string>>;
  /**
   * A request failed in a way asking again can fix: `fonts` when the Backend could not prepare the
   * brand's fonts (template_still_fonts_unprepared), else `render` (STILL_RENDER_FAILED, or the
   * request did not get through).
   */
  failed: 'render' | 'fonts' | null;
};

export type StillsIo = {
  read: () => Promise<VisualDiff>;
  ask: (versionId: string) => Promise<unknown>;
  pause: (ms: number) => Promise<void>;
  now: () => number;
};

// The Backend answers forge-store's 5xx as 502 with its code kept, so the code says which it was.
const unavailable = (error: Error) => refusalCode(error) === 'STILLS_UNAVAILABLE';

/** Why a 422 STILL_REFUSED was refused: its evidence, else a reason its message carries. */
const refusedBy = (error: Error) => {
  const evidence = (error as { evidence?: { answer?: { refused?: unknown }; refused?: unknown } })
    .evidence;
  const named = evidence?.answer?.refused ?? evidence?.refused;
  return typeof named === 'string' ? named : (/\b[a-z]+(?::[\w.-]+)+/.exec(error.message)?.[0] ?? '');
};

/**
 * Asks for each still the compare lacks (`missing` or `refused`), once per version, then reads the
 * compare again; while a still is `pending` it reads again with backoff (STILL_BACKOFF_MS) until
 * STILL_WAIT_FOR_MS has passed. `versions` are the compared version ids by side.
 */
export async function followStills(
  first: VisualDiff,
  versions: Record<Side, string>,
  io: StillsIo,
): Promise<StillsOutcome> {
  const outcome: StillsOutcome = {
    answer: first,
    unavailable: false,
    slow: false,
    refused: {},
    failed: null,
  };
  const asked = new Set<string>();
  const until = io.now() + STILL_WAIT_FOR_MS;
  let waits = 0;
  for (;;) {
    const answer = outcome.answer;
    const ask = answer.visual
      ? []
      : SIDES.filter(
          (side) => needsAsking(answer.stills?.[side]) && !asked.has(versions[side]),
        );
    if (ask.length) {
      for (const side of ask) asked.add(versions[side]);
      const failures = await Promise.all(
        ask.map((side) =>
          io.ask(versions[side]).then(
            () => null,
            (error: Error) => ({ side, error }),
          ),
        ),
      );
      for (const failure of failures) {
        if (!failure) continue;
        if (unavailable(failure.error)) return { ...outcome, unavailable: true };
        if (refusalCode(failure.error) === 'STILL_REFUSED')
          outcome.refused[failure.side] = refusedBy(failure.error);
        else
          outcome.failed =
            refusalCode(failure.error) === 'template_still_fonts_unprepared' ? 'fonts' : 'render';
      }
      outcome.answer = await io.read();
      continue;
    }
    if (!stillPending(answer)) return outcome;
    const left = until - io.now();
    if (left <= 0) return { ...outcome, slow: true };
    const wait = STILL_BACKOFF_MS[Math.min(waits, STILL_BACKOFF_MS.length - 1)] as number;
    waits += 1;
    await io.pause(Math.min(wait, left));
    outcome.answer = await io.read();
  }
}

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

/** Why each side that has no still has none, said once per reason. */
function refusals(answer: VisualDiff, outcome: StillsOutcome | undefined) {
  const reasons = SIDES.flatMap((side) => {
    const still = answer.stills?.[side];
    if (still?.state === 'ready' || still?.state === 'pending') return [];
    const why =
      still?.state === 'refused' ? (still.refused ?? outcome?.refused[side] ?? '') : outcome?.refused[side];
    return why === undefined ? [] : [why];
  });
  return [...new Set(reasons)];
}

/** A refusal as a designer reads it: a missing font by name, anything else as micro-render said it. */
function RefusedReason({ reason }: { reason: string }) {
  const translateUi = useUiTranslations('forge');
  const font = /(?:^|:)font:missing:(.+)$/.exec(reason)?.[1];
  return (
    <p className="text-muted-foreground text-sm">
      {font
        ? translateUi('can_t_draw_a_preview_the_font_name_9bcb79f4', { name: font })
        : translateUi('can_t_draw_a_preview_reason_932dab23', { reason: reason || 'STILL_REFUSED' })}
    </p>
  );
}

/**
 * The two versions' stills side by side, their changed areas outlined. `diff` is the compare's
 * answer; a still it lacks is asked for, and one being drawn waited on, a bounded number of times.
 */
export function VisualCompare({
  brandId,
  assetId,
  from,
  to,
  diff,
}: HistoryScope & { from: string; to: string; diff: VisualDiff }) {
  const translateUi = useUiTranslations('forge');
  const queryClient = useQueryClient();
  const { key } = useHistoryKeys({ brandId, assetId });
  const stills = useQuery({
    queryKey: key('stills', from, to),
    queryFn: async ({ signal }) => {
      const outcome = await followStills(
        diff,
        { from, to },
        {
          read: () => readForgeHistory<VisualDiff>(brandId, assetId, 'diff', { from, to }),
          ask: (versionId) => requestForgeStill(brandId, assetId, versionId),
          pause: (ms) => pause(ms, signal),
          now: Date.now,
        },
      );
      // The compare as it now stands, so the events loop stops reading it again once it is settled.
      queryClient.setQueryData(key('diff', from, to), (now: object | undefined) =>
        now ? { ...now, ...outcome.answer } : now,
      );
      return outcome;
    },
    enabled: !diff.visual && hasVisual(diff),
    staleTime: Number.POSITIVE_INFINITY,
    // Asked once per open compare: a compare opened again asks again.
    gcTime: 0,
    retry: false,
  });
  const outcome = stills.data;
  if (outcome?.unavailable) return null;
  const latest = diff.visual || !outcome ? diff : outcome.answer;
  const visual = latest.visual;
  const asking = stills.isFetching;
  const reasons = visual || asking ? [] : refusals(latest, outcome);
  const title = translateUi('visual_compare_eedeea61');
  const again = (label: 'check_again_fb7099ad' | 'retry_942087cc') => (
    <Button
      size="sm"
      variant="outline"
      className="self-start"
      disabled={asking}
      onClick={() => void stills.refetch()}
    >
      {translateUi(label)}
    </Button>
  );
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h4 className="font-medium text-sm">{title}</h4>
      {stills.error ? (
        <Refusal error={stills.error} request={null} onRefresh={() => stills.refetch()} />
      ) : visual?.error ? (
        <>
          <p className="text-muted-foreground text-sm">
            {translateUi('the_stills_could_not_be_compared_e53eadd1')}{' '}
            <code className="text-xs">{visual.error.code}</code>
          </p>
          {again('check_again_fb7099ad')}
        </>
      ) : visual ? (
        <StillsCompared visual={visual} />
      ) : reasons.length ? (
        <div role="status" className="flex flex-col gap-2">
          {reasons.map((reason) => (
            <RefusedReason key={reason} reason={reason} />
          ))}
          {again('retry_942087cc')}
        </div>
      ) : outcome?.failed && !asking ? (
        <div role="status" className="flex flex-col gap-2">
          <p className="text-muted-foreground text-sm">
            {outcome.failed === 'fonts'
              ? translateUi('the_brand_s_fonts_couldn_t_be_prepa_0c87ca1b')
              : translateUi('drawing_the_preview_failed_try_agai_581cd211')}
          </p>
          {again('retry_942087cc')}
        </div>
      ) : (
        <>
          <p aria-live="polite" className="text-muted-foreground text-sm">
            {asking || !outcome
              ? translateUi('rendering_stills_of_both_versions_t_9bff3cc6')
              : translateUi('the_preview_is_still_being_drawn_ch_2dc82582')}
          </p>
          {asking || !outcome ? null : again('check_again_fb7099ad')}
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