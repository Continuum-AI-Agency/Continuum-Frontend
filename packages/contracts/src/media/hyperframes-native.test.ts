import { expect, test } from 'bun:test';
import { hyperframesCanonicalJson, hyperframesCapabilitySchema } from './hyperframes-native';

test('native canonical identities preserve array order and sort keys by Unicode scalar value', () => {
  expect(hyperframesCanonicalJson({ '\u{10000}': 2, '\ue000': 1 })).toBe(
    '{"\ue000":1,"\u{10000}":2}',
  );
  expect(hyperframesCanonicalJson({ b: 2, a: [1, 2] })).toBe(
    hyperframesCanonicalJson({ a: [1, 2], b: 2 }),
  );
  expect(hyperframesCanonicalJson([1, 2])).not.toBe(hyperframesCanonicalJson([2, 1]));
  const repeated = { a: 1 };
  expect(hyperframesCanonicalJson([repeated, repeated])).toBe('[{"a":1},{"a":1}]');
});

test('native identities reject values that cannot survive finite JSON storage', () => {
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  for (const value of [
    undefined,
    NaN,
    Infinity,
    new Date(),
    new Map(),
    Array(1),
    cycle,
    { x: undefined },
  ])
    expect(() => hyperframesCanonicalJson(value)).toThrow();
});

test('qualified prefix metadata exposes complete editable copy with an ordered rational clock', () => {
  const capability = {
    nodeId: 'copy',
    fieldId: 'copy:text',
    operation: 'text',
    state: 'editable',
    text: {
      value: 'A A A',
      reveal: {
        adapter: 'gsap-prefix/1',
        ticksPerSecond: 10_000_000,
        checkpoints: [
          { tick: 0, graphemes: 1 },
          { tick: 700_000, graphemes: 3 },
          { tick: 1_300_000, graphemes: 3 },
          { tick: 2_000_000, graphemes: 5 },
        ],
      },
    },
  };
  expect(hyperframesCapabilitySchema.parse(capability)).toEqual(capability);
  for (const change of [
    { state: 'runtime-controlled' },
    { operation: 'media' },
    { fieldId: undefined },
  ])
    expect(hyperframesCapabilitySchema.safeParse({ ...capability, ...change }).success).toBe(false);
  for (const checkpoints of [
    [
      { tick: 1, graphemes: 1 },
      { tick: 2, graphemes: 2 },
    ],
    [
      { tick: 0, graphemes: 1 },
      { tick: 0, graphemes: 2 },
    ],
    [
      { tick: 0, graphemes: 2 },
      { tick: 1, graphemes: 1 },
    ],
  ])
    expect(
      hyperframesCapabilitySchema.safeParse({
        ...capability,
        text: { ...capability.text, reveal: { ...capability.text.reveal, checkpoints } },
      }).success,
    ).toBe(false);
});
