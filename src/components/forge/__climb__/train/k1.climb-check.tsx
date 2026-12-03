// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k1 (train, rubric v2): AE upload · golden · fresh: the Original opened in the editor, no draft.
import { journey } from '../harness/journey';

journey({
  id: 'k1',
  kind: 'ae',
  lineage: 'golden',
  progress: 'fresh',
  templateName: 'Gallo Prices',
  image: { name: 'Product photo', width: 320, height: 180 },
  pick: { width: 640, height: 360 },
  agent: { layer: 'Red Box', nodeId: 'aep:63:71' },
});
