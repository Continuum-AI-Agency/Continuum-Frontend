'use client';

// The header's sign that a call is live, shown while the Agency sheet is closed (the call's canvas
// is on screen): it says whether the microphone is still listening, stops it in one click, and
// reopens the call's panel. Switching to another brand stops the microphone: the words of one
// brand's call must never reach another's.

import { useEffect, useState } from 'react';
import { MicOff, Radio } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { callLiveCopy, useCallLiveLocale } from './copy';
import { type CallLiveSession, sharedCallLiveSession, useCallLiveSnapshot } from './session';

export type CallLiveIndicatorProps = {
  brandId: string;
  onOpenPanel: () => void;
  /** Tests pass their own; the page uses the app's one shared call. */
  session?: CallLiveSession;
};

export function CallLiveIndicator({
  brandId,
  onOpenPanel,
  session: given,
}: CallLiveIndicatorProps) {
  const copy = callLiveCopy(useCallLiveLocale());
  const [session] = useState<CallLiveSession>(() => given ?? sharedCallLiveSession());
  const snap = useCallLiveSnapshot(session, brandId);

  useEffect(() => {
    const current = session.get();
    if (current.brandId !== null && current.brandId !== brandId && current.listening)
      session.stopMic();
  }, [session, brandId]);

  if (!snap.stream || snap.stream.status !== 'live' || snap.closed) return null;
  return (
    <div className="flex items-center gap-1" data-testid="call-live-indicator">
      <Button
        size="sm"
        variant="destructive"
        onClick={onOpenPanel}
        aria-label={copy.indicatorOpen}
        title={copy.indicatorOpen}
      >
        <Radio className="size-4" aria-hidden="true" />
        <span className="max-sm:sr-only">
          {snap.listening ? `${copy.live} · ${copy.listeningShort}` : copy.live}
        </span>
      </Button>
      {snap.listening ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => session.stopMic()}
          aria-label={copy.micOff}
          title={copy.micOff}
        >
          <MicOff className="size-4" aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
