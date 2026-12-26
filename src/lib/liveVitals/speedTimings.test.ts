import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import type { UIMessageChunk } from 'ai';
import { startLiveChatTurn, tapLiveChatStream } from './chatTiming';
import {
  endLiveVisit,
  ensureLiveVisit,
  flushLiveVitalsOnLeave,
  noteCanvasShown,
  releaseCanvasShown,
  reportCanvasReady,
  reportTabSwitchReady,
  setLiveVitalsIdentity,
  setLiveVitalsToken,
  tabSwitchPending,
} from './reporter';
import type { LiveVitalsBatch } from './types';

const BRAND = '00000000-0000-4000-8000-000000000001';

let clock = 0;
let beacons: Blob[] = [];
let nowSpy: ReturnType<typeof spyOn>;

beforeEach(() => {
  clock = 0;
  beacons = [];
  nowSpy = spyOn(performance, 'now').mockImplementation(() => clock);
  (navigator as unknown as { sendBeacon: (url: string, body: Blob) => boolean }).sendBeacon = (
    _url,
    body,
  ) => {
    beacons.push(body);
    return true;
  };
  setLiveVitalsIdentity({ brandId: BRAND, page: '/[locale]/dashboard' });
  setLiveVitalsToken('token');
});

afterEach(() => {
  endLiveVisit();
  nowSpy.mockRestore();
});

async function sent(): Promise<LiveVitalsBatch['metrics']> {
  const batches = await Promise.all(
    beacons.map(async (b) => JSON.parse(await b.text()) as LiveVitalsBatch),
  );
  return batches.flatMap((batch) => batch.metrics);
}

describe('canvas opens', () => {
  it('a canvas opened after the visit’s first is a tab switch, timed until it is ready', async () => {
    ensureLiveVisit();
    expect(noteCanvasShown('now')).toBe(1);
    clock = 800;
    reportCanvasReady(4);
    clock = 1000;
    expect(noteCanvasShown('canvas-a')).toBe(2);
    expect(tabSwitchPending()).toBe(true);
    clock = 1450;
    reportTabSwitchReady();
    expect(tabSwitchPending()).toBe(false);
    clock = 2000;
    noteCanvasShown('now');
    clock = 2100;
    reportTabSwitchReady();
    endLiveVisit();
    const metrics = await sent();
    expect(metrics.filter((m) => m.name !== 'live-canvas-ready')).toEqual([
      { name: 'live-tab-switch-ready', value: 450, rating: 'good', family: 'saved', settled: true },
      { name: 'live-tab-switch-ready', value: 100, rating: 'good', family: 'now', settled: true },
    ]);
    expect(metrics.find((m) => m.name === 'live-canvas-ready')?.value).toBe(800);
  });

  it('a canvas left before it was ready is recorded with its wait, not settled', async () => {
    ensureLiveVisit();
    noteCanvasShown('now');
    clock = 7000;
    noteCanvasShown('canvas-a');
    clock = 9500;
    endLiveVisit();
    expect(await sent()).toEqual([
      { name: 'live-canvas-ready', value: 7000, rating: 'poor', settled: false },
      {
        name: 'live-tab-switch-ready',
        value: 2500,
        rating: 'good',
        family: 'saved',
        settled: false,
      },
    ]);
  });

  it('leaving the page sends what was still loading', async () => {
    ensureLiveVisit();
    noteCanvasShown('now');
    clock = 3000;
    flushLiveVitalsOnLeave();
    expect(await sent()).toEqual([
      { name: 'live-canvas-ready', value: 3000, rating: 'poor', settled: false },
    ]);
  });

  it('the same canvas let go and shown again in one task is a remount, not a switch', async () => {
    ensureLiveVisit();
    noteCanvasShown('now');
    releaseCanvasShown('now');
    expect(noteCanvasShown('now')).toBe(1);
    expect(tabSwitchPending()).toBe(false);
    releaseCanvasShown('now');
    await Promise.resolve();
    expect(noteCanvasShown('now')).toBe(2);
    expect(tabSwitchPending()).toBe(true);
  });
});

describe('chat turns', () => {
  it('records nothing outside Live', () => {
    expect(startLiveChatTurn('jaina')).toBeNull();
  });

  it('records the first useful content once and the end; a failed turn is not settled', async () => {
    ensureLiveVisit();
    const turn = startLiveChatTurn('organic');
    clock = 2700;
    turn?.content();
    clock = 3100;
    turn?.content();
    clock = 9300;
    turn?.complete('error');
    turn?.complete('done');
    endLiveVisit();
    expect(await sent()).toEqual([
      {
        name: 'live-chat-first-content',
        value: 2700,
        rating: 'good',
        family: 'organic',
        settled: true,
      },
      {
        name: 'live-chat-complete',
        value: 9300,
        rating: 'poor',
        family: 'organic',
        settled: false,
      },
    ]);
  });

  it('times Jaina’s stream as it passes, unchanged: a module is useful content', async () => {
    ensureLiveVisit();
    const turn = startLiveChatTurn('jaina');
    if (!turn) throw new Error('a Live visit is open');
    const chunks = [
      { type: 'start' },
      { type: 'data-jaina-analysis-progress', data: {} },
      { type: 'data-jaina-live-canvas', data: {} },
      { type: 'text-delta', id: 't', delta: 'Hola' },
      { type: 'finish', messageMetadata: { status: 'completed' } },
    ] as unknown as UIMessageChunk[];
    let i = 0;
    const source = new ReadableStream<UIMessageChunk>({
      pull(controller) {
        clock += 1000;
        const next = chunks[i++];
        if (next) controller.enqueue(next);
        else controller.close();
      },
    });
    const out: UIMessageChunk[] = [];
    const reader = tapLiveChatStream(source, turn).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out.push(value);
    }
    expect(out).toEqual(chunks);
    endLiveVisit();
    const metrics = await sent();
    expect(metrics.map((m) => [m.name, m.settled])).toEqual([
      ['live-chat-first-content', true],
      ['live-chat-complete', true],
    ]);
    expect(metrics[0]?.value).toBeLessThan(metrics[1]?.value ?? 0);
  });
});
