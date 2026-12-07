// What an inbox Action keeps of its pre-launch review (F16). A write that ran the review before it
// was sent to the inbox carries the target that was reviewed, the reds that stood and the exception
// note that let them through, in `confirm.args.prelaunch`. The card re-runs the review of that
// target (an approval rests on a review of what it is about to approve) and shows the note.

import {
  type LiveInboxAction,
  type PrelaunchAcceptedException,
  type PrelaunchTarget,
  prelaunchAcceptedExceptionSchema,
  prelaunchCheckKeySchema,
  prelaunchTargetSchema,
} from '@continuum/contracts';
import { z } from 'zod';

const carrySchema = z.object({
  target: prelaunchTargetSchema,
  targetHash: z.string().min(1),
  redKeys: z.array(prelaunchCheckKeySchema),
  exception: prelaunchAcceptedExceptionSchema.nullable(),
});

export type ActionPrelaunch = {
  target: PrelaunchTarget;
  exception: PrelaunchAcceptedException | null;
};

/** The review an Action carries, or null when it was filed without one. */
export function prelaunchOfAction(action: LiveInboxAction): ActionPrelaunch | null {
  const parsed = carrySchema.safeParse(action.confirm.args.prelaunch);
  return parsed.success ? { target: parsed.data.target, exception: parsed.data.exception } : null;
}
