// The live-call panel drawn against an invented call (no real brand, person or conversation; the
// real-data run is live:v3:calllive:bench): the mic toggle shows only where the browser can
// transcribe, pasted text and speech results go out as numbered chunks, each question lands in the
// list, and ending the call shows the V2 review with what waits in the Inbox — in both languages.

import { afterEach, describe, expect, it } from 'bun:test';
import type {
  CallLiveChunkInput,
  CallLiveQuestion,
  LiveCall,
  LiveCallStream,
} from '@continuum/contracts';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import type { CallLiveApi } from './api';
import { CallLiveIndicator } from './CallLiveIndicator';
import { CallLivePanel } from './CallLivePanel';
import { createCallLiveSession } from './session';
import {
  recognitionLang,
  type SpeechRecognitionLike,
  type SpeechResultEvent,
  speechRecognitionCtor,
} from './speech';

afterEach(cleanup);

const BRAND_A = '00000000-0000-4000-8000-0000000000a1';
const BRAND_B = '00000000-0000-4000-8000-0000000000b2';
const STREAM = '00000000-0000-4000-8000-0000000000e5';
const CALL = '00000000-0000-4000-8000-0000000000f6';
const CANVAS = '00000000-0000-4000-8000-0000000000d4';

function Providers({ locale, children }: { locale: 'es' | 'en'; children: ReactNode }) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ common: locale === 'es' ? commonEs : commonEn }}
      timeZone="UTC"
    >
      {children}
    </NextIntlClientProvider>
  );
}

/** An in-memory Backend: every chunk it takes, a question for each "?" chunk. */
function fakeApi() {
  const chunks: CallLiveChunkInput[] = [];
  let stream: LiveCallStream = {
    id: STREAM,
    brandId: BRAND_A,
    title: 'Revisión semanal',
    status: 'live',
    canvasId: CANVAS,
    callId: null,
    chunks: 0,
    transcriptChars: 0,
    settledChars: 0,
    questions: [],
    startedAt: '2026-12-05T15:00:00.000Z',
    closedAt: null,
  };
  const review: LiveCall = {
    id: CALL,
    brandId: BRAND_A,
    title: 'Revisión semanal',
    source: 'paste',
    format: 'txt',
    occurredAt: '2026-12-05T15:00:00.000Z',
    status: 'extracted',
    sessionId: CANVAS,
    extraction: {
      questions: [],
      requests: [
        {
          text: 'Necesito el reporte del mes.',
          span: { start: 0, end: 28, quote: 'Necesito el reporte del mes.' },
        },
      ],
      decisions: [],
    },
    createdBy: null,
    createdAt: '2026-12-05T15:00:00.000Z',
  };
  const api: CallLiveApi = {
    start: async () => ({ stream }),
    listLive: async () => ({ streams: [] }),
    get: async () => ({ stream }),
    chunk: async (_id, body) => {
      chunks.push(body);
      const placed: CallLiveQuestion[] = /\?|^cu[aá]nto/i.test(body.text)
        ? [
            {
              index: stream.questions.length,
              text: body.text,
              quote: body.text,
              spanStart: stream.transcriptChars,
              spanEnd: stream.transcriptChars + body.text.length,
              atSeconds: 75,
              type: 'call-question',
              moduleId: `00000000-0000-4000-8000-00000000010${stream.questions.length}`,
              chunkSeq: body.seq,
              placedMs: 1200,
            },
          ]
        : [];
      stream = {
        ...stream,
        callId: CALL,
        chunks: body.seq,
        transcriptChars: stream.transcriptChars + body.text.length + 1,
        questions: [...stream.questions, ...placed],
      };
      return { stream, placed, replayed: false, capped: false, timings: { totalMs: 1200 } };
    },
    close: async () => ({
      stream: { ...stream, status: 'closed', closedAt: '2026-12-05T15:30:00.000Z' },
      call: review,
      filed: { actions: 1, events: 0 },
      by: 'model',
    }),
  };
  return { api, chunks };
}

/** A stand-in for the browser's recognizer: the test speaks through `heard`. */
class FakeRecognition implements SpeechRecognitionLike {
  static last: FakeRecognition | null = null;
  lang = '';
  continuous = false;
  interimResults = false;
  onresult: ((event: SpeechResultEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  started = 0;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started += 1;
  }
  stop() {
    this.onend?.();
  }
  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
  heard(text: string, isFinal: boolean) {
    const result = Object.assign([{ transcript: text }], { isFinal });
    this.onresult?.({ resultIndex: 0, results: Object.assign([result], {}) });
  }
}

describe('speech detection', () => {
  it('finds the standard or the webkit recognizer, or none', () => {
    expect(speechRecognitionCtor({})).toBeNull();
    expect(speechRecognitionCtor({ webkitSpeechRecognition: FakeRecognition })).toBe(
      FakeRecognition,
    );
    expect(speechRecognitionCtor({ SpeechRecognition: FakeRecognition })).toBe(FakeRecognition);
    expect(recognitionLang('es', 'es-MX')).toBe('es-MX');
    expect(recognitionLang('es', 'en-US')).toBe('es-419');
    expect(recognitionLang('en', undefined)).toBe('en-US');
  });
});

describe('CallLivePanel', () => {
  it('without speech recognition: no mic toggle, the paste box sends numbered chunks', async () => {
    const { api, chunks } = fakeApi();
    render(
      <Providers locale="es">
        <CallLivePanel brandId={BRAND_A} api={api} speech={null} />
      </Providers>,
    );
    fireEvent.change(screen.getByLabelText('Nombre de la llamada'), {
      target: { value: 'Revisión semanal' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la llamada' }));
    await screen.findByText('En vivo');
    expect(screen.queryByTestId('call-live-mic')).toBeNull();
    expect(screen.getByText(/Este navegador no transcribe la voz/)).toBeTruthy();

    const box = screen.getByLabelText('Pegar lo que se va diciendo');
    fireEvent.change(box, { target: { value: 'Cliente: Buenas tardes.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    fireEvent.change(box, { target: { value: 'Cliente: ¿Cuánto gastamos esta semana?' } });
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(screen.getAllByTestId('call-live-question')).toHaveLength(1));
    expect(chunks.map((c) => [c.seq, c.via])).toEqual([
      [1, 'paste'],
      [2, 'paste'],
    ]);
    expect(screen.getByText('1 pregunta en el lienzo')).toBeTruthy();
    expect(screen.getByText('Pregunta de la llamada')).toBeTruthy();
    expect(screen.getByText('min 1:15')).toBeTruthy();
    expect(screen.getByText('en 1.2 s')).toBeTruthy();
  });

  it('a read-only role is told who starts the call, in both languages', async () => {
    const { api } = fakeApi();
    const refusing: CallLiveApi = {
      ...api,
      start: async () => {
        throw new ApiError('read_only', 403, 'read_only', { error: 'read_only' });
      },
    };
    for (const [locale, button, said] of [
      ['es', 'Empezar la llamada', /un operador o un admin la empieza/],
      ['en', 'Start the call', /an operator or admin starts, streams and closes it/],
    ] as const) {
      render(
        <Providers locale={locale}>
          <CallLivePanel brandId={BRAND_A} api={refusing} speech={null} />
        </Providers>,
      );
      fireEvent.click(screen.getByRole('button', { name: button }));
      expect(await screen.findByText(said)).toBeTruthy();
      cleanup();
    }
  });

  it("a brand's client is told the same, not that the call failed (the Backend says client_forbidden)", async () => {
    const { api } = fakeApi();
    const refusing: CallLiveApi = {
      ...api,
      start: async () => {
        throw new ApiError('client_forbidden', 403, 'client_forbidden', {
          error: 'client_forbidden',
        });
      },
    };
    render(
      <Providers locale="es">
        <CallLivePanel brandId={BRAND_A} api={refusing} speech={null} />
      </Providers>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la llamada' }));
    expect(await screen.findByText(/un operador o un admin la empieza/)).toBeTruthy();
  });

  it('with speech recognition: the mic toggle sends each final result, and the end shows the review', async () => {
    const { api, chunks } = fakeApi();
    const opened: string[] = [];
    render(
      <Providers locale="en">
        <CallLivePanel
          brandId={BRAND_A}
          api={api}
          speech={FakeRecognition}
          onOpenCanvas={(id) => opened.push(id)}
        />
      </Providers>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start the call' }));
    const mic = await screen.findByTestId('call-live-mic');
    expect(screen.getByText(/The microphone hears whoever is at this computer/)).toBeTruthy();
    fireEvent.click(mic);
    const recognizer = FakeRecognition.last as FakeRecognition;
    expect(recognizer.continuous).toBe(true);
    expect(recognizer.lang).toBe('en-US');
    act(() => recognizer.heard('cuánto gastamos en meta', false));
    expect(screen.getByText('cuánto gastamos en meta')).toBeTruthy();
    act(() => recognizer.heard('cuánto gastamos en meta esta semana', true));
    await waitFor(() => expect(screen.getAllByTestId('call-live-question')).toHaveLength(1));
    expect(chunks).toEqual([
      {
        brandId: BRAND_A,
        seq: 1,
        text: 'cuánto gastamos en meta esta semana',
        via: 'speech',
        locale: 'en',
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Show the canvas' }));
    expect(opened).toEqual([CANVAS]);

    fireEvent.click(screen.getByTestId('call-live-end'));
    await screen.findByTestId('call-review');
    expect(screen.getByText(/1 request in the Inbox \(proposed, not run\)/)).toBeTruthy();
  });

  it('the call keeps listening after the panel closes (the canvas is opened), and the header indicator stops it', async () => {
    const { api, chunks } = fakeApi();
    const session = createCallLiveSession({ api, speech: FakeRecognition });
    const panel = render(
      <Providers locale="en">
        <CallLivePanel brandId={BRAND_A} session={session} />
      </Providers>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start the call' }));
    fireEvent.click(await screen.findByTestId('call-live-mic'));
    const recognizer = FakeRecognition.last as FakeRecognition;
    // The Agency sheet closes to show the canvas: the panel unmounts, the microphone does not stop.
    panel.unmount();
    act(() => recognizer.heard('how much did we spend on meta this week?', true));
    await waitFor(() => expect(chunks).toHaveLength(1));
    expect(chunks[0]?.via).toBe('speech');

    let opened = 0;
    render(
      <Providers locale="en">
        <CallLiveIndicator brandId={BRAND_A} session={session} onOpenPanel={() => (opened += 1)} />
      </Providers>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open the live call' }));
    expect(opened).toBe(1);
    expect(screen.getByText('Live · Listening')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }));
    expect(session.get().listening).toBe(false);
    expect(screen.getByText('Live')).toBeTruthy();

    // Reopened, the panel shows the same call with its question.
    render(
      <Providers locale="en">
        <CallLivePanel brandId={BRAND_A} session={session} />
      </Providers>,
    );
    expect(screen.getAllByTestId('call-live-question')).toHaveLength(1);
  });

  it('another brand sees no call, and switching brands stops the microphone', async () => {
    const { api } = fakeApi();
    const session = createCallLiveSession({ api, speech: FakeRecognition });
    await session.start(BRAND_A, 'Weekly review', 'en');
    session.startMic('en-US', 'en');
    expect(session.get().listening).toBe(true);
    render(
      <Providers locale="en">
        <CallLiveIndicator brandId={BRAND_B} session={session} onOpenPanel={() => undefined} />
      </Providers>,
    );
    expect(screen.queryByTestId('call-live-indicator')).toBeNull();
    expect(session.get().listening).toBe(false);
  });

  it('a recognizer that fails says why instead of "Listening…" forever', async () => {
    for (const [error, said] of [
      ['network', /speech recognition is not responding/],
      ['audio-capture', /could not find a microphone/],
      ['not-allowed', /did not allow the microphone/],
    ] as const) {
      const { api } = fakeApi();
      render(
        <Providers locale="en">
          <CallLivePanel brandId={BRAND_A} api={api} speech={FakeRecognition} />
        </Providers>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Start the call' }));
      fireEvent.click(await screen.findByTestId('call-live-mic'));
      const recognizer = FakeRecognition.last as FakeRecognition;
      act(() => recognizer.fail(error));
      expect(recognizer.started).toBe(1);
      expect(screen.getByTestId('call-live-mic-problem').textContent).toMatch(said);
      expect(screen.queryByText('Listening…')).toBeNull();
      cleanup();
    }
  });

  it('a recognizer that keeps ending with nothing heard stops being restarted', async () => {
    const { api } = fakeApi();
    const session = createCallLiveSession({ api, speech: FakeRecognition });
    await session.start(BRAND_A, 'Weekly review', 'en');
    session.startMic('en-US', 'en');
    const recognizer = FakeRecognition.last as FakeRecognition;
    for (let i = 0; i < 10; i += 1) recognizer.onend?.();
    expect(recognizer.started).toBe(6);
    expect(session.get().listening).toBe(false);
    expect(session.get().micProblem).toBe('unavailable');
  });
});
