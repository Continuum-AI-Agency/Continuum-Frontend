// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k3 (train, rubric v2): AE upload · variant r7 · edited, no package yet: saved 2-command draft moved again, compile still running.
import { journey } from '../harness/journey';

journey({
  id: 'k3',
  kind: 'ae',
  lineage: 'variant',
  progress: 'none',
  templateName: 'Liga Promo',
  variant: { name: 'Summer promo', revision: 7, parentName: 'Liga Promo' },
  saved: { revision: 2, commands: 2 },
  edit: { x: 140 },
  image: { name: 'Team crest', width: 256, height: 256 },
  pick: { width: 512, height: 256 },
  agent: { layer: 'Red Box', nodeId: 'aep:63:71' },
});
