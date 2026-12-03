// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k8 (train, rubric v2): AE package (ZIP) · variant r6 · edited, only an older package: saved 2-command draft moved again, compile answers for the previous revision.
import { journey } from '../harness/journey';

journey({
  id: 'k8',
  kind: 'package',
  lineage: 'variant',
  progress: 'older',
  templateName: 'Match Day',
  variant: { name: 'Match Day Late Kickoff', revision: 6, parentName: 'Match Day' },
  saved: { revision: 3, commands: 2 },
  edit: { x: 175 },
  image: { name: 'Stadium', width: 1920, height: 1080 },
  pick: { width: 1280, height: 720 },
  agent: { layer: 'White Box', nodeId: 'aep:63:70' },
});
