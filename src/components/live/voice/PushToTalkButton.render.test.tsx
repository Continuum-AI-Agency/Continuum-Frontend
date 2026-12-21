// Push-to-talk: hold records (with the time showing), release transcribes and hands the words to
// the chat box; a denied microphone, an unanswered voice service and a rate limit each say so.
// Stand-ins: the browser's microphone and MediaRecorder (a recorder that yields one chunk on stop),
// the bearer lookup and fetch (the Backend's transcription answer).

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';

type Upload = { url: URL; body: Blob };
const uploads: Upload[] = [];
let transcribeAnswer: () => Response;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

mock.module('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'token-1',
  requireBrowserAccessToken: async () => 'token-1',
}));
const realFetch = globalThis.fetch;
const realNow = performance.now.bind(performance);

class FakeRecorder {
  static isTypeSupported = (type: string) => type === 'audio/webm;codecs=opus';
  static last: FakeRecorder | null = null;
  state: 'inactive' | 'recording' = 'inactive';
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_stream: unknown, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? '';
    FakeRecorder.last = this;
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) });
    this.onstop?.();
  }
}

let micAnswer: () => Promise<unknown>;
const stoppedTracks: number[] = [];
const messages = {
  dashboard: (await import('../../../../messages/dashboard/en.json')).default,
};

let PushToTalkButton: typeof import('./PushToTalkButton').PushToTalkButton;
beforeAll(async () => {
  ({ PushToTalkButton } = await import('./PushToTalkButton'));
}, COLD_IMPORT_TIMEOUT_MS);

let clock = 0;
beforeEach(() => {
  clock = 0;
  uploads.length = 0;
  stoppedTracks.length = 0;
  transcribeAnswer = () =>
    json(200, { text: '  cuánto gasté ayer  ', language: 'es', durationSec: 2 });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    uploads.push({ url: new URL(String(url)), body: init.body as Blob });
    return transcribeAnswer();
  }) as typeof fetch;
  micAnswer = async () => ({ getTracks: () => [{ stop: () => stoppedTracks.push(1) }] });
  (globalThis as { MediaRecorder?: unknown }).MediaRecorder = FakeRecorder;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => micAnswer() },
  });
  performance.now = () => clock;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  performance.now = realNow;
  FakeRecorder.last = null;
});

function Page({ onTranscript }: { onTranscript: (text: string) => void }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <PushToTalkButton brandId={BRAND} language="es" onTranscript={onTranscript} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const button = () => screen.getByTestId('live-voice-talk');

async function holdFor(seconds: number) {
  fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
  await waitFor(() => expect(button().dataset.phase).toBe('recording'));
  clock = seconds * 1000;
}

describe('PushToTalkButton', () => {
  it('records while held, shows the time, and hands the transcript over on release', async () => {
    const said: string[] = [];
    render(<Page onTranscript={(text) => said.push(text)} />);
    await holdFor(2.5);
    expect(screen.getByTestId('live-voice-timer').textContent).toContain('of 1:00');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    fireEvent.pointerUp(button(), { pointerId: 1 });
    await waitFor(() => expect(said).toEqual(['cuánto gasté ayer']));
    expect(uploads).toHaveLength(1);
    const query = uploads[0]?.url.searchParams;
    expect(query?.get('brandId')).toBe(BRAND);
    expect(query?.get('language')).toBe('es');
    expect(query?.get('durationSec')).toBe('2.5');
    expect(uploads[0]?.body.type).toBe('audio/webm;codecs=opus');
    expect(stoppedTracks).toHaveLength(1);
    expect(screen.queryByTestId('live-voice-timer')).toBeNull();
  });

  it('stops on its own at the one-minute limit', async () => {
    const said: string[] = [];
    render(<Page onTranscript={(text) => said.push(text)} />);
    await holdFor(61);
    await waitFor(() => expect(said).toEqual(['cuánto gasté ayer']));
    expect(uploads[0]?.url.searchParams.get('durationSec')).toBe('60');
  });

  it('holding with the keyboard works the same way', async () => {
    const said: string[] = [];
    render(<Page onTranscript={(text) => said.push(text)} />);
    fireEvent.keyDown(button(), { key: ' ' });
    await waitFor(() => expect(button().dataset.phase).toBe('recording'));
    clock = 1500;
    fireEvent.keyUp(button(), { key: ' ' });
    await waitFor(() => expect(said).toEqual(['cuánto gasté ayer']));
  });

  it('a tap too short to be speech sends nothing', async () => {
    render(<Page onTranscript={() => {}} />);
    await holdFor(0.1);
    fireEvent.pointerUp(button(), { pointerId: 1 });
    await waitFor(() => expect(button().dataset.phase).toBe('idle'));
    expect(uploads).toEqual([]);
  });

  it('a denied microphone says how to allow it', async () => {
    micAnswer = async () => {
      throw new DOMException('denied', 'NotAllowedError');
    };
    render(<Page onTranscript={() => {}} />);
    fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
    const notice = await screen.findByTestId('live-voice-notice');
    expect(notice.dataset.notice).toBe('mic_denied');
    expect(notice.textContent).toBe('Allow the microphone to use voice.');
  });

  it('a voice service that did not answer says to try again', async () => {
    transcribeAnswer = () =>
      json(503, { error: 'voice_unavailable', message: 'Voice did not answer.' });
    render(<Page onTranscript={() => {}} />);
    await holdFor(2);
    fireEvent.pointerUp(button(), { pointerId: 1 });
    const notice = await screen.findByTestId('live-voice-notice');
    expect(notice.dataset.notice).toBe('failed');
    expect(notice.textContent).toBe('Voice failed. Try again.');
  });

  it('a rate limit says to wait', async () => {
    transcribeAnswer = () => json(429, { error: 'rate_limited' });
    render(<Page onTranscript={() => {}} />);
    await holdFor(2);
    fireEvent.pointerUp(button(), { pointerId: 1 });
    expect((await screen.findByTestId('live-voice-notice')).dataset.notice).toBe('rate_limited');
  });

  it('silence says nothing was heard instead of emptying the chat box', async () => {
    transcribeAnswer = () => json(200, { text: '   ', language: 'es', durationSec: 2 });
    const said: string[] = [];
    render(<Page onTranscript={(text) => said.push(text)} />);
    await holdFor(2);
    fireEvent.pointerUp(button(), { pointerId: 1 });
    expect((await screen.findByTestId('live-voice-notice')).dataset.notice).toBe('nothing_heard');
    expect(said).toEqual([]);
  });
});
