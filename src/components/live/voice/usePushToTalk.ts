'use client';

// Hold to record: the microphone opens on press and the recording ends on release, or at the
// limit (LIVE_VOICE_LIMITS.maxAudioSeconds). A release that lands before the microphone opened
// records nothing; a recording shorter than MIN_SECONDS is a slip of the finger and is dropped.

import { LIVE_VOICE_LIMITS } from '@continuum/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

export type PushToTalkPhase = 'idle' | 'starting' | 'recording';
export type PushToTalkError = 'mic_denied' | 'unsupported';

export const MIN_SECONDS = 0.4;
const TICK_MS = 200;
const performanceNow = () => performance.now();

/** The first container this browser records in: webm/opus, then ogg/opus, then its default. */
export function recordingTypeOf(
  isSupported: (type: string) => boolean = (type) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type),
): string | undefined {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((type) => {
    try {
      return isSupported(type);
    } catch {
      return false;
    }
  });
}

export function micErrorOf(error: unknown): PushToTalkError {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'mic_denied' : 'unsupported';
}

export function usePushToTalk({
  onRecorded,
  maxSeconds = LIVE_VOICE_LIMITS.maxAudioSeconds,
  now = performanceNow,
}: {
  onRecorded: (audio: Blob, durationSec: number) => void;
  maxSeconds?: number;
  now?: () => number;
}) {
  const [phase, setPhase] = useState<PushToTalkPhase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<PushToTalkError | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const startedAt = useRef(0);
  const releasedEarly = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const deliver = useRef(onRecorded);
  deliver.current = onRecorded;

  const closeMic = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    for (const track of stream.current?.getTracks() ?? []) track.stop();
    stream.current = null;
  }, []);

  const stop = useCallback(() => {
    const active = recorder.current;
    if (!active) {
      releasedEarly.current = true;
      return;
    }
    recorder.current = null;
    if (active.state !== 'inactive') active.stop();
  }, []);

  const start = useCallback(async () => {
    if (recorder.current || stream.current) return;
    setError(null);
    releasedEarly.current = false;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('unsupported');
      return;
    }
    setPhase('starting');
    let opened: MediaStream;
    try {
      opened = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (failure) {
      setPhase('idle');
      setError(micErrorOf(failure));
      return;
    }
    stream.current = opened;
    if (releasedEarly.current) {
      closeMic();
      setPhase('idle');
      return;
    }
    const type = recordingTypeOf();
    const next = new MediaRecorder(opened, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    next.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    next.onstop = () => {
      const durationSec = Math.min(maxSeconds, (now() - startedAt.current) / 1000);
      closeMic();
      setPhase('idle');
      setElapsed(0);
      if (durationSec < MIN_SECONDS || chunks.length === 0) return;
      deliver.current(
        new Blob(chunks, { type: next.mimeType || type || 'audio/webm' }),
        durationSec,
      );
    };
    recorder.current = next;
    startedAt.current = now();
    setElapsed(0);
    next.start();
    setPhase('recording');
    timer.current = setInterval(() => {
      const seconds = (now() - startedAt.current) / 1000;
      setElapsed(Math.min(maxSeconds, seconds));
      if (seconds >= maxSeconds) stop();
    }, TICK_MS);
  }, [closeMic, maxSeconds, now, stop]);

  useEffect(
    () => () => {
      const active = recorder.current;
      recorder.current = null;
      if (active) {
        active.onstop = null;
        if (active.state !== 'inactive') active.stop();
      }
      closeMic();
    },
    [closeMic],
  );

  return { phase, elapsed, error, start, stop, maxSeconds };
}

/** m:ss */
export function clockOf(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
