// The Phase 0 (plan 073) large-canvas bench: five canvas operations on a 1,000-node canvas
// shaped like the largest production canvas, through the variant's own Frontend code.
//   bun run canvas:perf:bench                       base (pre-Phase 0) against this checkout
//   strobe bench bench/canvas-perf/canvas-perf.bench.ts --head . --check     each case once
import { bench, script } from '@hona/strobe';

const op = (name: string) => ({
  targets: ['canvas'],
  primary: 'cpu.work',
  metrics: ['run.duration'],
  run: (ctx: { call: (fn: string) => Promise<unknown> }) => ctx.call(name),
});

export default bench({
  targets: { canvas: script('./lib.ts') },
  cases: {
    'remote update apply': op('remoteApply'),
    'validate graph': op('validate'),
    'styled edges': op('styledEdges'),
    'lean save': op('leanSave'),
    'collision drop': op('collisionDrop'),
  },
});
