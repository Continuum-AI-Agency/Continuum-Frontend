// The transport of a preview run: framing, order, gaps, refusals and cancelling. The report's
// sections are covered in agentClient.test.ts.

import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import {
  cancelOnboardingPreview,
  fetchPreviewStatus,
  type OnboardingPreviewEvent,
  resumeOnboardingPreview,
} from './agentClient';
import {
  isRecoverablePreviewError,
  PreviewRequestError,
  PreviewSequenceGapError,
} from './previewErrors';

const evidence = {
  revision: 1,
  usable: true,
  identity: { status: 'resolved', candidates: [] },
  facts: [
    {
      id: 'name',
      field: 'name',
      value: 'Café Ñandú',
      basis: 'observed',
      source_ids: ['site'],
      quote: null,
    },
  ],
};
const HANDSHAKE = 'event: run\ndata: {"run_id":"run-1","reused":true}\n\n';
const numbered = (seq: number, body: Record<string, unknown>, eol = '\n') =>
  `id: ${seq}${eol}data: ${JSON.stringify(body)}${eol}${eol}`;

let fetchSpy: ReturnType<typeof spyOn>;
beforeEach(() => {
  fetchSpy = spyOn(globalThis, 'fetch');
});
afterEach(() => fetchSpy.mockRestore());

const answer = (body: BodyInit, status = 200) =>
  fetchSpy.mockResolvedValueOnce(new Response(body, { status }));
const answerJson = (body: unknown, status = 200) => answer(JSON.stringify(body), status);

async function read(options: Partial<Parameters<typeof resumeOnboardingPreview>[1]> = {}) {
  const events: OnboardingPreviewEvent[] = [];
  const sequences: number[] = [];
  await resumeOnboardingPreview('run-1', {
    onEvent: (event) => events.push(event),
    onSequence: (sequence) => sequences.push(sequence),
    ...options,
  });
  return { events, sequences, types: events.map((event) => event.type) };
}

describe('framing', () => {
  it('reads a frame cut in the middle of a letter, handshake included', async () => {
    const bytes = new TextEncoder().encode(HANDSHAKE + numbered(1, { kind: 'evidence', evidence }));
    const chunks = Array.from(bytes, (byte) => Uint8Array.of(byte));
    answer(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      }),
    );
    const { events } = await read();
    const found = events.find((event) => event.type === 'evidence');
    expect(found?.type === 'evidence' && found.evidence.facts[0].value).toBe('Café Ñandú');
  });

  it('reads CRLF frames', async () => {
    answer(HANDSHAKE + numbered(1, { kind: 'evidence', evidence }, '\r\n'));
    expect((await read()).types).toContain('evidence');
  });

  it('passes the unnumbered stopped frame on without counting it', async () => {
    answer(`${HANDSHAKE}event: stopped\ndata: {"kind":"stopped","reason":"cancelled"}\n\n`);
    const { events, sequences } = await read({
      lastEventId: 4,
      detectGaps: { acceptedAfter: null },
    });
    expect(events.at(-1)).toEqual({ type: 'stopped', reason: 'cancelled' });
    expect(sequences).toEqual([]);
  });
});

describe('order', () => {
  const event = (seq: number) => numbered(seq, { kind: 'evidence', evidence });

  it('drops what was already handled before the resume', async () => {
    answer(HANDSHAKE + event(4) + event(5) + event(6));
    expect((await read({ lastEventId: 5 })).sequences).toEqual([6]);
  });

  it('stops at a hole, before handling the event after it', async () => {
    answer(HANDSHAKE + event(1) + event(3));
    const sequences: number[] = [];
    const reading = read({
      detectGaps: { acceptedAfter: null },
      onSequence: (sequence) => sequences.push(sequence),
    });
    await expect(reading).rejects.toBeInstanceOf(PreviewSequenceGapError);
    expect(sequences).toEqual([1]);
  });
});

describe('refusals and cancelling', () => {
  it('tells a refusal from a Backend that is restarting', () => {
    const recoverable = (status: number) =>
      isRecoverablePreviewError(new PreviewRequestError('x', status));
    expect([401, 403, 404, 422].map(recoverable)).toEqual([false, false, false, false]);
    expect([408, 500, 503].map(recoverable)).toEqual([true, true, true]);
    expect(isRecoverablePreviewError(new TypeError('network error'))).toBe(true);
  });

  it('cancels that run with a POST', async () => {
    answerJson({ run_id: 'run-1', status: 'failed', cancelled: true });
    expect((await cancelOnboardingPreview('run-1')).cancelled).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toEndWith('/preview/run-1/cancel');
    expect(init.method).toBe('POST');
  });

  it('a refused cancel is an error, not a stopped run', async () => {
    answerJson({ error: 'Forbidden' }, 403);
    await expect(cancelOnboardingPreview('run-1')).rejects.toMatchObject({ status: 403 });
  });
});

describe('checkpoint', () => {
  const status = (checkpoint: unknown) => ({
    runId: 'run-1',
    status: 'running',
    lastSeq: 7,
    checkpoint,
  });

  it('reads the stored evidence', async () => {
    answerJson(status({ last_seq: 7, sources: [], evidence, stop_reason: null }));
    const found = await fetchPreviewStatus('run-1');
    expect(found?.checkpoint?.evidence?.revision).toBe(1);
  });

  it('a checkpoint it cannot read does not cost the status', async () => {
    answerJson(status({ last_seq: 'x' }));
    const found = await fetchPreviewStatus('run-1');
    expect(found?.lastSeq).toBe(7);
    expect(found?.checkpoint ?? null).toBeNull();
  });
});
