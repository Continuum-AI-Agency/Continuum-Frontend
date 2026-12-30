import { describe, expect, it } from 'bun:test';
import { LIVE_OP_VERSION, liveOpEnvelopeSchema } from '@continuum/contracts';
import { BRAND_ID, liveModule, moduleId } from './__fixtures__/canvas';
import {
  chunkOps,
  clearOps,
  LIVE_OPS_PER_ENVELOPE,
  modulesToClear,
  restoreOps,
} from './startFresh';

describe('modulesToClear', () => {
  it('takes every module on the canvas that is neither pinned nor locked, whatever its age', () => {
    const modules = [
      liveModule(1),
      liveModule(2, { state: 'aging' }),
      liveModule(3, { pinned: true }),
      liveModule(4, { locked: true }),
      liveModule(5, { state: 'shelved', zone: 'shelf' }),
      liveModule(6, { state: 'removed' }),
    ];
    const order = modules.map((m) => m.id);
    // Module 1 heads the canvas order: it is the headline and stays.
    expect(modulesToClear(modules, order).map((m) => m.id)).toEqual([moduleId(2), moduleId(5)]);
  });

  it('keeps the headline: the first module of the canvas order that is still there', () => {
    const modules = [liveModule(1, { state: 'removed' }), liveModule(2), liveModule(3)];
    const order = [moduleId(1), moduleId(2), moduleId(3)];
    expect(modulesToClear(modules, order).map((m) => m.id)).toEqual([moduleId(3)]);
  });

  it('keeps Now’s shared base and clears the person’s own modules', () => {
    // Now's base is Ahora's slot table (LIVE_AHORA_BASE_TYPES); `home-overnight` is one of its types.
    const modules = [
      liveModule(1, { type: 'home-brief', layer: 'base' }),
      liveModule(2, { type: 'home-overnight', layer: 'base' }),
      liveModule(3, { type: 'home-setup', layer: 'base' }),
      liveModule(4, { layer: 'base' }),
      liveModule(5, { type: 'home-overnight', layer: 'personal' }),
      liveModule(6, { layer: 'personal' }),
    ];
    const order = modules.map((module) => module.id);
    expect(modulesToClear(modules, order, 'now').map((m) => m.id)).toEqual([
      moduleId(4),
      moduleId(5),
      moduleId(6),
    ]);
  });

  it('clears Home modules on a saved board like any other', () => {
    const modules = [liveModule(1), liveModule(2, { type: 'home-health' })];
    const order = modules.map((module) => module.id);
    expect(modulesToClear(modules, order, 'saved').map((m) => m.id)).toEqual([moduleId(2)]);
  });
});

describe('the ops "Empezar de cero" sends', () => {
  it('removes each cleared module, in envelopes the Backend accepts', () => {
    const modules = Array.from({ length: 45 }, (_, i) => liveModule(i + 1));
    const chunks = chunkOps(clearOps(modules));
    expect(chunks.map((chunk) => chunk.length)).toEqual([20, 20, 5]);
    expect(LIVE_OPS_PER_ENVELOPE).toBe(20);
    for (const ops of chunks) {
      const parsed = liveOpEnvelopeSchema.safeParse({
        version: LIVE_OP_VERSION,
        brandId: BRAND_ID,
        ops,
        origin: 'user',
      });
      expect(parsed.success).toBe(true);
    }
    expect(chunks[0]?.[0]).toEqual({ op: 'remove', moduleId: moduleId(1) });
  });

  it('Undo places each module back with its own id, read and words', () => {
    const pending = liveModule(2, {
      envelope: { status: 'pending', reasonCode: 'job_running', source: { surface: 'http' } },
    });
    const ops = restoreOps([liveModule(1), pending], [moduleId(1), moduleId(2)], 0);
    expect(ops[0]).toEqual({
      op: 'place',
      module: {
        id: moduleId(1),
        type: 'example-type-1',
        title: 'Module 1',
        reason: 'Reason 1',
        params: { range: 'last_7d' },
        spec: { tool: 'example_tool', args: {} },
        size: 'M',
        envelope: { status: 'ready', data: { value: 1 }, source: { surface: 'http' } },
      },
    });
    // A read still in flight is read again instead of being stored as pending.
    expect(ops[1]?.module?.envelope).toBeUndefined();
    expect(
      liveOpEnvelopeSchema.safeParse({
        version: LIVE_OP_VERSION,
        brandId: BRAND_ID,
        ops,
        origin: 'user',
      }).success,
    ).toBe(true);
  });

  it('Undo replays the canvas order through "a place lands under the headline"', () => {
    const order = [1, 2, 3, 4].map(moduleId);
    const cleared = [3, 1, 4, 2].map((n) => liveModule(n));
    const ids = (stayed: number) => restoreOps(cleared, order, stayed).map((op) => op.module?.id);
    // Emptied canvas: the first becomes the headline again, the rest land under it in reverse.
    expect(ids(0)).toEqual([1, 4, 3, 2].map(moduleId));
    // Under a pinned module that stayed: every one lands under it, so all go in reverse.
    expect(ids(1)).toEqual([4, 3, 2, 1].map(moduleId));
  });
});
