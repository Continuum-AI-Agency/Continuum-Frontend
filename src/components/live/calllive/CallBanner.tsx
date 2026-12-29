'use client';

// «Live está escuchando» (screens 2, 5a and 8): fixed on top of the call's board while the call
// runs, seen on the shared screen too. It says how long the call has been going, where Live hears
// it from (the call's tab and the microphone, each with its level) and has the red «Detener» —
// only for the person who shares; everyone else reads «Ana comparte». When what was shared brings
// no sound, or the tab stays silent while the microphone hears, it turns amber, «Solo te oigo a
// ti», and opens «No oigo a los demás» with the three-step fix.

import { callClockOf } from '@continuum/contracts';
import { useEffect, useState } from 'react';
import { AppWindow, Globe, Mic, Square, TriangleAlert, Video } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CALL_PRIMARY, CALL_STOP } from './CallCards';
import type { OnlyYouReason } from './capture';
import type { CallLiveCopy } from './copy';
import type { CallSourceView } from './session';

export type CallBannerProps = {
  copy: CallLiveCopy;
  /** The stream's own start (server clock), for the minutes into the call. */
  startedAt: string;
  /** This computer listens and shares: sources, levels and «Detener». */
  sharing: boolean;
  /** Who shares, for everyone else («Ana comparte»). */
  sharerName?: string | null;
  tab?: CallSourceView | null;
  mic?: CallSourceView | null;
  levels?: { tab: number; mic: number };
  onlyYou?: OnlyYouReason | null;
  micOnly?: boolean;
  stopping?: boolean;
  phone?: boolean;
  onStop?(): void;
  onChooseTab?(): void;
  onMicOnly?(): void;
  /** A fixed clock (the dev harness's screenshots). */
  nowMs?: number;
};

/** «Meet», «Zoom», «Teams» from the tab's title; else the word for a tab. */
export function sourceName(label: string | undefined, copy: CallLiveCopy): string {
  const text = label ?? '';
  if (/meet/i.test(text)) return 'Meet';
  if (/zoom/i.test(text)) return 'Zoom';
  if (/teams/i.test(text)) return 'Teams';
  return copy.locale === 'es' ? 'Pestaña' : 'Tab';
}

export function LevelBars({ level, quiet = false }: { level: number; quiet?: boolean }) {
  const heights = [0.35, 0.6, 0.85, 0.5];
  return (
    <span aria-hidden="true" className="inline-flex h-3 items-end gap-[2px]" data-testid="call-level">
      {heights.map((height, index) => {
        const on = !quiet && level >= (index + 1) * 0.06;
        return (
          <span
            className={cn(
              'w-[3px] rounded-[1px]',
              quiet
                ? 'h-[2px] bg-[var(--live-ink-faint)]'
                : on
                  ? 'bg-[var(--live-good)]'
                  : 'bg-[color-mix(in_oklab,var(--live-good)_35%,transparent)]',
            )}
            // biome-ignore lint/suspicious/noArrayIndexKey: four fixed bars.
            key={index}
            style={quiet ? undefined : { height: `${Math.round(Math.max(0.25, height) * 100)}%` }}
          />
        );
      })}
    </span>
  );
}

function useClock(startedAt: string, fixed?: number): string {
  const [now, setNow] = useState(() => fixed ?? Date.now());
  useEffect(() => {
    if (fixed !== undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [fixed]);
  const start = Date.parse(startedAt);
  return callClockOf(Number.isNaN(start) ? 0 : ((fixed ?? now) - start) / 1000);
}

export function CallBanner(props: CallBannerProps) {
  const { copy, sharing, phone } = props;
  const clock = useClock(props.startedAt, props.nowMs);
  const amber = sharing && !!props.onlyYou && !props.micOnly;
  const tabQuiet = !props.tab?.hasAudio;
  const [fixOpen, setFixOpen] = useState(true);
  useEffect(() => {
    if (props.onlyYou) setFixOpen(true);
  }, [props.onlyYou]);

  const dot = (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex size-3.5 shrink-0 items-center justify-center rounded-full',
        amber
          ? 'bg-[color-mix(in_oklab,var(--live-chrome-warn)_25%,transparent)]'
          : 'bg-[color-mix(in_oklab,var(--live-bad)_22%,transparent)]',
      )}
    >
      <span className={cn('size-2 rounded-full', amber ? 'bg-[var(--live-chrome-warn)]' : 'bg-[var(--live-bad)]')} />
    </span>
  );

  if (phone || !sharing) {
    return (
      <div
        className="flex w-full items-center gap-2 rounded-[var(--live-radius-lg)] border border-[color-mix(in_oklab,var(--live-bad)_40%,transparent)] bg-[var(--live-surface)] px-3 py-2.5"
        data-testid="call-banner"
        data-sharing={sharing ? 'true' : 'false'}
        role="status"
      >
        {dot}
        <span className="font-semibold text-[var(--live-ink)]">{copy.listeningNow}</span>
        {props.sharerName && !sharing ? (
          <span className="truncate text-sm text-[var(--live-ink-muted)]">· {copy.sharing(props.sharerName)}</span>
        ) : null}
        <span className="ml-auto font-mono font-semibold tabular-nums text-[var(--live-ink)]">{clock}</span>
        {sharing && props.onStop ? (
          <Button size="sm" variant="cta" className={CALL_STOP} onClick={props.onStop} disabled={props.stopping} data-testid="call-stop">
            <Square aria-hidden="true" />
            {props.stopping ? copy.stopping : copy.stop}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center" data-testid="call-banner-wrap">
      <div
        className={cn(
          'flex items-center gap-3 rounded-full border bg-[var(--live-surface)] py-1 pr-1 pl-3 shadow-[0_6px_20px_var(--live-chrome-shadow)]',
          amber
            ? 'border-[color-mix(in_oklab,var(--live-chrome-warn)_55%,transparent)]'
            : 'border-[color-mix(in_oklab,var(--live-bad)_40%,transparent)]',
        )}
        data-testid="call-banner"
        data-sharing="true"
        data-amber={amber ? 'true' : undefined}
        role="status"
      >
        {dot}
        <span
          className={cn('text-sm font-semibold', amber ? 'text-[var(--live-chrome-warn)]' : 'text-[var(--live-ink)]')}
        >
          {amber ? copy.onlyYou : copy.listeningNow}
        </span>
        <span aria-hidden="true" className="h-4 w-px bg-[var(--live-line)]" />
        <span className="font-mono text-sm font-semibold tabular-nums text-[var(--live-ink)]">{clock}</span>
        <span aria-hidden="true" className="h-4 w-px bg-[var(--live-line)]" />
        <span className="flex items-center gap-1.5 text-[12px] text-[var(--live-ink-muted)]">
          {tabQuiet ? <AppWindow className="size-3.5" aria-hidden="true" /> : <Video className="size-3.5" aria-hidden="true" />}
          {tabQuiet ? copy.noSound : sourceName(props.tab?.label, copy)}
          <LevelBars level={props.levels?.tab ?? 0} quiet={tabQuiet} />
        </span>
        <span className="flex items-center gap-1.5 text-[12px] text-[var(--live-ink-muted)]">
          <Mic className="size-3.5" aria-hidden="true" />
          {copy.yourMic}
          <LevelBars level={props.levels?.mic ?? 0} quiet={!props.mic} />
        </span>
        {props.onStop ? (
          <Button
            className={cn(CALL_STOP, 'rounded-full')}
            size="sm"
            variant="cta"
            onClick={props.onStop}
            disabled={props.stopping}
            data-testid="call-stop"
          >
            <Square aria-hidden="true" />
            {props.stopping ? copy.stopping : copy.stop}
          </Button>
        ) : null}
      </div>
      {amber && fixOpen ? (
        <div
          className="absolute top-full z-30 mt-3 flex w-[460px] max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-[var(--live-radius-lg)] border border-[var(--live-line)] bg-[var(--live-surface)] p-5 shadow-[0_12px_32px_var(--live-chrome-shadow)]"
          data-testid="call-not-hearing"
          role="dialog"
          aria-label={copy.notHearTitle}
        >
          <p className="flex items-center gap-2 font-semibold text-[var(--live-ink)]">
            <TriangleAlert className="size-4 text-[var(--live-chrome-warn)]" aria-hidden="true" />
            {copy.notHearTitle}
          </p>
          <p className="text-sm text-[var(--live-ink-muted)]">
            {props.onlyYou === 'tab_silent' ? copy.notHearSilent : copy.notHearWindow}
          </p>
          <div className="grid grid-cols-2 gap-2 text-[13px]">
            <span className="flex items-center gap-2 rounded-[var(--live-radius-md)] border border-[var(--live-line)] px-3 py-2 text-[var(--live-ink)]">
              <AppWindow className="size-4 text-[var(--live-bad-ink)]" aria-hidden="true" />
              {copy.notHearSharedNoSound}
            </span>
            <span className="flex items-center gap-2 rounded-[var(--live-radius-md)] border border-[var(--live-line)] px-3 py-2 text-[var(--live-ink)]">
              <Mic className="size-4 text-[var(--live-good-ink)]" aria-hidden="true" />
              {copy.notHearMicGood}
            </span>
          </div>
          <p className="text-sm font-semibold text-[var(--live-ink)]">{copy.notHearFix}</p>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-[var(--live-ink)]">
            {copy.notHearSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="text-sm text-[var(--live-ink-muted)]">{copy.notHearTeams}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="cta" className={CALL_PRIMARY} onClick={props.onChooseTab} data-testid="call-choose-tab">
              <Globe aria-hidden="true" />
              {copy.chooseTab}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setFixOpen(false);
                props.onMicOnly?.();
              }}
              data-testid="call-mic-only"
            >
              {copy.micOnly}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
