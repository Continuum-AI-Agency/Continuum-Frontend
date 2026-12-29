// How Live hears the call, against invented calls (no real brand, person or conversation): the
// phrase cutter sends a phrase on silence and never sends a word twice, Chrome's recognizer is
// given the call's tab when it takes a track, «Solo te oigo a ti» is read from the two levels, and
// the session sends each phrase as one numbered chunk labelled with its side.

import { describe, expect, it } from 'bun:test';
import type {
  CallLiveChunkInput,
  CallLiveChunkResponse,
  CallLiveCloseResponse,
  LiveCallStream,
} from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import type { CallLiveApi } from './api';
import { createOnlyYouWatch, isChromium, isMac, listMics, openMic, pickCallTab } from './capture';
import { createCallLiveSession } from './session';
import type { SpeechRecognitionCtor, SpeechRecognitionLike, SpeechResultEvent } from './speech';
import {
  type CallTranscriber,
  chromeTranscriber,
  createPhraseCutter,
  type TranscriberInput,
  unsentWords,
} from './transcriber';

const BRAND = '00000000-0000-4000-8000-0000000000a1';
const STREAM = '00000000-0000-4000-8000-0000000000e5';
const CANVAS = '00000000-0000-4000-8000-0000000000d4';

function fakeTimers() {
  let now = 0;
  const due: { at: number; run: () => void; id: number }[] = [];
  let next = 1;
  return {
    set(run: () => void, ms: number) {
      const id = next++;
      due.push({ at: now + ms, run, id });
      return id;
    },
    clear(handle: unknown) {
      const at = due.findIndex((timer) => timer.id === handle);
      if (at >= 0) due.splice(at, 1);
    },
    advance(ms: number) {
      now += ms;
      for (const timer of [...due].sort((a, b) => a.at - b.at)) {
        if (timer.at > now) continue;
        due.splice(due.indexOf(timer), 1);
        timer.run();
      }
    },
  };
}

describe('unsentWords', () => {
  it('returns only the words after the ones already sent, accents and case aside', () => {
    expect(unsentWords('cuánto llevamos gastado en Meta', 'Cuanto llevamos')).toBe('gastado en Meta');
    expect(unsentWords('cuánto llevamos', 'cuánto llevamos')).toBe('');
    expect(unsentWords('hola', '')).toBe('hola');
  });
  it('a rewritten start sends only what follows the words already sent', () => {
    expect(unsentWords('cuantos llevamos gastado hoy', 'cuánto llevamos')).toBe('gastado hoy');
  });
});

describe('createPhraseCutter', () => {
  it('a pause in the interim words sends them, and the late final sends only the rest', () => {
    const timers = fakeTimers();
    const phrases: string[] = [];
    const cutter = createPhraseCutter({ silenceMs: 900, timers, onPhrase: (text) => phrases.push(text) });
    cutter.interim('cuánto llevamos');
    timers.advance(500);
    cutter.interim('cuánto llevamos gastado en Meta');
    timers.advance(800);
    expect(phrases).toEqual([]);
    timers.advance(100);
    expect(phrases).toEqual(['cuánto llevamos gastado en Meta']);
    cutter.final('Cuánto llevamos gastado en Meta este mes');
    expect(phrases).toEqual(['cuánto llevamos gastado en Meta', 'este mes']);
  });
  it('the same interim twice does not restart the pause; stop sends what was being said', () => {
    const timers = fakeTimers();
    const phrases: string[] = [];
    const cutter = createPhraseCutter({ silenceMs: 900, timers, onPhrase: (text) => phrases.push(text) });
    cutter.interim('pausemos ese anuncio');
    timers.advance(600);
    cutter.interim('pausemos ese anuncio ');
    timers.advance(300);
    expect(phrases).toEqual(['pausemos ese anuncio']);
    cutter.interim('pausemos ese anuncio ya');
    cutter.stop();
    expect(phrases).toEqual(['pausemos ese anuncio', 'ya']);
  });
});

class FakeRecognition implements SpeechRecognitionLike {
  static made: FakeRecognition[] = [];
  static withTrack = true;
  lang = '';
  continuous = false;
  interimResults = false;
  onresult: ((event: SpeechResultEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  started: (MediaStreamTrack | undefined)[] = [];
  stopped = false;
  constructor() {
    FakeRecognition.made.push(this);
  }
  start(track?: MediaStreamTrack) {
    this.started.push(track);
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.stopped = true;
  }
  say(text: string, isFinal: boolean) {
    const result = Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal });
    this.onresult?.({ resultIndex: 0, results: [result] } as unknown as SpeechResultEvent);
  }
}

function ctorOf(takesTrack: boolean): SpeechRecognitionCtor {
  const ctor = class extends FakeRecognition {} as unknown as SpeechRecognitionCtor & { available?: unknown };
  if (takesTrack) (ctor as { available?: unknown }).available = () => Promise.resolve('available');
  return ctor;
}

const liveTrack = { readyState: 'live' } as MediaStreamTrack;

describe('chromeTranscriber', () => {
  it('gives the call tab to start(track) when Chrome takes a track, and cuts phrases on silence', () => {
    FakeRecognition.made = [];
    const timers = fakeTimers();
    const hearing = chromeTranscriber(ctorOf(true), timers);
    expect(hearing?.hearsTracks).toBe(true);
    const phrases: string[] = [];
    hearing?.listen({ track: liveTrack, side: 'client', lang: 'es-419', onPhrase: (text) => phrases.push(text) });
    const r = FakeRecognition.made[0];
    expect(r?.started).toEqual([liveTrack]);
    expect(r?.lang).toBe('es-419');
    expect(r?.interimResults).toBe(true);
    r?.say('compáralo con TikTok', false);
    timers.advance(900);
    expect(phrases).toEqual(['compáralo con TikTok']);
  });
  it('without track support it starts on the default microphone only', () => {
    FakeRecognition.made = [];
    const hearing = chromeTranscriber(ctorOf(false), fakeTimers());
    expect(hearing?.hearsTracks).toBe(false);
    hearing?.listen({ track: liveTrack, side: 'agency', lang: 'es-419', onPhrase: () => undefined });
    expect(FakeRecognition.made[0]?.started).toEqual([undefined]);
  });
  it('restarts on end, reports a denial, and stops restarting after too many empty ends', () => {
    FakeRecognition.made = [];
    const problems: string[] = [];
    const hearing = chromeTranscriber(ctorOf(true), fakeTimers());
    hearing?.listen({ track: liveTrack, side: 'client', lang: 'es', onPhrase: () => undefined, onProblem: (p) => problems.push(p) });
    const r = FakeRecognition.made[0];
    r?.onend?.();
    expect(r?.started.length).toBe(2);
    for (let i = 0; i < 6; i += 1) r?.onend?.();
    expect(problems).toEqual(['unavailable']);

    FakeRecognition.made = [];
    const denied: string[] = [];
    chromeTranscriber(ctorOf(true), fakeTimers())?.listen({
      track: liveTrack,
      side: 'agency',
      lang: 'es',
      onPhrase: () => undefined,
      onProblem: (p) => denied.push(p),
    });
    const second = FakeRecognition.made[0];
    second?.onerror?.({ error: 'not-allowed' });
    second?.onend?.();
    expect(denied).toEqual(['denied']);
    expect(second?.started.length).toBe(1);
  });
  it('no recognizer: no transcriber', () => {
    expect(chromeTranscriber(null)).toBeNull();
  });
});

describe('capture', () => {
  it('«Solo te oigo a ti»: no tab sound at once; a silent tab after 8 s of microphone speech', () => {
    expect(createOnlyYouWatch(false).tick({ tab: 0, mic: 0 }, 250)).toBe('no_tab_audio');
    const watch = createOnlyYouWatch(true);
    for (let i = 0; i < 31; i += 1) expect(watch.tick({ tab: 0, mic: 0.3 }, 250)).toBeNull();
    expect(watch.tick({ tab: 0, mic: 0.3 }, 250)).toBe('tab_silent');
    const heard = createOnlyYouWatch(true);
    heard.tick({ tab: 0.2, mic: 0 }, 250);
    for (let i = 0; i < 40; i += 1) expect(heard.tick({ tab: 0, mic: 0.3 }, 250)).toBeNull();
  });
  it('tells a Mac and Chrome from their user agents', () => {
    const macChrome =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
    expect(isMac(macChrome)).toBe(true);
    expect(isChromium(macChrome)).toBe(true);
    expect(isMac('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile')).toBe(false);
    expect(isChromium('Mozilla/5.0 (Macintosh) Version/17.0 Safari/605.1.15')).toBe(false);
  });
  it('the tab picker: a cancel is no tab; a window brings no sound; the microphone and its list', async () => {
    const video = { label: 'Revisión semanal – Meet', getSettings: () => ({ displaySurface: 'window' }) };
    const audio = { label: 'Mic', getSettings: () => ({ deviceId: 'mic-1' }) };
    const stream = (tracks: { video?: unknown[]; audio?: unknown[] }) =>
      ({ getVideoTracks: () => tracks.video ?? [], getAudioTracks: () => tracks.audio ?? [] }) as unknown as MediaStream;
    const devices = {
      getDisplayMedia: async () => stream({ video: [video] }),
      getUserMedia: async () => stream({ audio: [audio] }),
      enumerateDevices: async () =>
        [
          { kind: 'audioinput', deviceId: 'mic-1', label: 'Micrófono' },
          { kind: 'videoinput', deviceId: 'cam', label: 'Cámara' },
        ] as MediaDeviceInfo[],
    } as unknown as Pick<MediaDevices, 'getDisplayMedia' | 'getUserMedia' | 'enumerateDevices'>;
    const tab = await pickCallTab(devices);
    expect(tab?.track).toBeNull();
    expect(tab?.surface).toBe('window');
    expect(tab?.label).toBe('Revisión semanal – Meet');
    const cancelled = await pickCallTab({
      ...devices,
      getDisplayMedia: async () => {
        throw new DOMException('cancel', 'NotAllowedError');
      },
    });
    expect(cancelled).toBeNull();
    const mic = await openMic(undefined, devices);
    expect(mic?.deviceId).toBe('mic-1');
    expect(await listMics(devices)).toEqual([{ deviceId: 'mic-1', label: 'Micrófono' }]);
  });
});

function streamRow(patch: Partial<LiveCallStream> = {}): LiveCallStream {
  return {
    id: STREAM,
    brandId: BRAND,
    title: 'Revisión semanal',
    status: 'live',
    canvasId: CANVAS,
    callId: null,
    createdBy: null,
    chunks: 0,
    transcriptChars: 0,
    settledChars: 0,
    questions: [],
    startedAt: '2026-12-28T18:15:00.000Z',
    closedAt: null,
    ...patch,
  };
}

function fakeApi(options: { startError?: unknown; cardOn?: string } = {}) {
  const chunks: CallLiveChunkInput[] = [];
  let stream = streamRow();
  const api = {
    start: async () => {
      if (options.startError) throw options.startError;
      return { stream };
    },
    get: async () => ({ stream }),
    chunk: async (_id: string, body: CallLiveChunkInput): Promise<CallLiveChunkResponse> => {
      chunks.push(body);
      stream = { ...stream, chunks: body.seq };
      const card = options.cardOn && body.text.includes(options.cardOn);
      return {
        stream,
        placed: [],
        replayed: false,
        capped: false,
        cards: card ? [{} as never] : [],
      } as CallLiveChunkResponse;
    },
    close: async (): Promise<CallLiveCloseResponse> => ({
      stream: { ...stream, status: 'closed', closedAt: '2026-12-28T18:49:00.000Z' },
      call: null,
      filed: { actions: 0, events: 0 },
      by: null,
      cards: [],
      requests: [],
    }),
  } as unknown as CallLiveApi;
  return { api, chunks };
}

function fakeTranscriber(hearsTracks = true) {
  const listening: TranscriberInput[] = [];
  const hearing: CallTranscriber = {
    name: 'fake',
    hearsTracks,
    listen(input) {
      listening.push(input);
      return { stop: () => undefined };
    },
  };
  return { hearing, listening };
}

const meter = () => ({ level: () => 0, stop: () => undefined });
const mediaStream = () =>
  ({ getTracks: () => [], getVideoTracks: () => [], getAudioTracks: () => [] }) as unknown as MediaStream;
const track = { readyState: 'live', stop: () => undefined } as unknown as MediaStreamTrack;
const tabWithSound = { stream: mediaStream(), track, label: 'Revisión semanal – Meet', surface: 'browser' as const };
const micOf = () => ({ stream: mediaStream(), track, label: 'Micrófono', deviceId: 'mic-1' });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the call session', () => {
  it('hears both sides and sends each phrase as one numbered chunk with its side', async () => {
    const { api, chunks } = fakeApi({ cardOn: 'TikTok' });
    const { hearing, listening } = fakeTranscriber();
    const session = createCallLiveSession({ api, transcriber: hearing, meter });
    const ok = await session.start({
      brandId: BRAND,
      title: 'Revisión semanal',
      locale: 'es',
      lang: 'es-419',
      tab: tabWithSound,
      mic: micOf(),
    });
    expect(ok).toBe(true);
    expect(session.get().phase).toBe('listening');
    expect(session.get().onlyYou).toBeNull();
    expect(listening.map((input) => input.side).sort()).toEqual(['agency', 'client']);
    listening.find((input) => input.side === 'client')?.onPhrase('¿cuánto llevamos gastado en Meta?');
    listening.find((input) => input.side === 'agency')?.onPhrase('compáralo con TikTok');
    await tick();
    await tick();
    expect(chunks.map(({ seq, side, via }) => ({ seq, side, via }))).toEqual([
      { seq: 1, side: 'client', via: 'speech' },
      { seq: 2, side: 'agency', via: 'speech' },
    ]);
    expect(session.get().cardsSeen).toBe(1);
    await session.stop();
    expect(session.get().phase).toBe('closed');
    expect(session.get().closed?.stream.status).toBe('closed');
  });
  it('a window with no sound, or a Chrome that cannot hear a tab, is «Solo te oigo a ti»', async () => {
    const quiet = createCallLiveSession({ api: fakeApi().api, transcriber: fakeTranscriber().hearing, meter });
    await quiet.start({
      brandId: BRAND,
      title: 't',
      locale: 'es',
      lang: 'es',
      tab: { ...tabWithSound, track: null, surface: 'window' },
      mic: micOf(),
    });
    expect(quiet.get().onlyYou).toBe('no_tab_audio');
    quiet.continueMicOnly();
    expect(quiet.get()).toMatchObject({ onlyYou: null, micOnly: true });

    const old = createCallLiveSession({ api: fakeApi().api, transcriber: fakeTranscriber(false).hearing, meter });
    await old.start({ brandId: BRAND, title: 't', locale: 'es', lang: 'es', tab: tabWithSound, mic: micOf() });
    expect(old.get().onlyYou).toBe('no_tab_audio');
    expect(old.get().tab?.hasAudio).toBe(true);
  });
  it('«Elegir la pestaña» adopts the new tab and the warning goes away', async () => {
    const session = createCallLiveSession({
      api: fakeApi().api,
      transcriber: fakeTranscriber().hearing,
      meter,
      pickTab: async () => tabWithSound,
    });
    await session.start({ brandId: BRAND, title: 't', locale: 'es', lang: 'es', tab: null, mic: micOf() });
    expect(session.get().onlyYou).toBe('no_tab_audio');
    await session.chooseTabAgain();
    expect(session.get().onlyYou).toBeNull();
    expect(session.get().tab?.label).toBe('Revisión semanal – Meet');
  });
  it('a refused start says why: a read-only role, or calls not deployed; no transcriber at all', async () => {
    const readOnly = createCallLiveSession({
      api: fakeApi({ startError: new ApiError('no', 403, undefined, { error: 'read_only' }) }).api,
      transcriber: fakeTranscriber().hearing,
      meter,
    });
    expect(await readOnly.start({ brandId: BRAND, title: 't', locale: 'es', lang: 'es', tab: null, mic: null })).toBe(false);
    expect(readOnly.get().problem).toBe('readOnly');
    const notDeployed = createCallLiveSession({
      api: fakeApi({ startError: new ApiError('no', 502, undefined, { error: 'calllive_not_deployed' }) }).api,
      transcriber: fakeTranscriber().hearing,
      meter,
    });
    await notDeployed.start({ brandId: BRAND, title: 't', locale: 'es', lang: 'es', tab: null, mic: null });
    expect(notDeployed.get().problem).toBe('notDeployed');
    const none = createCallLiveSession({ api: fakeApi().api, transcriber: null, meter });
    await none.start({ brandId: BRAND, title: 't', locale: 'es', lang: 'es', tab: null, mic: null });
    expect(none.get().problem).toBe('noTranscriber');
  });
});
