// Which creative proposal each turn draws. A `ui.creative_proposal` frame only points at a
// proposal, so the same one can be named by several turns ("cámbiale el gancho" files a newer
// revision): it is drawn once, at the turn that filed its latest revision.

import {
  type CreativeProposalFrameData,
  creativeProjectNeededFrameDataSchema,
  ORGANIC_CREATIVE_PROJECT_NEEDED_FRAME,
} from '@continuum/contracts';
import { creativeProposalsOf } from '@/components/jaina/CreativeProposalCards';
import type { OrganicFrame } from '@/lib/jaina/turnParts';

/** Jaina was asked for a creative with no project chosen: she asks which tab it goes in. */
export const asksForTab = (frames: readonly OrganicFrame[]): boolean =>
  frames.some(
    (frame) =>
      frame.type === ORGANIC_CREATIVE_PROJECT_NEEDED_FRAME &&
      creativeProjectNeededFrameDataSchema.safeParse(frame.data).success,
  );

export type PlacedProposal = {
  proposal: CreativeProposalFrameData;
  /**
   * The last one its conversation filed in its room. The engine reads a room by its newest
   * proposal, so only this one can be drawn from that read; an earlier one stays a pointer.
   */
  current: boolean;
};

export type CreativeCards = {
  byTurn: ReadonlyMap<string, PlacedProposal[]>;
  /** The room the conversation filed its last proposal in. */
  lastRoomId: string | null;
};

export function creativeCardsOf(
  turns: readonly { id: string; frames: readonly OrganicFrame[] }[],
): CreativeCards {
  // In filing order: a proposal filed again moves to the end.
  const filed = new Map<string, { turnId: string; proposal: CreativeProposalFrameData }>();
  for (const { id: turnId, frames } of turns) {
    for (const proposal of creativeProposalsOf(frames)) {
      const prior = filed.get(proposal.proposalId);
      if (prior && prior.proposal.revision > proposal.revision) continue;
      filed.delete(proposal.proposalId);
      filed.set(proposal.proposalId, { turnId, proposal });
    }
  }
  const lastOf = new Map<string, string>();
  const scopeOf = (p: CreativeProposalFrameData) => `${p.sessionId}\n${p.roomId}`;
  let lastRoomId: string | null = null;
  for (const { proposal } of filed.values()) {
    lastOf.set(scopeOf(proposal), proposal.proposalId);
    lastRoomId = proposal.roomId;
  }
  const byTurn = new Map<string, PlacedProposal[]>();
  for (const { turnId, proposal } of filed.values()) {
    const placed = byTurn.get(turnId) ?? [];
    placed.push({ proposal, current: lastOf.get(scopeOf(proposal)) === proposal.proposalId });
    byTurn.set(turnId, placed);
  }
  return { byTurn, lastRoomId };
}
