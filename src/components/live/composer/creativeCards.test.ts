import { describe, expect, it } from 'bun:test';
import type { OrganicFrame } from '@/lib/jaina/turnParts';
import { asksForTab, creativeCardsOf } from './creativeCards';

const ROOM = '00000000-0000-4000-8000-00000000c0a1';
const OTHER_ROOM = '00000000-0000-4000-8000-00000000c0b1';
const P1 = '00000000-0000-4000-8000-00000000c0a2';
const P2 = '00000000-0000-4000-8000-00000000c0a3';
const filed = (proposalId: string, revision: number, roomId = ROOM): OrganicFrame => ({
  partId: `${proposalId}:${revision}`,
  type: 'ui.creative_proposal',
  data: { sessionId: 'thread-1', roomId, proposalId, revision, status: 'proposed' },
});
const shape = (cards: ReturnType<typeof creativeCardsOf>) =>
  Object.fromEntries(
    [...cards.byTurn].map(([turn, placed]) => [
      turn,
      placed.map((one) => [one.proposal.proposalId, one.proposal.revision, one.current]),
    ]),
  );

describe('creativeCardsOf', () => {
  it('draws a proposal once, at the turn that filed its latest revision', () => {
    const cards = creativeCardsOf([
      { id: 'a', frames: [filed(P1, 1)] },
      { id: 'b', frames: [] },
      { id: 'c', frames: [filed(P1, 2)] },
      { id: 'd', frames: [filed(P1, 1)] },
    ]);
    expect(shape(cards)).toEqual({ c: [[P1, 2, true]] });
    expect(cards.lastRoomId).toBe(ROOM);
  });

  it('only the last proposal of a room can be read from it; an earlier one is a pointer', () => {
    const cards = creativeCardsOf([
      { id: 'a', frames: [filed(P1, 1)] },
      { id: 'b', frames: [filed(P2, 1)] },
    ]);
    expect(shape(cards)).toEqual({ a: [[P1, 1, false]], b: [[P2, 1, true]] });
    const rooms = creativeCardsOf([
      { id: 'a', frames: [filed(P1, 1)] },
      { id: 'b', frames: [filed(P2, 1, OTHER_ROOM)] },
    ]);
    expect(shape(rooms)).toEqual({ a: [[P1, 1, true]], b: [[P2, 1, true]] });
    expect(rooms.lastRoomId).toBe(OTHER_ROOM);
  });

  it('is empty without proposals', () => {
    expect(creativeCardsOf([{ id: 'a', frames: [] }])).toEqual({ byTurn: new Map(), lastRoomId: null });
  });
});

it('asks for a tab only on the frame that says one is needed', () => {
  const needed = { partId: 'n', type: 'ui.creative_project_needed' };
  expect(asksForTab([{ ...needed, data: { sessionId: 'thread-1' } }])).toBe(true);
  expect(asksForTab([{ ...needed, data: {} }])).toBe(false);
  expect(asksForTab([filed(P1, 1)])).toBe(false);
});
