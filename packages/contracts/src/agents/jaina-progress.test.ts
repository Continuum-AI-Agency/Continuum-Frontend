import { describe, expect, it } from 'bun:test';
import { type JainaProgressPart, jainaProgressPartSchema } from './jaina-progress';
import {
  jainaProgressLeftMs,
  jainaProgressRoundSeconds,
  jainaProgressShare,
  jainaProgressWaiting,
} from './jaina-progress-read';
import { JAINA_TURN_DATA_PART } from './jaina-turn';

const part: JainaProgressPart = {
  atMs: 6_000,
  firstBeatMs: 2_400,
  items: [
    {
      id: 'module:paid-top-ads',
      kind: 'module',
      type: 'paid-top-ads',
      label: 'Ranking por resultados',
      status: 'ready',
      startedMs: 300,
      readyMs: 2_100,
    },
    {
      id: 'module:creative-scale-pause',
      kind: 'module',
      type: 'creative-scale-pause',
      label: 'Qué pausar',
      status: 'working',
      startedMs: 4_000,
      etaMs: 46_000,
    },
    {
      id: 'analysis:organic',
      kind: 'analysis',
      leg: 'organic',
      label: 'Análisis de tus redes',
      status: 'working',
      tool: 'getInstagramInsights',
      startedMs: 300,
      etaMs: 26_000,
    },
    {
      id: 'module:paid-metric-trend',
      kind: 'module',
      type: 'paid-metric-trend',
      label: 'Tendencia',
      status: 'failed',
      startedMs: 300,
    },
  ],
};

describe('the progress part', () => {
  it('parses, and is a facade data part', () => {
    expect(jainaProgressPartSchema.parse(part)).toEqual(part);
    expect(JAINA_TURN_DATA_PART.progress).toBe('data-jaina-progress');
  });

  it('lists what is still on its way and how far along the answer is', () => {
    expect(jainaProgressWaiting(part).map((item) => item.id)).toEqual([
      'module:creative-scale-pause',
      'analysis:organic',
    ]);
    expect(jainaProgressShare(part)).toBe(0.5);
    expect(jainaProgressShare({ atMs: 1, items: [], doneMs: 1 })).toBe(1);
  });

  it('says how long the last waiting part should take, never below zero', () => {
    expect(jainaProgressLeftMs(part)).toBe(40_000);
    expect(jainaProgressLeftMs(part, 50_000)).toBe(0);
    expect(jainaProgressLeftMs({ atMs: 0, items: [] })).toBeNull();
  });

  it('rounds a wait as people say it', () => {
    expect(jainaProgressRoundSeconds(40_000)).toBe(40);
    expect(jainaProgressRoundSeconds(41_900)).toBe(40);
    expect(jainaProgressRoundSeconds(18_000)).toBe(20);
    expect(jainaProgressRoundSeconds(2_000)).toBe(5);
    expect(jainaProgressRoundSeconds(7_200)).toBe(8);
  });
});
