// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k2 (train, rubric v2): AE upload · golden · edited, package ready: price text retyped, verified package for that draft revision.
import { journey } from '../harness/journey';

journey({
  id: 'k2',
  kind: 'ae',
  lineage: 'golden',
  progress: 'ready',
  templateName: 'Promo Precios',
  edit: { text: 'MENOS DE 1.99' },
  watch: 'prepare+native',
  image: { name: 'Bottle shot', width: 400, height: 400 },
  pick: { width: 800, height: 800 },
  agent: { layer: 'White Box', nodeId: 'aep:63:70' },
});
