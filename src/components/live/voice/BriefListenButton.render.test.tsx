// "Escuchar resumen": nothing is read until pressed; the press reads the spoken brief and plays it;
// while it plays, useSpokenFigure follows the cues; pausing clears it; a busy voice service says to
// wait. Stand-ins: the HTTP client (answers the brief route) and the media
// element's play/pause (the test moves currentTime itself).

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { LIVE_VOICE_PATHS, type LiveVoiceBriefResponse } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';

const sent: string[] = [];
let briefAnswer: () => Promise<LiveVoiceBriefResponse>;
mock.module('@/lib/api/http', () => {
  const request = ({ path }: { path: string }) => {
    sent.push(path);
    return briefAnswer();
  };
  return { request, http: { request } };
});

const BRIEF: LiveVoiceBriefResponse = {
  brandId: BRAND,
  locale: 'es',
  asOf: '2026-12-12T00:00:00Z',
  voiceId: 'es-US-Neural2-A',
  modelId: 'model-1',
  audio: { kind: 'base64', base64: 'AAAA', mimeType: 'audio/mpeg' },
  durationMs: 5000,
  script: 'Las compras subieron.',
  cues: [
    { figureIndex: 1, startMs: 500, endMs: 1500 },
    { figureIndex: 0, startMs: 2000, endMs: 3000 },
  ],
  cached: true,
};

const messages = {
  dashboard: (await import('../../../../messages/dashboard/en.json')).default,
};

let BriefListenButton: typeof import('./BriefListenButton').BriefListenButton;
let useSpokenFigure: typeof import('./spokenFigure').useSpokenFigure;
beforeAll(async () => {
  ({ BriefListenButton } = await import('./BriefListenButton'));
  ({ useSpokenFigure } = await import('./spokenFigure'));
}, COLD_IMPORT_TIMEOUT_MS);

const proto = HTMLMediaElement.prototype;
const realPlay = proto.play;
const realPause = proto.pause;
beforeEach(() => {
  sent.length = 0;
  briefAnswer = async () => BRIEF;
  proto.play = function play(this: HTMLMediaElement) {
    Object.defineProperty(this, 'paused', { configurable: true, value: false });
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  proto.pause = function pause(this: HTMLMediaElement) {
    Object.defineProperty(this, 'paused', { configurable: true, value: true });
    this.dispatchEvent(new Event('pause'));
  };
});
afterEach(() => {
  cleanup();
  proto.play = realPlay;
  proto.pause = realPause;
});

function Spoken() {
  const index = useSpokenFigure();
  return <output data-testid="spoken">{index === null ? 'none' : String(index)}</output>;
}

function Page({ short = false }: { short?: boolean }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <BriefListenButton brandId={BRAND} locale="es" short={short} />
        <Spoken />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const button = () => screen.getByTestId('live-voice-brief');
const audioAt = async (ms: number) => {
  const audio = screen.getByTestId('live-voice-brief-audio') as HTMLAudioElement;
  Object.defineProperty(audio, 'currentTime', { configurable: true, value: ms / 1000 });
  await act(() => new Promise((resolve) => setTimeout(resolve, 40)));
};

describe('BriefListenButton', () => {
  it('reads nothing until pressed', () => {
    render(<Page />);
    expect(sent).toEqual([]);
    expect(button().textContent).toBe('Listen to summary');
  });

  it('plays the brief and follows the figure being spoken', async () => {
    render(<Page />);
    fireEvent.click(button());
    await waitFor(() => expect(button().dataset.state).toBe('playing'));
    expect(sent).toEqual([`${LIVE_VOICE_PATHS.brief}?brandId=${BRAND}&locale=es`]);
    const audio = screen.getByTestId('live-voice-brief-audio') as HTMLAudioElement;
    expect(audio.getAttribute('src')).toBe('data:audio/mpeg;base64,AAAA');

    await audioAt(700);
    expect(screen.getByTestId('spoken').textContent).toBe('1');
    await audioAt(1800);
    expect(screen.getByTestId('spoken').textContent).toBe('none');
    await audioAt(2500);
    expect(screen.getByTestId('spoken').textContent).toBe('0');

    fireEvent.click(button());
    await waitFor(() => expect(button().dataset.state).toBe('idle'));
    expect(screen.getByTestId('spoken').textContent).toBe('none');
    expect(sent).toHaveLength(1);
  });

  it("short (beside Ahora's one-line title) says one word, keeps it while loading, names it in full", async () => {
    let answer: (value: LiveVoiceBriefResponse) => void = () => {};
    briefAnswer = () => new Promise((resolve) => (answer = resolve));
    render(<Page short />);
    expect(button().textContent).toBe('Listen');
    expect(button().getAttribute('aria-label')).toBe('Listen to summary');
    fireEvent.click(button());
    await waitFor(() => expect(button().dataset.state).toBe('loading'));
    expect(button().textContent).toBe('Listen');
    expect(button().getAttribute('aria-label')).toBe('Preparing audio…');
    await act(async () => answer(BRIEF));
    await waitFor(() => expect(button().dataset.state).toBe('playing'));
    expect(button().textContent).toBe('Pause');
    expect(button().getAttribute('aria-label')).toBe('Pause summary');
  });

  it('a busy voice service says to wait', async () => {
    briefAnswer = async () => {
      throw new ApiError('busy', 429, undefined, { error: 'voice_rate_limited' });
    };
    render(<Page />);
    fireEvent.click(button());
    const error = await screen.findByTestId('live-voice-brief-error');
    expect(error.textContent).toBe('Too many voice requests. Try again in a minute.');
  });

  it('no brief yet says so', async () => {
    briefAnswer = async () => {
      throw new ApiError('none', 404, undefined, { error: 'no_brief' });
    };
    render(<Page />);
    fireEvent.click(button());
    expect((await screen.findByTestId('live-voice-brief-error')).dataset.failure).toBe('no_brief');
  });
});
