'use client';

// F38 during the call — the live-call panel. The person names the call and starts it: the Backend
// opens a canvas of its own (the one to put on the shared screen) and a stream. The call's words go
// to the Backend in chunks — each final result of the browser's speech recognition when it has one
// (the mic toggle is feature-detected), or whatever is pasted in the box as the call goes — one at a
// time, in order, each retried under the same number when it does not arrive (the Backend never
// appends a chunk twice). Each question the Backend hears is listed here as it lands on the canvas.
// Ending the call runs the V2 post-call review and shows it (CallReview): requests wait in the Inbox
// as proposals; nothing runs from this panel.

import type { CallLiveCloseResponse, CallLiveVia, LiveCallStream } from '@continuum/contracts';
import { Mic, MicOff, MonitorUp, Radio } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api/errors';
import { loadLiveCatalogTitles } from '@/lib/live/catalogIndex';
import { cn } from '@/lib/utils';
import { CallReview, clockOf } from '../calls/CallReview';
import { type CallLiveApi, callLiveApi } from './api';
import { callLiveCopy, useCallLiveLocale } from './copy';
import {
  recognitionLang,
  type SpeechRecognitionCtor,
  speechRecognitionCtor,
  useSpeechChunks,
} from './speech';

export type CallLivePanelProps = {
  brandId: string;
  /** Opens the call's canvas on the Live page (the one to share on screen). */
  onOpenCanvas?: (canvasId: string) => void;
  /** Tests pass their own; the page uses the Backend. */
  api?: CallLiveApi;
  /** Tests pass their own; the page feature-detects the browser's (null: none). */
  speech?: SpeechRecognitionCtor | null;
  className?: string;
};

const RETRIES = 2;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const refusedAsNotDeployed = (err: unknown) =>
  err instanceof ApiError && err.status === 502 && err.payload?.error === 'calllive_not_deployed';
const isConflict = (err: unknown) => err instanceof ApiError && err.status === 409;
/** Starting, streaming and closing a call need an operator or above (the Backend says read_only). */
const refusedAsReadOnly = (err: unknown) =>
  err instanceof ApiError && err.status === 403 && err.payload?.error === 'read_only';

export function CallLivePanel({
  brandId,
  onOpenCanvas,
  api = callLiveApi,
  speech,
  className,
}: CallLivePanelProps) {
  const locale = useCallLiveLocale();
  const copy = callLiveCopy(locale);
  const [title, setTitle] = useState('');
  const [stream, setStream] = useState<LiveCallStream | null>(null);
  const [resumable, setResumable] = useState<LiveCallStream | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [capped, setCapped] = useState(false);
  const [ending, setEnding] = useState(false);
  const [closed, setClosed] = useState<CallLiveCloseResponse | null>(null);
  // Chunks go one after another: each waits for the one before it, numbered from the stream's count.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const nextSeq = useRef(0);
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

  const ctor = useMemo(() => (speech === undefined ? speechRecognitionCtor() : speech), [speech]);
  const lang = recognitionLang(
    locale,
    typeof navigator === 'undefined' ? undefined : navigator.language,
  );

  useEffect(() => {
    let cancelled = false;
    api
      .listLive(brandId)
      .then(({ streams }) => {
        if (!cancelled) setResumable(streams[0] ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, brandId]);

  const adopt = (next: LiveCallStream) => {
    nextSeq.current = Math.max(nextSeq.current, next.chunks);
    setStream(next);
  };

  const send = (text: string, via: CallLiveVia) => {
    const current = stream;
    const words = text.trim();
    if (!current || !words) return;
    nextSeq.current += 1;
    const seq = nextSeq.current;
    queue.current = queue.current.then(async () => {
      for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
        try {
          const taken = await api.chunk(current.id, { brandId, seq, text: words, via, locale });
          setStream((prev) => (prev && prev.chunks > taken.stream.chunks ? prev : taken.stream));
          setCapped(taken.capped);
          setError(null);
          return;
        } catch (err) {
          if (refusedAsReadOnly(err)) {
            setPaste((prev) => (prev ? `${words}\n${prev}` : words));
            setError(copy.readOnly);
            return;
          }
          if (isConflict(err) || attempt === RETRIES) {
            // Back in step with the Backend's count; the words wait in the box to be sent again.
            const fresh = await api.get(brandId, current.id).catch(() => null);
            if (fresh) {
              nextSeq.current = fresh.stream.chunks;
              setStream(fresh.stream);
            }
            setPaste((prev) => (prev ? `${words}\n${prev}` : words));
            setError(copy.chunkFailed);
            return;
          }
          await wait(600 * (attempt + 1));
        }
      }
    });
  };

  const mic = useSpeechChunks({ ctor, lang, onFinal: (text) => send(text, 'speech') });

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const started = await api.start(brandId, title.trim() || copy.callTitlePlaceholder, locale);
      nextSeq.current = 0;
      adopt(started.stream);
    } catch (err) {
      setError(
        refusedAsNotDeployed(err)
          ? copy.notDeployed
          : refusedAsReadOnly(err)
            ? copy.readOnly
            : copy.startFailed,
      );
    } finally {
      setStarting(false);
    }
  };

  const sendPaste = () => {
    send(paste, 'paste');
    setPaste('');
  };

  const end = async () => {
    if (!stream) return;
    mic.stop();
    setEnding(true);
    setError(null);
    try {
      await queue.current;
      const result = await api.close(brandId, stream.id, locale);
      setClosed(result);
      setStream(result.stream);
    } catch (err) {
      setError(refusedAsReadOnly(err) ? copy.readOnly : copy.endFailed);
    } finally {
      setEnding(false);
    }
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
            <Button onClick={() => void start()} disabled={starting}>
              {starting ? copy.starting : copy.start}
            </Button>
          </div>
          {resumable ? (
            <Button
              variant="link"
              className="self-start px-0"
              onClick={() => adopt(resumable)}
              data-testid="call-live-resume"
            >
              {copy.resume(resumable.title)}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {mic.supported ? (
              <Button
                variant={mic.listening ? 'destructive' : 'outline'}
                size="sm"
                aria-pressed={mic.listening}
                onClick={() => (mic.listening ? mic.stop() : mic.start())}
                data-testid="call-live-mic"
              >
                {mic.listening ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
                {mic.listening ? copy.micOff : copy.micOn}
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
              onClick={() => void end()}
              disabled={ending}
              data-testid="call-live-end"
            >
              {ending ? copy.ending : copy.end}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {mic.supported ? copy.micNote : copy.micUnsupported}
          </p>
          {mic.denied ? <p className="text-xs text-destructive">{copy.micDenied}</p> : null}
          {mic.listening ? (
            <p className="text-sm italic text-muted-foreground" aria-live="polite">
              {mic.interim || copy.hearing}
            </p>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="call-live-paste">{copy.paste}</Label>
            <Textarea
              id="call-live-paste"
              rows={3}
              value={paste}
              placeholder={copy.pastePlaceholder}
              onChange={(event) => setPaste(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  sendPaste();
                }
              }}
            />
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={sendPaste} disabled={!paste.trim()}>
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
            {capped ? <p className="text-xs text-muted-foreground">{copy.capped}</p> : null}
          </section>
        </>
      )}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}
