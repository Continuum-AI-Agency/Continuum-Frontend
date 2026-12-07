// The Backend's layout cases (Continuum-Backend/App/live/layout.test.ts, `solveLayout`), as data,
// so the Frontend solver is held to the same zones. Every expectation is what the Backend stores:
// `state/zone`, the headline being `active/focus` there, and `removed` for a removed module.
// The last two cases are the rail overflow the Frontend once sent straight to the shelf.

import type { LiveSize } from '@continuum/contracts';

export type ParityModule = {
  id: string;
  size: LiveSize;
  turn: number;
  pinned?: boolean;
  locked?: boolean;
  removed?: boolean;
};

export type ParityOutcome =
  | 'active/focus'
  | 'aging/focus'
  | 'active/rail'
  | 'aging/rail'
  | 'shelved/shelf'
  | 'removed';

export type ParityCase = {
  name: string;
  order: string[];
  canvasTurn: number;
  modules: ParityModule[];
  expected: Record<string, ParityOutcome>;
};

const sized = (size: LiveSize, turn: number, ids: string[], extra: Partial<ParityModule> = {}) =>
  ids.map((id): ParityModule => ({ id, size, turn, ...extra }));

export const BACKEND_LAYOUT_CASES: ParityCase[] = [
  {
    name: 'keeps the headline in focus and caps the rail at two',
    order: ['a', 'b', 'c', 'd'],
    canvasTurn: 0,
    modules: sized('M', 0, ['a', 'b', 'c', 'd']),
    expected: { a: 'active/focus', b: 'active/rail', c: 'active/rail', d: 'active/focus' },
  },
  {
    name: 'shelves aged modules and drops removed ones',
    order: ['a', 'b', 'c'],
    canvasTurn: 7,
    modules: [...sized('M', 0, ['a', 'b']), { id: 'c', size: 'M', turn: 0, removed: true }],
    expected: { a: 'active/focus', b: 'shelved/shelf', c: 'removed' },
  },
  {
    name: 'puts L and XL modules in focus',
    order: ['a', 'b'],
    canvasTurn: 0,
    modules: [{ id: 'a', size: 'M', turn: 0 }, { id: 'b', size: 'L', turn: 0 }],
    expected: { a: 'active/focus', b: 'active/focus' },
  },
  {
    name: 'keeps at most LIVE_FOCUS_MAX focus modules besides the headline, shelving the least recently touched',
    order: ['h', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 's1', 's2', 's3'],
    canvasTurn: 9,
    modules: [
      { id: 'h', size: 'L', turn: 0 },
      ...sized('L', 9, ['f1', 'f2', 'f3']),
      { id: 'f4', size: 'L', turn: 8 },
      { id: 'f5', size: 'L', turn: 9 },
      { id: 'f6', size: 'L', turn: 8, pinned: true },
      { id: 'f7', size: 'L', turn: 9 },
      ...sized('S', 9, ['s1', 's2', 's3']),
    ],
    expected: {
      h: 'active/focus',
      f1: 'active/focus',
      f2: 'active/focus',
      f3: 'active/focus',
      f4: 'shelved/shelf',
      f5: 'shelved/shelf',
      f6: 'active/focus',
      f7: 'shelved/shelf',
      s1: 'active/rail',
      s2: 'active/rail',
      s3: 'shelved/shelf',
    },
  },
  {
    name: 'never shelves a pinned or locked module to make room, even past the cap',
    order: ['h', 'p1', 'p2', 'p3', 'p4', 'l1'],
    canvasTurn: 0,
    modules: [
      { id: 'h', size: 'L', turn: 0 },
      ...sized('L', 0, ['p1', 'p2', 'p3', 'p4'], { pinned: true }),
      { id: 'l1', size: 'L', turn: 0, locked: true },
    ],
    expected: {
      h: 'active/focus',
      p1: 'active/focus',
      p2: 'active/focus',
      p3: 'active/focus',
      p4: 'active/focus',
      l1: 'active/focus',
    },
  },
  {
    name: 'the rail overflow joins the focus while the focus has room',
    order: ['h', 's1', 's2', 's3', 'f1'],
    canvasTurn: 0,
    modules: [{ id: 'h', size: 'XL', turn: 0 }, ...sized('S', 0, ['s1', 's2', 's3']), { id: 'f1', size: 'L', turn: 0 }],
    expected: {
      h: 'active/focus',
      s1: 'active/rail',
      s2: 'active/rail',
      s3: 'active/focus',
      f1: 'active/focus',
    },
  },
  {
    name: 'a fresh rail overflow outlives an older focus module under the cap',
    order: ['h', 's1', 's2', 's3', 'f1', 'f2', 'f3', 'f4'],
    canvasTurn: 9,
    modules: [
      { id: 'h', size: 'XL', turn: 0 },
      ...sized('M', 9, ['s1', 's2', 's3']),
      ...sized('L', 8, ['f1', 'f2', 'f3', 'f4']),
    ],
    expected: {
      h: 'active/focus',
      s1: 'active/rail',
      s2: 'active/rail',
      s3: 'active/focus',
      f1: 'aging/focus',
      f2: 'aging/focus',
      f3: 'aging/focus',
      f4: 'shelved/shelf',
    },
  },
];
