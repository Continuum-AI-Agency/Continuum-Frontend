// The creative frames read with their contracts schemas, as a chunk of its own. The schemas live
// in contracts' streaming/organic.ts, whose module graph (the organic agent's, video's and AI
// Studio's schemas, ~340 KB) Live's first paint never needs: creativeCards.ts loads this module
// once a turn carries a creative frame.

import { creativeProjectNeededFrameDataSchema } from '@continuum/contracts';

export { creativeProposalsOf } from '@/components/jaina/CreativeProposalCards';

/** Whether a `ui.creative_project_needed` frame's data is the contract's. */
export const projectNeeded = (data: unknown): boolean =>
  creativeProjectNeededFrameDataSchema.safeParse(data).success;
