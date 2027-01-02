'use client';

// G05 Mix: where the Google money goes and what it buys. By campaign type, two whole bars — the
// spend and the results, each split by type — joined by a ribbon per type, so a type that takes
// more than it brings is seen at once; by campaign, a pair of bars per campaign when the account
// runs one type; by course line, each line's share of the spend against the share agreed with
// the client (the Optimizer's P4 finding). A small lens leads with its widest gap; a larger one
// draws the whole split, each part's cost against the portfolio goal and one takeaway sentence.

import type { BoardModuleSize, GoogleTopCampaigns } from '@continuum/contracts';
import type { UseQueryResult } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Check, TriangleAlert } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import type { UiLocale } from '@/i18n/config';
import { cn } from '@/lib/utils';
import { type FigureWindow, figureProps, formatCurrency } from '../../../../format';
import { useGoogleCampaigns } from '../../../google/googleReads';
import { figureWindowOf, windowRangeLabel } from '../../../platforms/googleAdsOverviewModel';
import {
  type GoogleAdsOverviewState,
  useGoogleAdsOverview,
} from '../../../platforms/useGoogleAdsOverview';
import { useBoardLocale, useBoardText } from '../../boardText';
import { ModuleFrame, type ModuleFrameState } from '../../ModuleFrame';
import { BOARD_COLOR } from '../../palette';
import type { BoardModuleProps } from '../../types';
import {
  googleReadBlocked,
  isSmall,
  LENS_WINDOW_DAYS,
  Legend,
  type LegendItem,
  type LensBlocked,
  type LensCards,
  LensEmpty,
  LensHeadline,
  LensLoading,
  LensScope,
  LensTakeaway,
  LensWindowTag,
  NEUTRAL_MARK,
  TipMark,
  useLensCards,
  useLensWindow,
} from './MixAuctionSignalParts';
import { countLabel, findingsOf, shareLabel } from './mixAuctionSignalModel';
import {
  buildMix,
  type GoalStanding,
  goalStanding,
  type MixChannel,
  type MixLine,
  type MixLines,
  type MixModel,
  type MixRow,
  type MixSplit,
  mixHeadlineLine,
  mixHeadlineRow,
  mixTakeaway,
  needsCampaignRead,
} from './mixModel';

const CHANNEL_COLOR: Record<MixChannel, string> = {
  search: BOARD_COLOR.search,
  pmax: BOARD_COLOR.pmax,
  video: BOARD_COLOR.video,
  other: NEUTRAL_MARK,
};

/** A campaign's result bar takes its channel's colour; one the read gave no type keeps the muted
 *  text tone, which still stands apart from the neutral spend bar beside it. */
function resultColor(channel: MixChannel): string {
  return channel === 'other' ? 'var(--muted-foreground)' : CHANNEL_COLOR[channel];
}

const AGREED_TICK = 'color-mix(in srgb, var(--foreground) 55%, transparent)';

export type MixLensState =
  | { status: 'loading' }
  | LensBlocked
  | {
      status: 'ready';
      model: MixModel;
      currency: string | null;
      /** The window and source line under the chart. */
      scope: string;
      figureWindow: FigureWindow;
      /** The days the split covers, beside the title. */
      windowDays: number;
    };

/** What the frame says the lens could show; a split with fewer than two parts is `missing`. */
export function mixFrameState(state: MixLensState): ModuleFrameState {
  if (state.status !== 'ready') return state.status;
  return state.model.kind === 'empty' ? 'missing' : 'ready';
}

type CampaignRead = Pick<UseQueryResult<GoogleTopCampaigns>, 'data' | 'isError' | 'error'>;

/** The lens's state from its reads. The agreed lines stand on the P4 finding alone; the split by
 *  type on the Google tab's read; the split by campaign also on the campaign read. */
export function mixLensState({
  google,
  cards,
  campaigns,
  goal,
  uiLocale = 'en',
  uiTranslate,
}: {
  google: GoogleAdsOverviewState;
  cards: LensCards;
  /** Null when the split by type stands without it. */
  campaigns: CampaignRead | null;
  goal: number | null;
  uiLocale?: UiLocale;
  /** Names the campaign types and the folded tail in the page's language. */
  uiTranslate?: ReturnType<typeof useTranslations<'scale'>>;
}): MixLensState {
  if (cards.status === 'loading') return { status: 'loading' };
  const lineCard =
    cards.status === 'ready' ? (findingsOf(cards.cards, 'course_line_split')[0] ?? null) : null;
  if (lineCard) {
    return {
      status: 'ready',
      model: buildMix({ overview: null, campaigns: null, lineCard, bucket: null, goal: null }),
      currency: lineCard.currency,
      scope: "From the Optimizer's last cycle",
      figureWindow: figureWindowOf(lineCard.window_days),
      windowDays: lineCard.window_days,
    };
  }
  if (google.status === 'loading') return { status: 'loading' };
  if (google.status !== 'ready') {
    return googleReadBlocked(google) ?? { status: 'error', line: 'Google Ads could not be read.' };
  }
  if (campaigns?.isError) {
    return {
      status: 'error',
      line: `The campaigns could not be read: ${campaigns.error?.message ?? 'the read did not answer.'}`,
    };
  }
  if (campaigns && !campaigns.data) return { status: 'loading' };
  const { overview, resultBucket, account } = google;
  return {
    status: 'ready',
    model: buildMix({
      overview,
      campaigns: campaigns?.data ?? null,
      lineCard: null,
      bucket: resultBucket,
      // The goal prices the portfolios' result; with no single one it prices nothing here.
      goal: resultBucket ? goal : null,
      uiTranslate,
    }),
    currency: account.currency,
    scope: `${windowRangeLabel(overview.since, overview.until, uiLocale)} · what Google reports`,
    figureWindow: figureWindowOf(overview.days),
    windowDays: overview.days,
  };
}

export default function MixLens({ ctx, slot }: BoardModuleProps) {
  const uiLocale = useBoardLocale();
  const uiText = useTranslations('scale');
  const readWindow = useLensWindow();
  const google = useGoogleAdsOverview(ctx.brandId, readWindow);
  const cards = useLensCards(ctx.brandId);
  const ready = google.status === 'ready' ? google : null;
  const wantsCampaigns = ready != null && needsCampaignRead(ready.overview);
  const campaigns = useGoogleCampaigns({
    brandId: ctx.brandId,
    customerId: wantsCampaigns && ready ? ready.account.account_id : '',
    resultBucket: ready?.resultBucket ?? null,
    window: readWindow,
  });
  const state = mixLensState({
    google,
    cards,
    campaigns: wantsCampaigns ? campaigns : null,
    goal: ctx.reading.result.goal,
    uiLocale,
    uiTranslate: uiText,
  });
  return <MixLensView reason={slot.reason} size={slot.size} state={state} />;
}

export function MixLensView({
  state,
  size,
  reason,
}: {
  state: MixLensState;
  size: BoardModuleSize;
  reason?: string;
}) {
  const uiText = useTranslations('scale');
  return (
    <ModuleFrame
      action={
        <LensWindowTag
          days={state.status === 'ready' ? state.windowDays : LENS_WINDOW_DAYS}
          testId="mix-window"
        />
      }
      reason={reason}
      size={size}
      state={mixFrameState(state)}
      testId="board-module-mix"
      title={uiText('campaign_mix_b9d96ee')}
    >
      <MixBody size={size} state={state} />
    </ModuleFrame>
  );
}

function MixBody({ state, size }: { state: MixLensState; size: BoardModuleSize }) {
  const word = useBoardText();
  if (state.status === 'loading') return <LensLoading size={size} testId="mix" />;
  if (state.status !== 'ready') return <LensEmpty testId="mix-empty">{word(state.line)}</LensEmpty>;
  const { model, currency, scope, figureWindow } = state;
  if (model.kind === 'empty') return <LensEmpty testId="mix-empty">{word(model.reason)}</LensEmpty>;
  const small = isSmall(size);
  const takeaway = small ? null : mixTakeaway(model, currency);
  return (
    <div className="flex min-w-0 flex-col gap-3" data-kind={model.kind} data-testid="mix-lens">
      {model.kind === 'line' ? (
        <LineView lines={model} small={small} figureWindow={figureWindow} />
      ) : model.kind === 'type' ? (
        <TypeView currency={currency} small={small} split={model} figureWindow={figureWindow} />
      ) : (
        <CampaignView currency={currency} small={small} split={model} figureWindow={figureWindow} />
      )}
      {small ? null : <LensScope>{word(scope)}</LensScope>}
      {takeaway ? <LensTakeaway testId="mix-takeaway">{takeaway}</LensTakeaway> : null}
    </div>
  );
}

type ScaleCopy = ReturnType<typeof useTranslations<'scale'>>;

function SplitHeadline({ split, figureWindow }: { split: MixSplit; figureWindow: FigureWindow }) {
  const uiText = useTranslations('scale');
  const lead = mixHeadlineRow(split);
  if (!lead) return null;
  const figure = figureProps(
    `board.mix.${lead.key}.spend-share`,
    Math.round(lead.spendShare * 100),
    null,
    figureWindow,
    'percent',
  );
  if (lead.resultShare == null) {
    return (
      <LensHeadline
        figure={figure}
        label={uiText('label_share_of_spend_89a114e', { label: lead.label })}
        testId="mix-headline"
        value={shareLabel(lead.spendShare)}
      />
    );
  }
  return (
    <LensHeadline
      figure={figure}
      label={uiText('label_share_of_spend_share_of_result_select_l_6b32a16', {
        label: lead.label,
        result: split.words.copy,
      })}
      testId="mix-headline"
      value={`${shareLabel(lead.spendShare)} → ${shareLabel(lead.resultShare)}`}
    />
  );
}

/** "62% of spend → 8% of leads": a part's two shares, as its row says them. */
function sharesLine(row: MixRow, split: MixSplit, uiText: ScaleCopy): string {
  const share = shareLabel(row.spendShare);
  const result = split.words.copy;
  if (split.results == null) return uiText('share_of_spend_a18c065', { share });
  if (split.results === 0) {
    return uiText('share_of_spend_no_result_select_leads_leads_p_d7ae5ef', { share, result });
  }
  return uiText('share_of_spend_resultshare_of_result_select_l_114aec2', {
    share,
    resultShare: shareLabel(row.resultShare ?? 0),
    result,
  });
}

function costLine(
  row: MixRow,
  split: MixSplit,
  currency: string | null,
  uiText: ScaleCopy,
): string {
  if (row.costPerResult != null) {
    return uiText('cost_per_result_select_leads_lead_purchases_p_5219808', {
      cost: formatCurrency(row.costPerResult, currency),
      result: split.words.copy,
    });
  }
  if (row.results != null) {
    return uiText('no_result_select_leads_lead_purchases_purchas_5e061ec', {
      result: split.words.copy,
    });
  }
  return formatCurrency(row.spend, currency);
}

function GoalBadge({ standing }: { standing: GoalStanding }) {
  const word = useBoardText();
  if (standing.side === 'on') {
    return (
      <Badge data-testid="mix-goal" variant="secondary">
        {word(standing.label)}
      </Badge>
    );
  }
  const under = standing.side === 'under';
  return (
    <Badge data-testid="mix-goal" variant={under ? 'success' : 'destructive'}>
      {under ? <Check aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}
      {word(standing.label)}
    </Badge>
  );
}

// ── By campaign type: the two whole bars and their ribbons ─────────────────────────────────────

type Segment = { row: MixRow; x0: number; x1: number; share: number };

function segmentsOf(rows: readonly MixRow[], shareOf: (row: MixRow) => number): Segment[] {
  let at = 0;
  return rows.map((row) => {
    const share = shareOf(row);
    const segment = { row, x0: at * 100, x1: (at + share) * 100, share };
    at += share;
    return segment;
  });
}

/** A share prints inside its block only from this wide, where it fits with room to spare. */
const INSIDE_LABEL_MIN = 0.14;
/** The 2px surface gap between blocks, in the ribbons' 0–100 units at a lens's usual width. */
const RIBBON_GAP = 0.5;

function ribbonPath(top: Segment, bottom: Segment): string {
  const n = (value: number) => value.toFixed(2);
  const a0 = top.x0;
  const a1 = Math.max(top.x0, top.x1 - RIBBON_GAP);
  const b0 = bottom.x0;
  const b1 = Math.max(bottom.x0, bottom.x1 - RIBBON_GAP);
  return `M${n(a0)} 0C${n(a0)} 5 ${n(b0)} 5 ${n(b0)} 10L${n(b1)} 10C${n(b1)} 5 ${n(a1)} 5 ${n(a1)} 0Z`;
}

function SegmentBar({
  segments,
  measureLabel,
  compact,
  onActive,
}: {
  segments: readonly Segment[];
  /** What a segment's share is of, with its part's name: "Search · share of spend". */
  measureLabel: (label: string) => string;
  compact: boolean;
  onActive: (key: string | null) => void;
}) {
  return (
    <div className={cn('relative w-full', compact ? 'h-4' : 'h-[22px]')}>
      {segments.map((segment, index) =>
        segment.share > 0 ? (
          <TipMark
            className="absolute inset-y-0"
            color={CHANNEL_COLOR[segment.row.channel]}
            delay={index * 0.06}
            fillClassName={compact ? 'inset-x-0 inset-y-1 rounded-full' : 'inset-0 rounded-[4px]'}
            key={segment.row.key}
            label={measureLabel(segment.row.label)}
            onActive={(active) => onActive(active ? segment.row.key : null)}
            style={{
              left: `${segment.x0.toFixed(3)}%`,
              width: `max(2px, calc(${(segment.x1 - segment.x0).toFixed(3)}% - 2px))`,
            }}
            testId="mix-segment"
            value={shareLabel(segment.share)}
          >
            {!compact && segment.share >= INSIDE_LABEL_MIN && segment.row.channel !== 'other' ? (
              <span className="pointer-events-none absolute inset-y-0 left-1.5 flex items-center font-semibold text-white text-xs">
                {shareLabel(segment.share)}
              </span>
            ) : null}
          </TipMark>
        ) : null,
      )}
    </div>
  );
}

function BarCaption({ name, figure }: { name: string; figure: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-xs">
      <span className="font-medium text-foreground">{name}</span>
      <span className="text-muted-foreground tabular-nums">{figure}</span>
    </div>
  );
}

function RibbonChart({
  split,
  currency,
  compact,
}: {
  split: MixSplit;
  currency: string | null;
  compact: boolean;
}) {
  const uiText = useTranslations('scale');
  const reduce = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  const spend = segmentsOf(split.rows, (row) => row.spendShare);
  const results = split.results ? segmentsOf(split.rows, (row) => row.resultShare ?? 0) : null;
  const result = split.words.copy;
  const summary = split.rows
    .map((row) =>
      row.resultShare == null
        ? uiText('label_share_of_spend_0f3d91f', {
            label: row.label,
            share: shareLabel(row.spendShare),
          })
        : uiText('label_share_of_spend_resultshare_of_result_se_0fe958e', {
            label: row.label,
            share: shareLabel(row.spendShare),
            resultShare: shareLabel(row.resultShare),
            result,
          }),
    )
    .join('. ');
  return (
    <figure
      aria-label={uiText('spend_and_result_select_leads_leads_purchases_6679056', {
        result,
        summary,
      })}
      className="min-w-0 space-y-1"
      data-testid="mix-ribbons"
    >
      {compact ? null : (
        <BarCaption figure={formatCurrency(split.spend, currency)} name={uiText('spend_85f3d55')} />
      )}
      <SegmentBar
        compact={compact}
        measureLabel={(label) => uiText('label_share_of_spend_89a114e', { label })}
        onActive={setActive}
        segments={spend}
      />
      {results ? (
        <>
          <svg
            aria-hidden="true"
            className={cn('block w-full', compact ? 'h-3' : 'h-9')}
            preserveAspectRatio="none"
            viewBox="0 0 100 10"
          >
            {spend.map((top, index) => {
              const bottom = results[index];
              if (!bottom || (top.share === 0 && bottom.share === 0)) return null;
              const opacity = active == null ? 0.16 : active === top.row.key ? 0.42 : 0.06;
              return (
                <motion.path
                  animate={{ opacity }}
                  d={ribbonPath(top, bottom)}
                  data-testid="mix-ribbon"
                  fill={CHANNEL_COLOR[top.row.channel]}
                  initial={reduce ? false : { opacity: 0 }}
                  key={top.row.key}
                  transition={{ duration: 0.3, delay: reduce || active != null ? 0 : 0.25 }}
                />
              );
            })}
          </svg>
          <SegmentBar
            compact={compact}
            measureLabel={(label) =>
              uiText('label_share_of_result_select_leads_leads_purc_82fbc76', { label, result })
            }
            onActive={setActive}
            segments={results}
          />
          {compact ? null : (
            <BarCaption
              figure={countLabel(split.results ?? 0)}
              name={uiText('result_select_leads_leads_purchases_purchases_56ee9d1', { result })}
            />
          )}
        </>
      ) : (
        <p className="text-muted-foreground text-xs" data-testid="mix-no-results">
          {split.results === 0
            ? uiText('no_result_select_leads_leads_purchases_purcha_138c082', { result })
            : uiText('no_single_result_is_counted_for_these_campaig_8cffaa1')}
        </p>
      )}
    </figure>
  );
}

function legendOf(split: MixSplit): LegendItem[] {
  return split.rows.map((row) => ({ label: row.label, color: CHANNEL_COLOR[row.channel] }));
}

function TypeRows({ split, currency }: { split: MixSplit; currency: string | null }) {
  const uiText = useTranslations('scale');
  return (
    <ul className="divide-y divide-border/60" data-testid="mix-rows">
      {split.rows.map((row) => {
        const standing = goalStanding(row.costPerResult, split.goal);
        return (
          <li className="flex items-start gap-2 py-1.5 text-xs" data-testid="mix-row" key={row.key}>
            <span
              aria-hidden="true"
              className="mt-1 size-2.5 shrink-0 rounded-[3px]"
              style={{ background: CHANNEL_COLOR[row.channel] }}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate" title={row.label}>
                <span className="font-medium text-foreground">{row.label}</span>
                <span className="text-muted-foreground">
                  {' '}
                  {uiText('count_plural_one_campaign_other_campaigns_c5bb55b', {
                    count: row.campaigns,
                  })}
                </span>
              </p>
              <p className="text-muted-foreground" data-testid="mix-row-shares">
                {sharesLine(row, split, uiText)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="font-semibold tabular-nums" data-testid="mix-row-cost">
                {costLine(row, split, currency, uiText)}
              </span>
              {standing ? <GoalBadge standing={standing} /> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function TypeView({
  split,
  currency,
  small,
  figureWindow,
}: {
  split: MixSplit;
  currency: string | null;
  small: boolean;
  figureWindow: FigureWindow;
}) {
  return (
    <>
      {small ? <SplitHeadline split={split} figureWindow={figureWindow} /> : null}
      <RibbonChart compact={small} currency={currency} split={split} />
      {small ? (
        <Legend items={legendOf(split)} testId="mix-legend" />
      ) : (
        <TypeRows currency={currency} split={split} />
      )}
    </>
  );
}

// ── By campaign: a pair of bars per campaign ───────────────────────────────────────────────────

function CampaignView({
  split,
  currency,
  small,
  figureWindow,
}: {
  split: MixSplit;
  currency: string | null;
  small: boolean;
  figureWindow: FigureWindow;
}) {
  const uiText = useTranslations('scale');
  const rows = small ? split.rows.slice(0, 3) : split.rows;
  const longest = Math.max(
    ...split.rows.flatMap((row) => [row.spendShare, row.resultShare ?? 0]),
    0.0001,
  );
  const width = (share: number) => `${((share / longest) * 100).toFixed(2)}%`;
  const resultInk = resultColor(
    split.rows.find((row) => row.channel !== 'other')?.channel ?? 'other',
  );
  // Beside the results it bought, the spend is context and stays neutral; alone, it is the one
  // series and takes the campaigns' channel colour.
  const spendInk = (row: MixRow) => (split.results ? NEUTRAL_MARK : resultColor(row.channel));
  return (
    <>
      {small ? <SplitHeadline split={split} figureWindow={figureWindow} /> : null}
      <ul className="space-y-2" data-testid="mix-pairs">
        {rows.map((row, index) => {
          const standing = goalStanding(row.costPerResult, split.goal);
          return (
            <li className="min-w-0 space-y-1" data-testid="mix-pair" key={row.key}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="min-w-0 truncate font-medium text-foreground" title={row.label}>
                  {row.label}
                </span>
                <span className="shrink-0 font-semibold tabular-nums" data-testid="mix-row-cost">
                  {costLine(row, split, currency, uiText)}
                </span>
              </div>
              <div className="space-y-0.5">
                <TipMark
                  className="h-3 min-w-[2px]"
                  color={spendInk(row)}
                  delay={index * 0.05}
                  fillClassName="inset-x-0 inset-y-0.5 rounded-full"
                  label={uiText('label_share_of_spend_89a114e', { label: row.label })}
                  style={{ width: width(row.spendShare) }}
                  value={shareLabel(row.spendShare)}
                />
                {row.resultShare != null ? (
                  <TipMark
                    className="h-3 min-w-[2px]"
                    color={resultColor(row.channel)}
                    delay={index * 0.05 + 0.03}
                    fillClassName="inset-x-0 inset-y-0.5 rounded-full"
                    label={uiText('label_share_of_result_select_leads_leads_purc_82fbc76', {
                      label: row.label,
                      result: split.words.copy,
                    })}
                    style={{ width: width(row.resultShare) }}
                    value={shareLabel(row.resultShare)}
                  />
                ) : null}
              </div>
              {small ? null : (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
                  <span data-testid="mix-row-shares">{sharesLine(row, split, uiText)}</span>
                  {standing ? <GoalBadge standing={standing} /> : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {split.results == null ? (
        <p className="text-muted-foreground text-xs" data-testid="mix-no-results">
          {uiText('no_single_result_is_counted_for_these_campaig_8cffaa1')}
        </p>
      ) : null}
      <Legend
        items={[
          {
            label: uiText('share_of_spend_eadd3f9'),
            color: split.results ? NEUTRAL_MARK : resultInk,
          },
          ...(split.results
            ? [
                {
                  label: uiText('share_of_result_select_leads_leads_purchases__5d2b608', {
                    result: split.words.copy,
                  }),
                  color: resultInk,
                },
              ]
            : []),
        ]}
        testId="mix-legend"
      />
    </>
  );
}

// ── By course line: each line's share against the agreed one ──────────────────────────────────

function lineColor(row: MixLine): string {
  if (!row.flagged || row.target == null) return NEUTRAL_MARK;
  return row.share > row.target ? BOARD_COLOR.above : BOARD_COLOR.below;
}

function signedPoints(points: number, uiText: ScaleCopy): string {
  return uiText('points_pts_b97032a', { points: `${points > 0 ? '+' : ''}${points}` });
}

function lineLegend(lines: MixLines, uiText: ScaleCopy): LegendItem[] {
  const items: LegendItem[] = [];
  const off = lines.rows.filter((row) => row.flagged && row.target != null);
  if (off.some((row) => row.share > (row.target ?? 0))) {
    items.push({ label: uiText('over_the_agreed_share_47b7ce7'), color: BOARD_COLOR.above });
  }
  if (off.some((row) => row.share < (row.target ?? 0))) {
    items.push({ label: uiText('under_the_agreed_share_a0d1dfc'), color: BOARD_COLOR.below });
  }
  if (lines.rows.some((row) => !row.flagged)) {
    items.push({ label: uiText('on_the_agreed_split_e4e22c4'), color: NEUTRAL_MARK });
  }
  items.push({ label: uiText('agreed_share_f60c7ab'), color: AGREED_TICK, mark: 'tick' });
  return items;
}

function LineView({
  lines,
  small,
  figureWindow,
}: {
  lines: MixLines;
  small: boolean;
  figureWindow: FigureWindow;
}) {
  const uiText = useTranslations('scale');
  const lead = mixHeadlineLine(lines);
  const top = Math.min(
    1,
    Math.max(...lines.rows.flatMap((row) => [row.share, row.target ?? 0]), 0.0001) * 1.15,
  );
  const at = (share: number) => `${((share / top) * 100).toFixed(2)}%`;
  const rows = small && lead ? [lead] : lines.rows;
  return (
    <>
      {small && lead ? (
        <LensHeadline
          figure={figureProps(
            'board.mix.line.share',
            Math.round(lead.share * 100),
            null,
            figureWindow,
            'percent',
          )}
          label={
            lead.target == null
              ? uiText('label_share_of_spend_89a114e', { label: lead.label })
              : uiText('label_share_of_spend_agreed_share_e6087fb', {
                  label: lead.label,
                  share: shareLabel(lead.target),
                })
          }
          testId="mix-headline"
          value={shareLabel(lead.share)}
        />
      ) : null}
      <ul className="space-y-2.5" data-testid="mix-lines">
        {rows.map((row, index) => (
          <li
            className="min-w-0 space-y-1"
            data-flagged={row.flagged ? 'true' : 'false'}
            data-testid="mix-line"
            key={row.label}
          >
            {small ? null : (
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="min-w-0 truncate font-medium text-foreground" title={row.label}>
                  {row.label}
                </span>
                <span className="shrink-0 tabular-nums" data-testid="mix-line-share">
                  <span className="font-semibold">{shareLabel(row.share)}</span>
                  {row.target == null ? null : (
                    <span className="text-muted-foreground">
                      {' '}
                      {uiText('agreed_share_64c4480', { share: shareLabel(row.target) })}
                    </span>
                  )}
                </span>
              </div>
            )}
            <div className="relative h-3">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 inset-y-[3px] rounded-full bg-muted"
              />
              <TipMark
                className="absolute inset-y-0 left-0 min-w-[2px]"
                color={lineColor(row)}
                delay={index * 0.06}
                fillClassName="inset-x-0 inset-y-[3px] rounded-full"
                label={uiText('label_share_of_spend_89a114e', { label: row.label })}
                style={{ width: at(row.share) }}
                value={shareLabel(row.share)}
              />
              {row.target == null ? null : (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-y-0.5 border-l-[1.5px] border-dashed"
                  data-testid="mix-line-agreed"
                  style={{ left: at(row.target), borderColor: AGREED_TICK }}
                />
              )}
            </div>
            {small ? null : (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
                <span data-testid="mix-line-spend">
                  {formatCurrency(row.spend, lines.currency)}
                </span>
                {row.deviation == null ? null : (
                  <Badge
                    data-testid="mix-line-deviation"
                    variant={row.flagged ? 'destructive' : 'success'}
                  >
                    {row.flagged ? (
                      <TriangleAlert aria-hidden="true" />
                    ) : (
                      <Check aria-hidden="true" />
                    )}
                    {signedPoints(row.deviation, uiText)}
                  </Badge>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Legend items={lineLegend(lines, uiText)} testId="mix-legend" />
    </>
  );
}
