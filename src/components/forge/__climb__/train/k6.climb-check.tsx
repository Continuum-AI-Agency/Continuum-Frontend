// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k6 (train, rubric v2): PSD design import · golden · edited, no package yet: headline retyped, compile still running.
import { journey } from '../harness/journey';

journey({
  id: 'k6',
  kind: 'design',
  lineage: 'golden',
  progress: 'none',
  templateName: 'Spring Catalog',
  edit: { text: 'NEW SEASON' },
  image: { name: 'Model photo', width: 1080, height: 1350 },
  pick: { width: 1080, height: 1080 },
  agent: { layer: 'Red Box', nodeId: 'aep:63:71' },
});
