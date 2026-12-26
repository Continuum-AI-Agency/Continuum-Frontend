'use client';

// Sentinel (WI-552) on the Watchman page: the brand's ops-signal episodes and where each stands
// with the Control Plane. Staff-only internal data: the Backend answers anyone else with 403, and
// then this panel renders nothing at all (no card, no toast).

import type {
  SentinelDeliveryOutcome,
  SentinelDeliveryReceipt,
  SentinelDeliveryState,
  SentinelEpisode,
  SentinelEvaluation,
  SentinelHoldReason,
  SentinelResolveReason,
  SentinelSignalSupport,
  SentinelSignalType,
} from '@continuum/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  ChevronDown,
  CircleCheck,
  CircleMinus,
  CirclePause,
  CircleQuestionMark,
  CircleX,
  Clock,
  type IconComponent,
  TriangleAlert,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useUiErrorMessage } from '@/i18n/errors';
import { ApiError } from '@/lib/api/errors';
import { relativeTime } from '@/lib/live/format';
import { watchmanQueryKeys, watchmanReads } from '@/lib/watchman/api';

type AutomationsText = ReturnType<typeof useTranslations<'automations'>>;
type BadgeVariant = 'success' | 'warning' | 'destructive' | 'muted' | 'secondary';

const PROVIDER_NAMES: Record<string, string> = {
  meta: 'Meta',
  facebook: 'Facebook',
  instagram: 'Instagram',
  google: 'Google',
  google_ads: 'Google Ads',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  x: 'X',
};

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

const shortId = (id: string) => id.slice(0, 8);
const absolute = (iso: string, locale: string) => new Date(iso).toLocaleString(locale);
const compact = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);

function signalTitle(uiText: AutomationsText, signal: SentinelSignalType): string {
  const titles: Record<SentinelSignalType, string> = {
    onboarding_inactive: uiText('no_client_visit_in_3_days_6e1ad61'),
    meta_connect_stuck: uiText('meta_connection_stuck_b853dce'),
    context_unanswered: uiText('context_questions_unanswered_2cea574'),
    creative_awaiting_approval: uiText('post_waiting_for_client_approval_8f660c2'),
    connection_broken: uiText('connection_broken_b215341'),
  };
  return titles[signal];
}

/** The detector's value in words: days inactive, why Meta is stuck, which connections broke. */
function signalDetail(
  uiText: AutomationsText,
  signal: SentinelSignalType,
  value: Record<string, unknown>,
): string | null {
  if (signal === 'onboarding_inactive') {
    const days = num(value.days_inactive);
    if (days === null) return null;
    return value.never_seen === true
      ? uiText('no_client_visit_since_the_brand_was_created_d_796083f', { days })
      : uiText('days_plural_one_day_other_days_without_a_clie_841ec52', { days });
  }
  if (signal === 'meta_connect_stuck') {
    const reason =
      value.stuck_reason === 'not_finished'
        ? uiText('connection_started_and_never_finished_348055e')
        : value.stuck_reason === 'failed'
          ? uiText('connection_attempt_failed_a99fc2e')
          : uiText('connected_but_no_page_or_ad_account_was_picke_f200d0e');
    const hours = num(value.hours_stuck);
    return hours === null
      ? reason
      : `${reason} · ${uiText('stuck_for_hours_plural_one_hour_other_hours_7776867', { hours })}`;
  }
  if (signal === 'connection_broken' && Array.isArray(value.providers)) {
    const providers = value.providers
      .filter((p): p is string => typeof p === 'string')
      .map((p) => PROVIDER_NAMES[p] ?? p)
      .join(', ');
    return providers ? uiText('needs_sign_in_again_providers_01d8813', { providers }) : null;
  }
  return null;
}

function resolveReasonLabel(uiText: AutomationsText, reason: SentinelResolveReason | null): string {
  if (reason === 'cleared') return uiText('resolved_cleared_35c1083');
  if (reason === 'aged_out') return uiText('resolved_aged_out_of_the_first_month_143e52f');
  if (reason === 'brand_inactive') return uiText('resolved_brand_went_inactive_7840a49');
  return uiText('resolved_5be3c2c');
}

function holdReasonLabel(uiText: AutomationsText, reason: SentinelHoldReason): string {
  const labels: Record<SentinelHoldReason, string> = {
    delivery_disabled: uiText('live_delivery_is_off_d84a53f'),
    not_configured: uiText('the_control_plane_is_not_configured_86569b6'),
    awaiting_mapping: uiText('waiting_for_account_mapping_dea5fe1'),
    unreconcilable: uiText('needs_a_manual_check_in_review_8dbbb70'),
  };
  return labels[reason];
}

function deliveryLabel(
  uiText: AutomationsText,
  state: SentinelDeliveryState,
  holdReason: SentinelHoldReason | null,
): { text: string; variant: BadgeVariant; Icon: IconComponent } {
  switch (state) {
    case 'delivered':
      return {
        text: uiText('delivered_to_control_plane_cf05cc7'),
        variant: 'success',
        Icon: CircleCheck,
      };
    case 'held':
      return {
        text: holdReason
          ? uiText('held_reason_c036f27', { reason: holdReasonLabel(uiText, holdReason) })
          : uiText('held_85cd61f'),
        variant: holdReason === 'unreconcilable' ? 'destructive' : 'warning',
        Icon: holdReason === 'unreconcilable' ? TriangleAlert : CirclePause,
      };
    case 'failed':
      return { text: uiText('failed_will_retry_49cd933'), variant: 'destructive', Icon: CircleX };
    case 'ambiguous':
      return {
        text: uiText('unconfirmed_reconciling_adfabbc'),
        variant: 'warning',
        Icon: CircleQuestionMark,
      };
    case 'skipped':
      return {
        text: uiText('not_sent_the_opening_was_never_delivered_8510c3f'),
        variant: 'muted',
        Icon: CircleMinus,
      };
    default:
      return { text: uiText('pending_331551b'), variant: 'muted', Icon: Clock };
  }
}

/** Lower is more urgent: what an operator must act on comes first, settled work last. */
function deliveryUrgency(state: SentinelDeliveryState | null, hold: SentinelHoldReason | null) {
  if (state === 'failed' || (state === 'held' && hold === 'unreconcilable')) return 0;
  if (state === 'ambiguous') return 1;
  if (state === 'held') return 2;
  if (state === 'pending') return 3;
  return 4;
}

const episodeUrgency = (e: SentinelEpisode) =>
  Math.min(
    deliveryUrgency(e.open_delivery, e.hold_reason),
    deliveryUrgency(e.resolve_delivery, e.hold_reason),
  );

/** Failed, unconfirmed, or held for a manual check: the episodes an operator has to look at. */
const needsAttention = (e: SentinelEpisode) => episodeUrgency(e) <= 1;

function outcomeLabel(uiText: AutomationsText, outcome: SentinelDeliveryOutcome): string {
  const labels: Record<SentinelDeliveryOutcome, string> = {
    accepted: uiText('accepted_a00fb0c'),
    rejected: uiText('rejected_aea4a04'),
    error: uiText('error_54a0e8c'),
    timeout: uiText('timed_out_9718cc7'),
    ambiguous: uiText('unconfirmed_3229d16'),
  };
  return labels[outcome];
}

const phaseLabel = (uiText: AutomationsText, phase: 'open' | 'resolve') =>
  phase === 'open' ? uiText('opening_f4b13e9') : uiText('resolution_d4055fa');

const newestFirst = (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? '');

export function SentinelEpisodes({ brandId }: { brandId: string }) {
  const uiText = useTranslations('automations');
  const getUiErrorMessage = useUiErrorMessage();
  const list = useQuery({
    queryKey: watchmanQueryKeys.part(brandId, 'sentinel'),
    queryFn: () => watchmanReads.sentinelEpisodes(brandId),
    retry: (count, error) => !isForbidden(error) && count < 2,
  });

  if (list.isPending || (list.isError && isForbidden(list.error))) return null;
  if (list.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{uiText('could_not_load_sentinel_signals_ec2b34c')}</CardTitle>
          <CardDescription>{getUiErrorMessage(list.error)}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { episodes, signals, delivery_enabled: deliveryEnabled } = list.data;
  const open = episodes
    .filter((e) => e.status === 'open')
    .sort(
      (a, b) =>
        episodeUrgency(a) - episodeUrgency(b) || newestFirst(a.first_seen_at, b.first_seen_at),
    );
  const resolved = episodes
    .filter((e) => e.status === 'resolved')
    .sort((a, b) => newestFirst(a.resolved_at, b.resolved_at));
  const unsupported = signals.filter((s) => !s.supported);
  const attention = episodes.filter(needsAttention).length;

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {uiText('sentinel_ops_signals_50854bf')}
          <Badge variant={deliveryEnabled ? 'success' : 'muted'}>
            {deliveryEnabled
              ? uiText('live_delivery_on_63a2e6f')
              : uiText('live_delivery_off_089a3e1')}
          </Badge>
          {attention > 0 ? (
            <Badge variant="destructive" data-testid="sentinel-attention">
              <TriangleAlert aria-hidden="true" />
              {uiText('count_plural_one_needs_attention_other_need_a_032132d', {
                count: attention,
              })}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          {uiText('continuum_staff_only_what_sentinel_noticed_fo_7b940d3')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {episodes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {uiText('no_sentinel_signals_for_this_brand_4ba444e')}
          </p>
        ) : (
          <>
            <EpisodeGroup title={uiText('open_signals_5de5786')} episodes={open} />
            <EpisodeGroup title={uiText('resolved_signals_2a75fb4')} episodes={resolved} />
          </>
        )}
        <UnsupportedSignals signals={unsupported} />
        <Evaluation brandId={brandId} />
      </CardContent>
    </Card>
  );
}

function EpisodeGroup({ title, episodes }: { title: string; episodes: SentinelEpisode[] }) {
  if (episodes.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        {title}
        <span className="text-xs text-muted-foreground tabular-nums">{episodes.length}</span>
      </h3>
      <ul className="divide-y border-y">
        {episodes.map((episode) => (
          <EpisodeRow key={episode.id} episode={episode} />
        ))}
      </ul>
    </section>
  );
}

function EpisodeRow({ episode }: { episode: SentinelEpisode }) {
  const uiText = useTranslations('automations');
  const locale = useLocale();
  const isOpen = episode.status === 'open';
  const detail = signalDetail(uiText, episode.signal_type, episode.value);
  const errorReason =
    episode.signal_type === 'meta_connect_stuck' && typeof episode.value.error_reason === 'string'
      ? episode.value.error_reason
      : null;
  return (
    <li className="py-3" data-testid="sentinel-episode">
      <div className="flex items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">{signalTitle(uiText, episode.signal_type)}</p>
          {detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
          {errorReason ? (
            <p className="break-words font-mono text-xs text-muted-foreground">{errorReason}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            <Tooltip>
              <TooltipTrigger
                render={
                  <time dateTime={episode.first_seen_at} className="cursor-default">
                    {uiText('first_seen_when_5a41ed5', {
                      when: relativeTime(episode.first_seen_at, locale) ?? '—',
                    })}
                  </time>
                }
              />
              <TooltipContent>{absolute(episode.first_seen_at, locale)}</TooltipContent>
            </Tooltip>
          </p>
        </div>
        {isOpen ? null : (
          <Badge variant="secondary" className="max-w-[45%] whitespace-normal text-end">
            {resolveReasonLabel(uiText, episode.resolve_reason)}
          </Badge>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <DeliveryBadge
          phase={isOpen ? null : 'open'}
          state={episode.open_delivery}
          holdReason={episode.hold_reason}
          candidateId={episode.cp_open_candidate_id}
        />
        {!isOpen && episode.resolve_delivery ? (
          <DeliveryBadge
            phase="resolve"
            state={episode.resolve_delivery}
            holdReason={episode.hold_reason}
            candidateId={episode.cp_resolved_candidate_id}
          />
        ) : null}
      </div>
      <Receipts receipts={episode.deliveries} />
    </li>
  );
}

function DeliveryBadge({
  phase,
  state,
  holdReason,
  candidateId,
}: {
  phase: 'open' | 'resolve' | null;
  state: SentinelDeliveryState;
  holdReason: SentinelHoldReason | null;
  candidateId: string | null;
}) {
  const uiText = useTranslations('automations');
  const { text, variant, Icon } = deliveryLabel(uiText, state, holdReason);
  return (
    <Badge
      variant={variant}
      className="max-w-full justify-start whitespace-normal text-start"
      data-testid="sentinel-delivery"
    >
      <Icon aria-hidden="true" />
      {phase ? <span className="text-muted-foreground">{phaseLabel(uiText, phase)}:</span> : null}
      {text}
      {state === 'delivered' && candidateId ? (
        <span className="font-mono" title={candidateId}>
          {shortId(candidateId)}
        </span>
      ) : null}
    </Badge>
  );
}

function Receipts({ receipts }: { receipts: SentinelDeliveryReceipt[] }) {
  const uiText = useTranslations('automations');
  const locale = useLocale();
  if (receipts.length === 0) return null;
  return (
    <Collapsible className="mt-2">
      <CollapsibleTrigger className="group flex items-center gap-1 rounded-sm text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronDown className="size-3 transition-transform group-data-[panel-open]:rotate-180" />
        {uiText('count_plural_0_no_delivery_attempts_one_deliv_ba20c4d', {
          count: receipts.length,
        })}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="mt-2 divide-y rounded-md border bg-muted/30 text-xs">
          {receipts.map((receipt) => (
            <li
              key={receipt.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-2.5 py-1.5"
              data-testid="sentinel-receipt"
            >
              <span className="font-medium">
                {phaseLabel(uiText, receipt.phase)} ·{' '}
                {uiText('attempt_attempt_139950f', { attempt: receipt.attempt })}
                {receipt.reconcile ? (
                  <span className="ml-1 font-normal text-muted-foreground">
                    ({uiText('replay_ac203c9')})
                  </span>
                ) : null}
              </span>
              <span>{outcomeLabel(uiText, receipt.outcome)}</span>
              {receipt.candidate_id ? (
                <span className="font-mono" title={receipt.candidate_id}>
                  {shortId(receipt.candidate_id)}
                </span>
              ) : null}
              <time
                dateTime={receipt.started_at}
                title={absolute(receipt.started_at, locale)}
                className="ms-auto text-muted-foreground tabular-nums"
              >
                {compact(receipt.started_at, locale)}
              </time>
              {receipt.error ? (
                <span className="w-full break-words font-mono text-muted-foreground">
                  {receipt.error}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}

function UnsupportedSignals({ signals }: { signals: SentinelSignalSupport[] }) {
  const uiText = useTranslations('automations');
  if (signals.length === 0) return null;
  return (
    <section className="space-y-1.5" aria-label={uiText('not_measured_yet_baf7f6c')}>
      <h3 className="text-sm font-medium">{uiText('not_measured_yet_baf7f6c')}</h3>
      <ul className="space-y-1 text-xs text-muted-foreground">
        {signals.map((signal) => (
          <li key={signal.signal_type}>
            <span className="font-medium text-foreground">
              {signalTitle(uiText, signal.signal_type)}
            </span>
            {signal.why ? ` — ${signal.why}` : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Evaluation({ brandId }: { brandId: string }) {
  const uiText = useTranslations('automations');
  const getUiErrorMessage = useUiErrorMessage();
  const evaluate = useMutation({ mutationFn: () => watchmanReads.sentinelEvaluate(brandId) });
  return (
    <section className="space-y-2 border-t pt-4">
      <Button
        size="sm"
        variant="outline"
        disabled={evaluate.isPending}
        onClick={() => evaluate.mutate()}
      >
        {evaluate.isPending ? uiText('evaluating_f46f468') : uiText('preview_next_run_e4886ed')}
      </Button>
      {evaluate.isError ? (
        <p className="flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300" role="alert">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {uiText('the_evaluation_did_not_run_ca65eb6')}: {getUiErrorMessage(evaluate.error)}
          </span>
        </p>
      ) : null}
      {evaluate.data ? <EvaluationResult evaluation={evaluate.data} /> : null}
    </section>
  );
}

function EvaluationResult({ evaluation }: { evaluation: SentinelEvaluation }) {
  const uiText = useTranslations('automations');
  const locale = useLocale();
  const failedScans = evaluation.signals
    .filter((s) => s.scan === 'failed')
    .map((s) => signalTitle(uiText, s.signal_type));
  return (
    <div className="space-y-2 text-xs" data-testid="sentinel-evaluation">
      <p className="text-muted-foreground">
        {uiText('dry_run_at_when_nothing_was_sent_2d01058', {
          when: new Date(evaluation.evaluated_at).toLocaleTimeString(locale),
        })}
      </p>
      {failedScans.length > 0 ? (
        <p className="flex items-start gap-1.5 text-red-700 dark:text-red-300">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {uiText('could_not_check_signals_7c7bf4d', { signals: failedScans.join(', ') })}
        </p>
      ) : null}
      {evaluation.planned.length === 0 ? (
        <p>{uiText('a_live_run_would_send_nothing_now_f668c18')}</p>
      ) : (
        <ul className="divide-y border-y">
          {evaluation.planned.map((plan) => (
            <li key={plan.idempotency_key} className="py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {phaseLabel(uiText, plan.phase)} · {signalTitle(uiText, plan.signal_type)}
                </span>
                <Badge variant={plan.would_send ? 'success' : 'warning'}>
                  {plan.would_send ? (
                    <CircleCheck aria-hidden="true" />
                  ) : (
                    <CirclePause aria-hidden="true" />
                  )}
                  {plan.would_send
                    ? uiText('would_send_d5d46ea')
                    : plan.hold_reason
                      ? uiText('would_hold_reason_f27b843', {
                          reason: holdReasonLabel(uiText, plan.hold_reason),
                        })
                      : uiText('would_hold_9917de6')}
                </Badge>
              </div>
              <p className="mt-1 text-muted-foreground">{plan.statement}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
