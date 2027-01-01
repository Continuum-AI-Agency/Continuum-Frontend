// Which creative proposal each turn draws. A `ui.creative_proposal` frame only points at a
// proposal, so the same one can be named by several turns ("cámbiale el gancho" files a newer
// revision): it is drawn once, at the turn that filed its latest revision.
//
// The frames are read with their contracts schemas (creativeFrames.ts), loaded only once a turn
// carries a creative frame: until then there is nothing to draw, and the schemas' module stays
// out of Live's first-load JS. The frame names are typed by contracts, so a rename fails the build.

import type {
  CreativeProposalFrameData,
  ORGANIC_CREATIVE_PROJECT_NEEDED_FRAME,
  ORGANIC_CREATIVE_PROPOSAL_FRAME,
} from '@continuum/contracts';
import { useEffect, useState } from 'react';
import type { OrganicFrame } from '@/lib/jaina/turnParts';

const PROJECT_NEEDED: typeof ORGANIC_CREATIVE_PROJECT_NEEDED_FRAME = 'ui.creative_project_needed';
const PROPOSAL: typeof ORGANIC_CREATIVE_PROPOSAL_FRAME = 'ui.creative_proposal';

export type CreativeFrameReaders = typeof import('./creativeFrames');
type Turn = { id: string; frames: readonly OrganicFrame[] };

let readers: CreativeFrameReaders | null = null;
let loading: Promise<CreativeFrameReaders> | null = null;

/** Loads the readers once; a chunk that failed (a deploy in between) is fetched again. */
export function loadCreativeFrameReaders(): Promise<CreativeFrameReaders> {
  loading ??= import('./creativeFrames').then(
    (loaded) => {
      readers = loaded;
      return loaded;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

const isCreative = (frame: OrganicFrame) =>
  frame.type === PROPOSAL || frame.type === PROJECT_NEEDED;

/** The readers, once a turn carries a creative frame and they have loaded; null before. */
export function useCreativeFrameReaders(turns: readonly Turn[]): CreativeFrameReaders | null {
  const needed = turns.some(({ frames }) => frames.some(isCreative));
  const [loaded, setLoaded] = useState(readers);
  useEffect(() => {
    if (!needed || loaded) return;
    let live = true;
    loadCreativeFrameReaders().then(
      (next) => {
        if (live) setLoaded(next);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [needed, loaded]);
  return loaded;
}

/** Jaina was asked for a creative with no project chosen: she asks which tab it goes in. */
export const asksForTab = (
  frames: readonly OrganicFrame[],
  frameReaders: CreativeFrameReaders | null,
): boolean =>
  frameReaders !== null &&
  frames.some((frame) => frame.type === PROJECT_NEEDED && frameReaders.projectNeeded(frame.data));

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
  turns: readonly Turn[],
  frameReaders: CreativeFrameReaders | null,
): CreativeCards {
  if (!frameReaders) return { byTurn: new Map(), lastRoomId: null };
  // In filing order: a proposal filed again moves to the end.
  const filed = new Map<string, { turnId: string; proposal: CreativeProposalFrameData }>();
  for (const { id: turnId, frames } of turns) {
    for (const proposal of frameReaders.creativeProposalsOf(frames)) {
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
