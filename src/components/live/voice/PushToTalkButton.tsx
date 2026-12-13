'use client';

// The chat box's push-to-talk (stage 6 §4): hold the microphone to record (at most a minute, with
// the time showing), release to transcribe, and the words land in the chat box for the person to
// read before they send. Nothing is sent to Jaina from here. Mouse, touch and keyboard (Space or
// Enter held) all work; the pointer is captured so a release outside the button still ends it.

import { LIVE_VOICE_LIMITS, type LiveLocale } from '@continuum/contracts';
import { Loader2, Mic } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, type PointerEvent, useCallback, useState } from 'react';
import { Button } from '@/components/ui/button';
import { type LiveVoiceFailure, useTranscribeRecording, voiceFailureOf } from '@/lib/live/voice';
import { cn } from '@/lib/utils';
import { clockOf, type PushToTalkError, usePushToTalk } from './usePushToTalk';

export type PushToTalkButtonProps = {
  brandId: string;
  /** The language the person speaks in (the chat's). */
  language: LiveLocale;
  /** What was said, to put in the chat box for review. */
  onTranscript: (text: string) => void;
  disabled?: boolean;
  className?: string;
};

type Notice = PushToTalkError | LiveVoiceFailure | 'nothing_heard';

const NOTICE_KEY = {
  mic_denied: 'live_voice_mic_denied',
  unsupported: 'live_voice_unsupported',
  not_connected: 'live_voice_not_connected',
  rate_limited: 'live_voice_rate_limited',
  too_long: 'live_voice_too_long',
  no_brief: 'live_voice_failed',
  failed: 'live_voice_failed',
  nothing_heard: 'live_voice_nothing_heard',
} as const satisfies Record<Notice, string>;

const HOLD_KEYS = new Set([' ', 'Enter']);

export function PushToTalkButton({
  brandId,
  language,
  onTranscript,
  disabled = false,
  className,
}: PushToTalkButtonProps) {
  const t = useTranslations('dashboard');
  const transcribe = useTranscribeRecording(brandId, language);
  const [notice, setNotice] = useState<Notice | null>(null);

  const onRecorded = useCallback(
    (audio: Blob, durationSec: number) => {
      if (audio.size > LIVE_VOICE_LIMITS.maxAudioBytes) {
        setNotice('too_long');
        return;
      }
      transcribe.mutate(
        { audio, durationSec },
        {
          onSuccess: (result) => {
            const text = result.text.trim();
            if (!text) setNotice('nothing_heard');
            else onTranscript(text);
          },
          onError: (error) => setNotice(voiceFailureOf(error)),
        },
      );
    },
    [onTranscript, transcribe],
  );

  const talk = usePushToTalk({ onRecorded });
  const recording = talk.phase === 'recording';
  const busy = transcribe.isPending;
  const shown: Notice | null = talk.error ?? notice;

  const begin = () => {
    if (disabled || busy) return;
    setNotice(null);
    void talk.start();
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    begin();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!HOLD_KEYS.has(event.key)) return;
    event.preventDefault();
    if (!event.repeat) begin();
  };
  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!HOLD_KEYS.has(event.key)) return;
    event.preventDefault();
    talk.stop();
  };

  const label = busy
    ? t('live_voice_transcribing')
    : recording
      ? t('live_voice_recording')
      : t('live_voice_hold');

  return (
    <span className={cn('relative inline-flex shrink-0 items-center gap-1.5', className)}>
      {recording ? (
        <span
          className="text-[11px] font-medium tabular-nums text-[var(--live-primary)]"
          data-testid="live-voice-timer"
          aria-live="off"
        >
          {t('live_voice_timer', {
            elapsed: clockOf(talk.elapsed),
            max: clockOf(talk.maxSeconds),
          })}
        </span>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        title={label}
        aria-pressed={recording}
        disabled={disabled || busy}
        onPointerDown={onPointerDown}
        onPointerUp={talk.stop}
        onPointerCancel={talk.stop}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={talk.stop}
        onContextMenu={(event) => event.preventDefault()}
        className={cn(
          'relative touch-none text-[var(--live-ink-muted)] hover:text-[var(--live-primary)]',
          recording &&
            'bg-[var(--live-primary)] text-[var(--live-on-primary)] hover:bg-[var(--live-primary)] hover:text-[var(--live-on-primary)]',
        )}
        data-testid="live-voice-talk"
        data-phase={busy ? 'transcribing' : talk.phase}
      >
        {recording ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-ping rounded-lg bg-[var(--live-primary)] opacity-30 motion-reduce:animate-none"
          />
        ) : null}
        {busy ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Mic className="relative size-4" aria-hidden="true" />
        )}
      </Button>
      {shown ? (
        <span
          role="alert"
          className="absolute right-0 bottom-full mb-2 w-max max-w-64 rounded-md bg-popover px-2 py-1 text-[11.5px] text-[var(--live-ink)] shadow-md"
          data-testid="live-voice-notice"
          data-notice={shown}
        >
          {t(NOTICE_KEY[shown])}
        </span>
      ) : null}
    </span>
  );
}
