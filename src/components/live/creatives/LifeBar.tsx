'use client';

// F24 — "Cada anuncio tiene una barra que baja con la frecuencia y la caída del CTR o del hook rate.
// En la zona roja aparece una Action sugerida para la bandeja: renovar el creativo o ampliar la
// audiencia." The bar is the Backend's reading of the ad's real series; this draws it, names the
// points each cause took, and in the red zone offers the Optimizer's renewal for the inbox (or
// says plainly that the Optimizer proposes none, or that its task is already open).

import type { CreativeLife, CreativePiece, LiveTone } from '@continuum/contracts';
import { Inbox, Loader2 } from 'lucide-react';
import {
  FigureValue,
  Sparkline,
  TONE_FILL,
  TONE_STROKE,
  TONE_TEXT,
} from '@/components/live/archetypes/primitives';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useCreativeRenewal } from './api';
import { type CreativesLocale, useCreativesCopy } from './copy';

export const ZONE_TONE: Record<CreativeLife['zone'], LiveTone> = {
  green: 'good',
  yellow: 'warning',
  red: 'bad',
  unknown: 'neutral',
};

const points = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** The signal per day (CTR or hook rate), for the sparkline under the bar; a day with no delivery
 *  is a gap, never a 0. */
export function dailySignal(life: CreativeLife): Array<{ t: string; value: number | null }> {
  return life.series.map((day) => ({
    t: day.date,
    value:
      day.impressions > 0
        ? (life.signal === 'hook_rate' ? day.threeSecondViews : day.clicks) / day.impressions
        : null,
  }));
}

export function LifeBar({
  piece,
  brandId,
  locale,
  compact = false,
}: {
  piece: CreativePiece;
  brandId: string;
  locale: CreativesLocale;
  compact?: boolean;
}) {
  const copy = useCreativesCopy();
  const { life } = piece;
  const tone = ZONE_TONE[life.zone];
  const width = life.score === null ? 0 : Math.max(2, life.score);
  const daily = dailySignal(life);
  return (
    <div
      className="flex min-w-0 flex-col gap-1.5"
      data-testid="creative-life"
      data-zone={life.zone}
    >
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className={cn('font-medium', TONE_TEXT[tone])}>{copy.lifeZone[life.zone]}</span>
        <span className="tabular-nums text-muted-foreground">
          {life.score === null ? copy.noMeasure : copy.lifeScore(points(life.score))}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn('h-full rounded-full transition-[width]', TONE_FILL[tone])}
          style={{ width: `${width}%` }}
        />
      </div>
      {life.score === null ? null : (
        <meter className="sr-only" min={0} max={100} value={life.score} aria-label={copy.life}>
          {copy.lifeScore(points(life.score))}
        </meter>
      )}
      {compact ? null : (
        <>
          <p className="text-[11px] text-muted-foreground">{copy.lifeFrom}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <dt className="text-muted-foreground">{life.frequency.label}</dt>
            <dd className="text-right">
              <FigureValue figure={life.frequency} />
            </dd>
            <dt className="text-muted-foreground">{life.signalBefore.label}</dt>
            <dd className="text-right">
              <FigureValue figure={life.signalBefore} />
            </dd>
            <dt className="text-muted-foreground">{life.signalNow.label}</dt>
            <dd className="text-right">
              <FigureValue figure={life.signalNow} />
            </dd>
          </dl>
          {daily.length >= 2 ? (
            <Sparkline points={daily} color={TONE_STROKE[tone]} className="h-6" />
          ) : null}
          <p className="text-[11px] text-muted-foreground">
            {[
              life.penalties.frequency > 0
                ? copy.lostToFrequency(points(life.penalties.frequency))
                : '',
              life.penalties.drop > 0 ? copy.lostToDrop(points(life.penalties.drop)) : '',
              life.drop.note ?? '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </>
      )}
      {life.suggestion ? <RenewalAction piece={piece} brandId={brandId} locale={locale} /> : null}
    </div>
  );
}

/** The red zone's Action: the Optimizer's renewal, sent to the inbox from here. */
export function RenewalAction({
  piece,
  brandId,
  locale,
}: {
  piece: CreativePiece;
  brandId: string;
  locale: CreativesLocale;
}) {
  const copy = useCreativesCopy();
  const renewal = useCreativeRenewal(brandId, locale);
  const suggestion = piece.life.suggestion;
  if (!suggestion) return null;
  const answer = renewal.data;
  return (
    <div
      className="flex flex-col gap-1.5 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs"
      data-testid="creative-renewal"
      data-backing={suggestion.backing}
    >
      <p className="font-medium">{copy.suggestion[suggestion.kind]}</p>
      {suggestion.optimizerReason ? (
        <p className="text-muted-foreground">
          {copy.optimizerSays}: {suggestion.optimizerReason}
        </p>
      ) : null}
      {suggestion.backing === 'recommendation' ? (
        answer?.status === 'filed' ? (
          <p className="text-emerald-700 dark:text-emerald-300" role="status">
            {answer.created ? copy.sentToInbox : copy.alreadyInInbox}
          </p>
        ) : answer ? (
          <p className="text-muted-foreground" role="status">
            {answer.status === 'open_task'
              ? copy.openTask
              : (answer.suggestion.reason ?? copy.noBacking)}
          </p>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={renewal.isPending}
            onClick={() => renewal.mutate(piece.adId)}
          >
            {renewal.isPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Inbox className="size-3.5" aria-hidden />
            )}
            {renewal.isPending ? copy.sending : copy.sendToInbox}
          </Button>
        )
      ) : suggestion.backing === 'open_task' ? (
        <p className="text-muted-foreground">{copy.openTask}</p>
      ) : (
        <p className="text-muted-foreground">
          {copy.noBacking}
          {suggestion.reason ? `: ${suggestion.reason}` : ''}
        </p>
      )}
      {renewal.isError ? (
        <p className="text-destructive" role="alert">
          {copy.renewalFailed}
        </p>
      ) : null}
    </div>
  );
}
