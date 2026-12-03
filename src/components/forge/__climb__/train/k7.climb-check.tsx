// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k7 (train, rubric v2): PSD design import · variant r3 · fresh: a sale variant opened in the editor, no draft.
import { journey } from '../harness/journey';

journey({
  id: 'k7',
  kind: 'design',
  lineage: 'variant',
  progress: 'fresh',
  templateName: 'Store Banner',
  variant: { name: 'Store Banner Sale', revision: 3, parentName: 'Store Banner' },
  image: { name: 'Shelf photo', width: 640, height: 480 },
  pick: { width: 1280, height: 720 },
  agent: { layer: 'Shelf photo', nodeId: 'aep:63:80' },
});
