// Voice's client: how a refusal is worded, the upload type, the audio source, the cue lookup and
// the raw-body transcription request. Stand-ins: the bearer lookup and global fetch.

import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { LIVE_VOICE_PATHS } from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';

mock.module('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'token-1',
  requireBrowserAccessToken: async () => 'token-1',
}));

const { audioSourceOf, cueAt, transcribeRecording, uploadTypeOf, voiceFailureOf } = await import(
  './voice'
);

const BRAND = '11111111-1111-4111-8111-111111111111';
const realFetch = globalThis.fetch;
let calls: { url: string; init: RequestInit }[] = [];
let answer: () => Response;

beforeEach(() => {
  calls = [];
  answer = () =>
    new Response(JSON.stringify({ text: 'hola', language: 'es', durationSec: 2 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return answer();
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('voiceFailureOf', () => {
  const api = (status: number, error: string) => new ApiError(error, status, undefined, { error });

  it('names the refusals the UI words differently', () => {
    expect(voiceFailureOf(api(409, 'voice_not_connected'))).toBe('not_connected');
    expect(voiceFailureOf(api(429, 'rate_limited'))).toBe('rate_limited');
    expect(voiceFailureOf(api(404, 'no_brief'))).toBe('no_brief');
    expect(voiceFailureOf(api(413, 'too_large'))).toBe('too_long');
  });

  it('anything else is a plain failure', () => {
    expect(voiceFailureOf(api(409, 'elevenlabs_unauthorized'))).toBe('failed');
    expect(voiceFailureOf(api(500, 'live_failed'))).toBe('failed');
    expect(voiceFailureOf(new Error('x'))).toBe('failed');
  });
});

describe('uploadTypeOf', () => {
  it('drops the codec and keeps audio types', () => {
    expect(uploadTypeOf('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(uploadTypeOf('audio/ogg; codecs=opus')).toBe('audio/ogg');
    expect(uploadTypeOf('')).toBe('audio/webm');
    expect(uploadTypeOf('video/webm')).toBe('audio/webm');
  });
});

describe('audioSourceOf', () => {
  it('plays a signed URL as is and inline audio as a data URL', () => {
    expect(
      audioSourceOf({
        kind: 'url',
        url: 'https://example.com/a.mp3',
        expiresAt: '2026-12-13T00:00:00Z',
        mimeType: 'audio/mpeg',
      }),
    ).toBe('https://example.com/a.mp3');
    expect(audioSourceOf({ kind: 'base64', base64: 'AAA', mimeType: 'audio/mpeg' })).toBe(
      'data:audio/mpeg;base64,AAA',
    );
  });
});

describe('cueAt', () => {
  const cues = [
    { figureIndex: 2, startMs: 1000, endMs: 2000 },
    { figureIndex: 0, startMs: 3000, endMs: 4500 },
  ];
  it('is the figure whose cue holds the time, null between cues', () => {
    expect(cueAt(cues, 500)).toBeNull();
    expect(cueAt(cues, 1000)).toBe(2);
    expect(cueAt(cues, 1999)).toBe(2);
    expect(cueAt(cues, 2000)).toBeNull();
    expect(cueAt(cues, 4000)).toBe(0);
    expect(cueAt([], 10)).toBeNull();
  });
});

describe('transcribeRecording', () => {
  it('posts the recording as a raw body with the bearer and the query', async () => {
    const audio = new Blob(['abc'], { type: 'audio/webm;codecs=opus' });
    const result = await transcribeRecording({
      brandId: BRAND,
      language: 'es',
      audio,
      durationSec: 2.34,
    });
    expect(result).toEqual({ text: 'hola', language: 'es', durationSec: 2 });
    const [call] = calls;
    const url = new URL(call?.url ?? '');
    expect(url.pathname).toBe(LIVE_VOICE_PATHS.transcribe);
    expect(url.searchParams.get('brandId')).toBe(BRAND);
    expect(url.searchParams.get('language')).toBe('es');
    expect(url.searchParams.get('durationSec')).toBe('2.3');
    expect(call?.init.method).toBe('POST');
    expect(call?.init.body).toBe(audio);
    const headers = call?.init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('audio/webm');
    expect(headers.Authorization).toBe('Bearer token-1');
  });

  it('caps the stated duration at the limit', async () => {
    await transcribeRecording({
      brandId: BRAND,
      language: 'en',
      audio: new Blob(['a']),
      durationSec: 75,
    });
    expect(new URL(calls[0]?.url ?? '').searchParams.get('durationSec')).toBe('60');
  });

  it('throws the Backend refusal as an ApiError', async () => {
    answer = () =>
      new Response(JSON.stringify({ error: 'voice_not_connected', message: 'No key' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      });
    const failure = await transcribeRecording({
      brandId: BRAND,
      language: 'es',
      audio: new Blob(['a']),
      durationSec: 1,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(voiceFailureOf(failure)).toBe('not_connected');
  });
});
