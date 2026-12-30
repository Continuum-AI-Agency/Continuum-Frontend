'use client';

// "Escuchar resumen" (stage 6 §4): the home brief read aloud in Jaina's voice.
// Nothing is read until the person presses it. While the audio plays, the figure being spoken is
// published (spokenFigure.ts) from the brief's cues, so BriefHeadline lights it up; pausing,
// ending or leaving the page clears it.

import type { LiveLocale } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Spinner, Volume2 } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { audioSourceOf, cueAt, useVoiceBrief, voiceFailureOf } from '@/lib/live/voice';
import { cn } from '@/lib/utils';
import { setSpokenFigure } from './spokenFigure';

export type BriefListenButtonProps = {
  brandId: string;
  locale: LiveLocale;
  className?: string;
  /** The one-word label («Escuchar», «Pausar») beside a long title (Ahora); it reads the full name. */
  short?: boolean;
};

const FAILURE_KEY = {
  rate_limited: 'live_voice_rate_limited',
  no_brief: 'live_voice_no_brief',
  too_long: 'live_voice_failed',
  failed: 'live_voice_failed',
} as const;

export function BriefListenButton({
  brandId,
  locale,
  className,
  short = false,
}: BriefListenButtonProps) {
  const t = useTranslations('dashboard');
  const [asked, setAsked] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const brief = useVoiceBrief(brandId, locale, asked);
  const audio = useRef<HTMLAudioElement | null>(null);
  const frame = useRef<number | null>(null);
  const cues = brief.data?.cues;
  const source = brief.data ? audioSourceOf(brief.data.audio) : null;

  useEffect(() => {
    if (!playing || !cues) return;
    const follow = () => {
      const element = audio.current;
      if (element) setSpokenFigure(cueAt(cues, element.currentTime * 1000));
      frame.current = requestAnimationFrame(follow);
    };
    frame.current = requestAnimationFrame(follow);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      setSpokenFigure(null);
    };
  }, [playing, cues]);

  // Once the audio arrives after the first press, it starts on its own.
  useEffect(() => {
    if (!asked || !source || !audio.current) return;
    if (audio.current.dataset.started === source) return;
    audio.current.dataset.started = source;
    audio.current.play().catch(() => setBlocked(true));
  }, [asked, source]);

  useEffect(() => () => setSpokenFigure(null), []);

  const toggle = () => {
    setBlocked(false);
    if (!asked) {
      setAsked(true);
      return;
    }
    const element = audio.current;
    if (!element || !source) return;
    if (element.paused) element.play().catch(() => setBlocked(true));
    else element.pause();
  };

  const loading = asked && brief.isPending;
  const failure = brief.isError ? voiceFailureOf(brief.error) : null;
  const full = loading
    ? t('live_voice_loading')
    : playing
      ? t('live_voice_pause')
      : t('live_voice_listen');
  // Short, the label keeps its width while the audio loads (the spinner says it), so the title
  // beside it does not reflow.
  const label = !short
    ? full
    : playing
      ? t('live_voice_pause_short')
      : t('live_voice_listen_short');

  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(
          'h-7 gap-1.5 px-2 text-xs text-[var(--live-ink-muted)] hover:text-[var(--live-primary)]',
          playing && 'text-[var(--live-primary)]',
        )}
        aria-label={short ? full : undefined}
        aria-pressed={playing}
        aria-busy={loading}
        disabled={loading}
        onClick={toggle}
        data-testid="live-voice-brief"
        data-state={loading ? 'loading' : playing ? 'playing' : 'idle'}
      >
        {loading ? (
          <Spinner
            className="size-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : playing ? (
          <Pause className="size-3.5" aria-hidden="true" />
        ) : asked && source ? (
          <Play className="size-3.5" aria-hidden="true" />
        ) : (
          <Volume2 className="size-3.5" aria-hidden="true" />
        )}
        {label}
      </Button>
      {failure ? (
        <span
          role="alert"
          className="text-[11.5px] text-[var(--live-ink-muted)]"
          data-testid="live-voice-brief-error"
          data-failure={failure}
        >
          {t(FAILURE_KEY[failure])}
        </span>
      ) : blocked ? (
        <span role="status" className="text-[11.5px] text-[var(--live-ink-muted)]">
          {t('live_voice_press_play')}
        </span>
      ) : null}
      {source ? (
        // biome-ignore lint/a11y/useMediaCaption: the words spoken are the brief shown on the page.
        <audio
          ref={audio}
          src={source}
          preload="auto"
          hidden
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          data-testid="live-voice-brief-audio"
        />
      ) : null}
    </span>
  );
}
