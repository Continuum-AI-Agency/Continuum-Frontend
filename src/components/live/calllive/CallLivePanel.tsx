'use client';

// F38 during the call — the live-call panel. The person names the call and starts it: the Backend
// opens a canvas of its own (the one to put on the shared screen) and a stream. The call's words go
// to the Backend in chunks — each final result of the browser's speech recognition when it has one
// (the mic toggle is feature-detected), or whatever is pasted in the box as the call goes. Each
// question the Backend hears is listed here as it lands on the canvas. Ending the call runs the V2
// post-call review and shows it (CallReview): requests wait in the Inbox as proposals; nothing runs
// from this panel.
//
// The call itself lives in session.ts, not here: the panel sits in the Agency sheet, which closes
// when the canvas is opened for sharing, and the call (and its microphone) must keep going.

import type { LiveCallStream } from '@continuum/contracts';
import { useEffect, useState } from 'react';
import { Mic, MicOff, MonitorUp, Radio } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { loadLiveCatalogTitles } from '@/lib/live/catalogIndex';
import { cn } from '@/lib/utils';
import { CallReview, clockOf } from '../calls/CallReview';
import { type CallLiveApi, callLiveApi } from './api';
import { type CallLiveCopy, callLiveCopy, useCallLiveLocale } from './copy';
import {
  type CallLiveSession,
  createCallLiveSession,
  type MicProblem,
  sharedCallLiveSession,
  useCallLiveSnapshot,
} from './session';
import { recognitionLang, type SpeechRecognitionCtor } from './speech';

export type CallLivePanelProps = {
  brandId: string;
  /** Opens the call's canvas on the Live page (the one to share on screen). */
  onOpenCanvas?: (canvasId: string) => void;
  /** Tests pass their own; the page uses the Backend. */
  api?: CallLiveApi;
  /** Tests pass their own; the page feature-detects the browser's (null: none). */
  speech?: SpeechRecognitionCtor | null;
  /** The call this panel shows; the page uses the app's one shared call, which outlives the panel. */
  session?: CallLiveSession;
  className?: string;
};

export function micProblemCopy(copy: CallLiveCopy, problem: MicProblem): string {
  if (problem === 'denied') return copy.micDenied;
  if (problem === 'noDevice') return copy.micNoDevice;
  return copy.micUnavailable;
}

export function CallLivePanel({
  brandId,
  onOpenCanvas,
  api,
  speech,
  session: given,
  className,
}: CallLivePanelProps) {
  const locale = useCallLiveLocale();
  const copy = callLiveCopy(locale);
  const [session] = useState<CallLiveSession>(
    () =>
      given ??
      (api || speech !== undefined
        ? createCallLiveSession({ ...(api ? { api } : {}), speech })
        : sharedCallLiveSession()),
  );
  const snap = useCallLiveSnapshot(session, brandId);
  const { stream, closed } = snap;
  const [title, setTitle] = useState('');
  const [resumable, setResumable] = useState<LiveCallStream | null>(null);
  // The catalog's titles are their own chunk, read once the call starts naming modules.
  const [titles, setTitles] = useState<Readonly<Record<string, { es: string; en: string }>> | null>(
    null,
  );
  const namesModules = stream !== null;
  useEffect(() => {
    if (!namesModules || titles) return;
    let cancelled = false;
    loadLiveCatalogTitles()
      .then((loaded) => {
        if (!cancelled) setTitles(loaded);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [namesModules, titles]);

  // A reviewed call stays on screen until the panel goes away; the next visit starts a new one.
  useEffect(
    () => () => {
      if (session.get().closed) session.reset();
    },
    [session],
  );

  const lister = api ?? callLiveApi;
  const hasStream = stream !== null;
  useEffect(() => {
    if (hasStream) return;
    let cancelled = false;
    lister
      .listLive(brandId)
      .then(({ streams }) => {
        if (!cancelled) setResumable(streams[0] ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [lister, brandId, hasStream]);

  const micSupported = session.speechSupported();
  const lang = recognitionLang(
    locale,
    typeof navigator === 'undefined' ? undefined : navigator.language,
  );
  const error = snap.problem ? copy[snap.problem] : null;

  const sendPaste = () => {
    session.send(snap.paste, 'paste', locale);
    session.setPaste('');
  };

  const typeLabel = (type: string) =>
    (titles && Object.hasOwn(titles, type) ? titles[type]?.[locale] : undefined) ?? type;

  if (closed) {
    return (
      <section className={cn('flex flex-col gap-3', className)} data-testid="call-live-closed">
        {closed.call ? (
          <>
            <p className="text-sm text-muted-foreground">
              {copy.filed(closed.filed.actions, closed.filed.events)}
            </p>
            <CallReview
              call={closed.call}
              {...(onOpenCanvas ? { onOpenSession: onOpenCanvas } : {})}
            />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{copy.nothingSaid}</p>
        )}
      </section>
    );
  }

  return (
    <section
      className={cn('flex flex-col gap-3', className)}
      aria-labelledby="call-live-title"
      data-testid="call-live-panel"
    >
      <header className="flex flex-col gap-1">
        <h2 id="call-live-title" className="flex items-center gap-2 text-lg font-semibold">
          {copy.title}
          {stream ? (
            <Badge variant="destructive" className="gap-1">
              <Radio className="size-3" aria-hidden="true" />
              {copy.live}
            </Badge>
          ) : null}
        </h2>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
        <p className="text-xs text-muted-foreground">{copy.nothingRuns}</p>
      </header>

      {!stream ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="call-live-name">{copy.callTitle}</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="call-live-name"
              className="min-w-0 flex-1"
              value={title}
              maxLength={200}
              placeholder={copy.callTitlePlaceholder}
              onChange={(event) => setTitle(event.target.value)}
            />
            <Button
              onClick={() =>
                void session.start(brandId, title.trim() || copy.callTitlePlaceholder, locale)
              }
              disabled={snap.starting}
            >
              {snap.starting ? copy.starting : copy.start}
            </Button>
          </div>
          {resumable ? (
            <Button
              variant="link"
              className="self-start px-0"
              onClick={() => session.adopt(brandId, resumable)}
              data-testid="call-live-resume"
            >
              {copy.resume(resumable.title)}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {micSupported ? (
              <Button
                variant={snap.listening ? 'destructive' : 'outline'}
                size="sm"
                aria-pressed={snap.listening}
                onClick={() =>
                  snap.listening ? session.stopMic() : session.startMic(lang, locale)
                }
                data-testid="call-live-mic"
              >
                {snap.listening ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
                {snap.listening ? copy.micOff : copy.micOn}
              </Button>
            ) : null}
            {onOpenCanvas ? (
              <Button size="sm" variant="outline" onClick={() => onOpenCanvas(stream.canvasId)}>
                <MonitorUp aria-hidden="true" />
                {copy.openCanvas}
              </Button>
            ) : null}
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => void session.end(locale)}
              disabled={snap.ending}
              data-testid="call-live-end"
            >
              {snap.ending ? copy.ending : copy.end}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {micSupported ? copy.micNote : copy.micUnsupported}
          </p>
          {snap.micProblem ? (
            <p className="text-xs text-destructive" data-testid="call-live-mic-problem">
              {micProblemCopy(copy, snap.micProblem)}
            </p>
          ) : null}
          {snap.listening ? (
            <p className="text-sm italic text-muted-foreground" aria-live="polite">
              {snap.interim || copy.hearing}
            </p>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="call-live-paste">{copy.paste}</Label>
            <Textarea
              id="call-live-paste"
              rows={3}
              value={snap.paste}
              placeholder={copy.pastePlaceholder}
              onChange={(event) => session.setPaste(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  sendPaste();
                }
              }}
            />
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={sendPaste}
                disabled={!snap.paste.trim()}
              >
                {copy.send}
              </Button>
              <span className="text-xs text-muted-foreground">{copy.sendHint}</span>
            </div>
          </div>

          <section className="flex flex-col gap-2" aria-live="polite">
            <h3 className="text-sm font-semibold">{copy.questions(stream.questions.length)}</h3>
            {stream.questions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{copy.noQuestions}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {stream.questions.map((question) => (
                  <li
                    key={question.index}
                    className="flex flex-col gap-1 rounded-lg border p-3"
                    data-testid="call-live-question"
                  >
                    <p className="font-medium">{question.text}</p>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <Badge variant="secondary">{typeLabel(question.type)}</Badge>
                      {question.atSeconds !== undefined ? (
                        <span className="tabular-nums">{copy.at(clockOf(question.atSeconds))}</span>
                      ) : null}
                      <span className="tabular-nums">
                        {copy.placedIn((question.placedMs / 1000).toFixed(1))}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {snap.capped ? <p className="text-xs text-muted-foreground">{copy.capped}</p> : null}
          </section>
        </>
      )}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}
