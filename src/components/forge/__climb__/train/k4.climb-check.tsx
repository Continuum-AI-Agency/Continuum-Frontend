// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// k4 (train, rubric v2): HyperFrames seed · golden · edited, only an older package: seeded workspace retyped, compile answers for the previous revision.
import { journey } from '../harness/journey';

journey({
  id: 'k4',
  kind: 'seed',
  lineage: 'golden',
  progress: 'older',
  templateName: 'Halftime Promo',
  saved: { revision: 3, commands: 0 },
  edit: { text: 'AMBOS EQUIPOS ANOTAN' },
  image: { name: 'Hero banner', width: 600, height: 200 },
  pick: { width: 1200, height: 200 },
  agent: { layer: 'Hero banner', nodeId: 'aep:63:80' },
});
