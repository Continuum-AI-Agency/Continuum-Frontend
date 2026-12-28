import { afterEach, describe, expect, it } from 'bun:test';
import type { JainaProgressPart } from '@continuum/contracts';
import { activeTurnProgress, progressNowMs, setActiveTurnProgress, waitingPartFor } from './store';
import { partDoing, partWait } from './words';

const part = (atMs: number, status: 'working' | 'ready'): JainaProgressPart => ({
  atMs,
  items: [
    {
      id: 'module:top-ads',
      kind: 'module',
      type: 'top-ads',
      label: 'Mejores anuncios',
      status,
      startedMs: 0,
      etaMs: 20_000,
    },
    {
      id: 'analysis:paid',
      kind: 'analysis',
      leg: 'paid',
      label: 'Tu pauta',
      status: 'working',
      startedMs: 0,
      etaMs: 50_000,
    },
  ],
});

afterEach(() => setActiveTurnProgress(null));

describe('the active turn progress', () => {
  it('restarts its clock only for a snapshot that says something new', () => {
    setActiveTurnProgress(part(6_000, 'working'));
    const first = activeTurnProgress();
    setActiveTurnProgress(part(6_000, 'working'));
    expect(activeTurnProgress()).toBe(first);
    setActiveTurnProgress(part(9_000, 'working'));
    expect(activeTurnProgress()).not.toBe(first);
    setActiveTurnProgress(null);
    expect(activeTurnProgress()).toBeNull();
  });

  it('names the part a canvas module is waiting to be, until it lands or the turn ends', () => {
    setActiveTurnProgress(part(6_000, 'working'));
    const active = activeTurnProgress();
    expect(waitingPartFor(active, 'top-ads')?.label).toBe('Mejores anuncios');
    expect(waitingPartFor(active, 'other')).toBeNull();
    setActiveTurnProgress(part(9_000, 'ready'));
    expect(waitingPartFor(activeTurnProgress(), 'top-ads')).toBeNull();
    setActiveTurnProgress({ ...part(9_000, 'working'), doneMs: 9_000 });
    expect(waitingPartFor(activeTurnProgress(), 'top-ads')).toBeNull();
  });

  it('runs the snapshot time on from when it arrived', () => {
    setActiveTurnProgress(part(6_000, 'working'));
    const active = activeTurnProgress();
    if (!active) throw new Error('no progress');
    expect(progressNowMs(active, active.receivedAt + 2_500)).toBe(8_500);
  });
});

describe('the words for a part on its way', () => {
  it('says what it is doing and how long it should still take, never a negative time', () => {
    const [module, analysis] = part(6_000, 'working').items;
    if (!module || !analysis) throw new Error('fixture');
    expect(partDoing(module, 'es')).toBe('Leyendo sus datos');
    expect(partDoing({ ...analysis, tool: 'get_top_meta_campaigns' }, 'es')).toBe(
      'Leyendo campañas de Meta',
    );
    expect(partDoing(analysis, 'en')).toBe('Comparing what I read');
    expect(partWait(module, 6_000, 'es')).toBe('~15 s');
    expect(partWait(module, 25_000, 'es')).toBe('en un momento');
    expect(partWait({ ...module, etaMs: undefined }, 6_000, 'es')).toBeNull();
  });
});
