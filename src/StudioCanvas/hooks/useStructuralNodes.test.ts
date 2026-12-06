import { describe, expect, it } from 'bun:test';

import type { StudioNode } from '../types';
import { sameNodeStructure } from './useStructuralNodes';

const node = (id: string, data: Record<string, unknown> = {}): StudioNode =>
  ({ id, type: 'nanoGen', position: { x: 0, y: 0 }, data }) as unknown as StudioNode;

describe('sameNodeStructure', () => {
  it('ignores a move, a selection and a measurement', () => {
    const data = { positivePrompt: 'a cat' };
    const before = [node('a', data)];
    const after = [
      {
        ...before[0],
        position: { x: 40, y: 9 },
        selected: true,
        measured: { width: 1, height: 2 },
      },
    ];
    expect(sameNodeStructure(before, after as StudioNode[])).toBe(true);
  });

  it('notices new data, a new type, an added node and a reorder', () => {
    const a = node('a');
    const b = node('b');
    expect(sameNodeStructure([a], [{ ...a, data: { positivePrompt: 'x' } } as StudioNode])).toBe(
      false,
    );
    expect(sameNodeStructure([a], [{ ...a, type: 'videoGen' } as StudioNode])).toBe(false);
    expect(sameNodeStructure([a], [a, b])).toBe(false);
    expect(sameNodeStructure([a, b], [b, a])).toBe(false);
  });
});
