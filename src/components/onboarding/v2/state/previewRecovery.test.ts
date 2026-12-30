// A preview run read over the real stream client: only fetch is faked, answering with the frames
// the Backend writes. Covers what a customer goes through when the connection does not hold.

import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import type { OnboardingEvidence, OnboardingSourceStatus } from '@continuum/contracts';
import { cancelOnboardingPreview } from '@/lib/onboarding/agentClient';
import { PreviewStoppedError } from '@/lib/onboarding/previewErrors';
import {
  type AgentPreviewBuckets,
  type AgentPreviewCheckpoint,
  type AgentPreviewInput,
  reconnectDelayMs,
  runAgentPreview,
} from './agentPreview';

const RUN = 'run-1';
const site = (status: 'reading' | 'ready'): OnboardingSourceStatus => ({
  id: 'site',
  kind: 'website',
  url: 'https://acme.com/',
  status,
});
const evidence = (revision: number, name: string): OnboardingEvidence => ({
  revision,
  usable: true,
  identity: { status: 'resolved', candidates: [] },
  facts: [
    {
      id: 'name',
      field: 'name',
      value: name,
      basis: 'observed',
      source_ids: ['site'],
      quote: null,
    },
  ],
});

const handshake = `event: run\ndata: ${JSON.stringify({ run_id: RUN, reused: false })}\n\n`;
const frame = (seq: number, body: Record<string, unknown>) =>
  `id: ${seq}\nevent: ${body.kind}\ndata: ${JSON.stringify({ ...body, seq })}\n\n`;
// `stopped` is read from the run, not from its events, so it carries no id.
const unnumbered = (body: Record<string, unknown>) =>
  `event: ${body.kind}\ndata: ${JSON.stringify(body)}\n\n`;
const voice = (seq: number, tone: string) =>
  frame(seq, { kind: 'data', section: 'voice', data: { tone } });
const complete = (seq: number) => frame(seq, { kind: 'complete', phase: 'preview', status: 'ok' });

/**
 * `drop` breaks the connection after the frames, as a proxy or a restart does. An `open` one
 * ends only when the request is aborted, which fails its body as fetch does.
 */
function stream(
  frames: string[],
  end: 'close' | 'drop' | 'open' = 'close',
  signal?: AbortSignal | null,
): Response {
  const chunks = frames.map((text) => new TextEncoder().encode(text));
  let next = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        if (next < chunks.length) {
          controller.enqueue(chunks[next]);
          next += 1;
        } else if (end === 'close') controller.close();
        else if (end === 'drop') controller.error(new TypeError('network error'));
        else
          return new Promise<void>((resolve) => {
            const fail = () => {
              controller.error(new DOMException('Aborted', 'AbortError'));
              resolve();
            };
            if (signal?.aborted) fail();
            else signal?.addEventListener('abort', fail, { once: true });
          });
      },
    }),
    { status: 200 },
  );
}

const json = (body: unknown, status = 200) => Response.json(body, { status });
const running = (lastSeq: number, checkpoint: unknown = null) =>
  json({ runId: RUN, status: 'running', lastSeq, checkpoint });

type Route = 'start' | 'events' | 'status' | 'cancel';
type Call = { route: Route; lastEventId: string | null; body: Record<string, unknown> | null };

let calls: Call[];
let answers: Partial<Record<Route, Array<(signal?: AbortSignal | null) => Response>>>;
let fetchSpy: ReturnType<typeof spyOn>;

beforeEach(() => {
  calls = [];
  answers = {};
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (
    url: string,
    init?: RequestInit,
  ) => {
    const path = String(url);
    const route: Route = path.endsWith('/events')
      ? 'events'
      : path.endsWith('/status')
        ? 'status'
        : path.endsWith('/cancel')
          ? 'cancel'
          : 'start';
    calls.push({
      route,
      lastEventId: new Headers(init?.headers).get('Last-Event-ID'),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    const answer = answers[route]?.shift();
    if (!answer) throw new Error(`unexpected ${route} request`);
    return answer(init?.signal);
  }) as unknown as typeof fetch);
});
afterEach(() => fetchSpy.mockRestore());

const routes = () => calls.map((call) => call.route);

function follow(over: Partial<AgentPreviewInput> = {}, signal = new AbortController().signal) {
  const updates: AgentPreviewBuckets[] = [];
  const checkpoints: AgentPreviewCheckpoint[] = [];
  const outcome = runAgentPreview(
    {
      brandId: 'brand-1',
      userId: 'user-1',
      brandName: 'Acme',
      websiteUrl: 'https://acme.com/',
      voiceTags: [],
      inputKey: 'input:1',
      onUpdate: (next) => updates.push(next),
      onCheckpoint: (checkpoint) => checkpoints.push(checkpoint),
      ...over,
    },
    signal,
  );
  return { outcome, updates, checkpoints };
}

describe('early evidence', () => {
  it('shows the first facts before any report section, and asks the run to read the links', async () => {
    answers.start = [
      () =>
        stream([
          handshake,
          frame(1, { kind: 'source', source: site('reading') }),
          frame(2, { kind: 'source', source: site('ready') }),
          frame(3, { kind: 'evidence', evidence: evidence(1, 'Acme') }),
          voice(4, 'Bold'),
          complete(5),
        ]),
    ];
    const { outcome, updates } = follow({ readSources: true });
    await outcome;

    expect(calls[0].body?.read_sources).toBe(true);
    const first = updates.find((update) => update.evidence);
    expect(first?.evidence?.facts[0].value).toBe('Acme');
    expect(first?.voice).toBeNull();
    expect(first?.sources).toEqual([site('ready')]);
  });

  it('never goes back to an older snapshot', async () => {
    answers.start = [
      () =>
        stream([
          handshake,
          frame(1, { kind: 'evidence', evidence: evidence(2, 'Acme Solar') }),
          frame(2, { kind: 'evidence', evidence: evidence(1, 'Acme') }),
          complete(3),
        ]),
    ];
    const { buckets } = await follow().outcome;
    expect(buckets.evidence?.facts[0].value).toBe('Acme Solar');
  });
});

describe('recovery', () => {
  it('resumes a broken connection after the last event and ignores repeats', async () => {
    answers.start = [() => stream([handshake, voice(1, 'Bold')], 'drop')];
    answers.status = [() => running(3)];
    answers.events = [
      () =>
        stream([
          handshake,
          voice(1, 'A repeat that must not land'),
          frame(2, { kind: 'data', section: 'audience', data: { summary: 'Homeowners' } }),
          complete(3),
        ]),
    ];
    const { outcome, checkpoints } = follow();
    const { buckets } = await outcome;

    expect(routes()).toEqual(['start', 'status', 'events']);
    expect(calls[2].lastEventId).toBe('1');
    expect(buckets.voice?.tone).toBe('Bold');
    expect(buckets.audience?.summary).toBe('Homeowners');
    expect(checkpoints.map((c) => [c.runId, c.inputKey, c.lastSeq])).toEqual([
      [RUN, 'input:1', 1],
      [RUN, 'input:1', 2],
      [RUN, 'input:1', 3],
    ]);
    // A checkpoint is what was known then, not a view of what came later.
    expect(checkpoints[0].buckets.audience).toBeNull();
  });

  it('keeps trying while the Backend restarts', async () => {
    answers.start = [() => stream([handshake, voice(1, 'Bold')], 'drop')];
    answers.status = [() => json({ error: 'restarting' }, 503)];
    answers.events = [() => stream([handshake, complete(2)])];
    const { buckets } = await follow().outcome;
    expect(routes()).toEqual(['start', 'status', 'events']);
    expect(buckets.voice?.tone).toBe('Bold');
  });

  it('re-reads from the last good event when one went missing', async () => {
    answers.start = [() => stream([handshake, voice(1, 'Bold'), complete(3)])];
    answers.events = [
      () =>
        stream([
          handshake,
          frame(2, { kind: 'data', section: 'audience', data: { summary: 'Homeowners' } }),
          complete(3),
        ]),
    ];
    const { buckets } = await follow().outcome;
    expect(calls[1]).toMatchObject({ route: 'events', lastEventId: '1' });
    expect(buckets.audience?.summary).toBe('Homeowners');
  });

  it('reads past an event that was never stored instead of asking for ever', async () => {
    answers.start = [() => stream([handshake, voice(1, 'Bold'), complete(3)])];
    answers.events = [() => stream([handshake, complete(3)])];
    const { buckets } = await follow().outcome;
    expect(routes()).toEqual(['start', 'events']);
    expect(buckets.voice?.tone).toBe('Bold');
  });

  it('one unreadable event does not cost the ones after it', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    answers.start = [
      () =>
        stream([
          handshake,
          frame(1, { kind: 'evidence', evidence: { revision: 'x' } }),
          voice(2, 'Bold'),
          complete(3),
        ]),
    ];
    const { buckets } = await follow().outcome;
    warn.mockRestore();
    expect(buckets.evidence).toBeNull();
    expect(buckets.voice?.tone).toBe('Bold');
  });

  it('after a refresh shows the stored evidence first, then replays the rest', async () => {
    answers.status = [
      () =>
        running(2, {
          last_seq: 2,
          sources: [site('ready')],
          evidence: evidence(1, 'Acme'),
          stop_reason: null,
        }),
    ];
    answers.events = [
      () =>
        stream([
          handshake,
          frame(1, { kind: 'source', source: site('reading') }),
          voice(2, 'Bold'),
          complete(3),
        ]),
    ];
    const { outcome, updates } = follow({ resumeRunId: RUN });
    const { buckets } = await outcome;

    expect(calls[1]).toMatchObject({ route: 'events', lastEventId: null });
    const first = updates.find((update) => update.evidence);
    expect(first?.voice).toBeNull();
    // The replay starts at the beginning; it must not show a finished source as being read.
    expect(updates.flatMap((u) => u.sources).every((s) => s.status === 'ready')).toBe(true);
    expect(buckets.voice?.tone).toBe('Bold');
  });

  it('a finished run with nothing for a section does not call it done', async () => {
    answers.start = [
      () =>
        stream([
          handshake,
          frame(1, { kind: 'status', section: 'audience', status: 'running' }),
          voice(2, 'Bold'),
        ]),
    ];
    answers.status = [
      () => json({ runId: RUN, status: 'partial', lastSeq: 2, result: { prompt_version: 1 } }),
    ];
    const { buckets } = await follow().outcome;
    expect(buckets.sectionStatus.voice).toBe('done');
    expect(buckets.sectionStatus.audience).toBe('error');
    expect(buckets.sectionStatus.strategy).toBe('skipped');
  });

  it('waits longer each time, and as long as a busy Backend asks', async () => {
    const { PreviewRateLimitedError } = await import('@/lib/onboarding/previewErrors');
    expect([1, 2, 3, 4, 5, 9].map((n) => reconnectDelayMs(n))).toEqual([
      1_000, 2_000, 4_000, 8_000, 10_000, 10_000,
    ]);
    expect(reconnectDelayMs(1, new PreviewRateLimitedError(12))).toBe(12_000);
  });
});

describe('authorization', () => {
  it('a refused run is not asked for again', async () => {
    answers.start = [() => json({ error: 'You cannot edit this brand' }, 403)];
    await expect(follow().outcome).rejects.toThrow('You cannot edit this brand');
    expect(routes()).toEqual(['start']);
  });

  it('losing access to the brand mid-run ends it, and what was shown stays', async () => {
    answers.start = [() => stream([handshake, voice(1, 'Bold')], 'drop')];
    answers.status = [() => json({ error: 'Forbidden' }, 403)];
    const { outcome, updates } = follow();
    await expect(outcome).rejects.toThrow('network error');
    expect(routes()).toEqual(['start', 'status']);
    expect(updates.at(-1)?.voice?.tone).toBe('Bold');
  });

  it('resuming a run of a brand the caller cannot read shows none of it', async () => {
    answers.status = [() => json({ error: 'Forbidden' }, 403)];
    answers.events = [() => json({ error: 'Forbidden' }, 403)];
    const { outcome, updates } = follow({ resumeRunId: RUN });
    await expect(outcome).rejects.toThrow('Forbidden');
    expect(routes()).toEqual(['status', 'events']);
    expect(updates.every((u) => u.evidence === null && u.voice === null)).toBe(true);
  });
});

describe('stopping', () => {
  it('nothing reaches the screen after the customer moved on', async () => {
    const controller = new AbortController();
    answers.start = [(request) => stream([handshake, voice(1, 'Bold')], 'open', request)];
    const updates: AgentPreviewBuckets[] = [];
    const { outcome } = follow(
      {
        onUpdate: (next) => {
          updates.push(next);
          if (next.voice) controller.abort();
        },
      },
      controller.signal,
    );
    const settled = outcome.catch((error: unknown) => error);
    const seen = await Promise.race([
      settled.then(() => 'ended'),
      new Promise((resolve) => setTimeout(() => resolve('still listening'), 500)),
    ]);
    expect(updates.at(-1)?.voice?.tone).toBe('Bold');
    expect(updates.filter((u) => u.voice)).toHaveLength(1);
    expect(seen).toBe('ended');
    expect(routes()).toEqual(['start']);
  });

  it('a run replaced by a newer one is not a failure and not a result', async () => {
    answers.start = [
      () =>
        stream([
          handshake,
          frame(1, { kind: 'evidence', evidence: evidence(1, 'Acme') }),
          frame(2, { kind: 'status', section: 'voice', status: 'running' }),
          unnumbered({ kind: 'stopped', reason: 'superseded' }),
        ]),
    ];
    const { outcome, updates } = follow();
    await expect(outcome).rejects.toBeInstanceOf(PreviewStoppedError);
    expect(updates.at(-1)).toMatchObject({ stopReason: 'superseded' });
    expect(updates.at(-1)?.sectionStatus.voice).toBe('idle');
    expect(updates.at(-1)?.evidence?.facts[0].value).toBe('Acme');
  });

  it('a cancel that beat the finished report wins over it', async () => {
    answers.start = [
      () =>
        stream([
          handshake,
          voice(1, 'Bold'),
          complete(2),
          unnumbered({ kind: 'stopped', reason: 'cancelled' }),
        ]),
    ];
    const { outcome, updates } = follow();
    await expect(outcome).rejects.toMatchObject({ reason: 'cancelled' });
    expect(routes()).toEqual(['start']);
    expect(updates.at(-1)?.voice?.tone).toBe('Bold');
  });

  it('an event sent again under a higher number changes nothing', async () => {
    const snapshot = { kind: 'evidence', evidence: evidence(1, 'Acme') };
    answers.start = [
      () =>
        stream([
          handshake,
          frame(1, snapshot),
          frame(2, snapshot),
          voice(3, 'Bold'),
          voice(4, 'Bold'),
          complete(5),
        ]),
    ];
    const { buckets } = await follow().outcome;
    expect(buckets.evidence?.facts).toHaveLength(1);
    expect(buckets.voice?.tone).toBe('Bold');
  });

  it('cancelling tells the Backend and reports whether anything was stopped', async () => {
    answers.cancel = [() => json({ run_id: RUN, status: 'failed', cancelled: true })];
    expect(await cancelOnboardingPreview(RUN)).toEqual({
      run_id: RUN,
      status: 'failed',
      cancelled: true,
    });
  });
});
