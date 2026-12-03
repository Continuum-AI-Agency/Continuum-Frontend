// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k5 (train, rubric v2): HyperFrames seed · variant r5 · edited, package ready: seeded variant workspace moved, verified package.
import { journey } from '../harness/journey';

journey({
  id: 'k5',
  kind: 'seed',
  lineage: 'variant',
  progress: 'ready',
  templateName: 'Derby Night',
  variant: { name: 'Derby Night Red', revision: 5, parentName: 'Derby Night' },
  edit: { x: 160 },
  watch: 'compile',
  image: { name: 'Sponsor logo', width: 300, height: 100 },
  pick: { width: 300, height: 150 },
  agent: { layer: 'White Box', nodeId: 'aep:63:70' },
});
