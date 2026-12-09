import { describe, expect, test } from 'bun:test';
import { InvariantError, invariant } from './invariant';

describe('invariant', () => {
  test('passes a truthy condition through and narrows it', () => {
    const value: string | null = 'held';
    invariant(value, 'value is set');
    expect(value.length).toBe(4);
  });

  test('throws an InvariantError carrying the message and context', () => {
    const thrown = (() => {
      try {
        invariant(0, 'balance went negative', { brandId: 'b1', balance: -5 });
      } catch (error) {
        return error;
      }
    })();
    expect(thrown).toBeInstanceOf(InvariantError);
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).toMatchObject({
      name: 'InvariantError',
      message: 'balance went negative',
      context: { brandId: 'b1', balance: -5 },
    });
  });

  test('every falsy value fails, and context defaults to empty', () => {
    for (const falsy of [false, 0, '', null, undefined, Number.NaN]) {
      expect(() => invariant(falsy, 'no')).toThrow(InvariantError);
    }
    expect(() => invariant(false, 'no')).toThrow(expect.objectContaining({ context: {} }));
  });
});
