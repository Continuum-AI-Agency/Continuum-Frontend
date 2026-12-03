// The calendar's model: what each card is, how a move that waits in the inbox and a planned week
// lay over the Backend's week, and which drops are moves. Synthetic shape fixture.

import { describe, expect, it } from 'bun:test';
import { boardDataSchema } from '@continuum/contracts';
import { PIECE, syntheticWeek } from './__fixtures__/week.synthetic';
import { layoutWeek, localToday, pieceKindOf, readinessOf, refusalOfDrop } from './model';

const FUTURE = syntheticWeek('2099-01-05', { withTray: true });
const PAST = syntheticWeek('2020-01-06');
const TODAY = '2098-12-31';

describe('the fixture is a board the contract accepts', () => {
  it('parses', () => {
    expect(boardDataSchema.safeParse(FUTURE).success).toBe(true);
    expect(FUTURE.columns.length).toBe(8);
  });
});

describe('what a card is', () => {
  const card = (id: string) => FUTURE.columns.flatMap((c) => c.cards).find((c) => c.id === id);
  it('reads kind and readiness from the card itself', () => {
    expect([
      pieceKindOf(card(PIECE.ready) as never),
      readinessOf(card(PIECE.ready) as never),
    ]).toEqual(['movable', 'ready']);
    expect([
      pieceKindOf(card(PIECE.blocked) as never),
      readinessOf(card(PIECE.blocked) as never),
    ]).toEqual(['movable', 'blocked']);
    expect([
      pieceKindOf(card(PIECE.failed) as never),
      readinessOf(card(PIECE.failed) as never),
    ]).toEqual(['fixed', 'failed']);
    expect([
      pieceKindOf(card('post-synthetic-1') as never),
      readinessOf(card('post-synthetic-1') as never),
    ]).toEqual(['post', 'published']);
    const idea = FUTURE.columns.flatMap((c) => c.cards).find((c) => c.id.startsWith('suggest:'));
    expect([pieceKindOf(idea as never), readinessOf(idea as never)]).toEqual(['suggestion', null]);
    expect(
      readinessOf({ id: 'x', title: 't', entity: { level: 'draft', id: 'x', name: 'x' } }),
    ).toBe('unchecked');
  });
});

describe('layoutWeek', () => {
  it('splits the week from the tray, counts what can publish and marks which days take a drop', () => {
    const layout = layoutWeek(FUTURE, TODAY);
    expect(layout.days.length).toBe(7);
    expect(layout.weekStart).toBe('2099-01-05');
    expect(layout.tray?.pieces.map((p) => p.card.id)).toEqual([PIECE.unscheduled]);
    expect(layout.days.every((d) => d.accepts && !d.isPast)).toBe(true);
    expect(layout.tray?.accepts).toBe(false);
    // ready: the ready one, the scheduled one and the tray's; blocked: the blocked and the failed.
    expect(layout.counts).toEqual({ ready: 3, blocked: 2 });
  });

  it('refuses a day that has passed, and says today still takes a drop', () => {
    const past = layoutWeek(PAST, TODAY);
    expect(past.days.every((d) => d.isPast && !d.accepts)).toBe(true);
    const today = layoutWeek(FUTURE, '2099-01-07');
    expect(today.days.map((d) => d.accepts)).toEqual([false, false, true, true, true, true, true]);
    expect(today.days[2]?.isToday).toBe(true);
  });

  it('lays a move that waits in the inbox over the week, marked, and leaves the Backend week alone', () => {
    const layout = layoutWeek(FUTURE, TODAY, new Map([[PIECE.ready, { day: '2099-01-08' }]]));
    expect(layout.days[0]?.pieces).toEqual([]);
    const moved = layout.days[3]?.pieces.find((p) => p.card.id === PIECE.ready);
    expect(moved?.movedFrom).toBe('2099-01-05');
    // The input board is untouched.
    expect(FUTURE.columns[0]?.cards.map((c) => c.id)).toEqual([PIECE.ready]);
    // A pending id the week does not hold, or a day it does not have, changes nothing.
    const same = layoutWeek(
      FUTURE,
      TODAY,
      new Map([
        ['nope', { day: '2099-01-08' }],
        [PIECE.blocked, { day: '2099-02-01' }],
      ]),
    );
    expect(same.days.map((d) => d.pieces.length)).toEqual(
      layoutWeek(FUTURE, TODAY).days.map((d) => d.pieces.length),
    );
  });

  it('takes a piece out of the tray when its move is pending, and drops an emptied tray', () => {
    const layout = layoutWeek(FUTURE, TODAY, new Map([[PIECE.unscheduled, { day: '2099-01-06' }]]));
    expect(layout.tray).toBeNull();
    expect(layout.days[1]?.pieces.some((p) => p.card.id === PIECE.unscheduled)).toBe(true);
  });

  it('draws the proposed placements of a planned week on their days, from an instant or a day', () => {
    const layout = layoutWeek(FUTURE, TODAY, new Map(), [
      { day: '2099-01-06', at: '2099-01-06T15:00:00.000Z', summary: 'instagram · reel · Idea uno' },
      { day: '2099-01-06', summary: 'instagram · post · Idea dos' },
      { day: '2099-01-09', summary: 'tiktok · video · Idea tres' },
    ]);
    expect(layout.days[1]?.proposals.length).toBe(2);
    expect(layout.days[4]?.proposals.length).toBe(1);
    expect(layout.days[0]?.proposals).toEqual([]);
  });
});

describe('refusalOfDrop', () => {
  const layout = layoutWeek(FUTURE, '2099-01-06');
  it('is null only for a movable draft dropped on another day that has not passed', () => {
    expect(refusalOfDrop(layout, PIECE.ready, '2099-01-08')).toBeNull();
    expect(refusalOfDrop(layout, PIECE.unscheduled, '2099-01-08')).toBeNull();
    expect(refusalOfDrop(layout, PIECE.ready, '2099-01-05')).toBe('same_day');
    expect(refusalOfDrop(layout, PIECE.scheduled, '2099-01-05')).toBe('day_passed');
    expect(refusalOfDrop(layout, PIECE.failed, '2099-01-08')).toBe('not_a_draft');
    expect(refusalOfDrop(layout, 'post-synthetic-1', '2099-01-08')).toBe('not_a_draft');
    expect(refusalOfDrop(layout, PIECE.ready, 'unscheduled')).toBe('not_a_day');
    expect(refusalOfDrop(layout, 'nope', '2099-01-08')).toBe('unknown_piece');
  });
});

describe('localToday', () => {
  it('is the date on the reader clock', () => {
    expect(localToday(new Date(2026, 11, 3, 23, 30))).toBe('2026-12-03');
    expect(localToday(new Date(2026, 0, 9))).toBe('2026-01-09');
  });
});
