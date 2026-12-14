import { expect, test } from 'bun:test';
import { hyperframesOrderViewSchema } from './hyperframes-native-views';

const brand = '11111111-1111-4111-8111-111111111111';

test('source order metadata is separately versioned, bounded, and excludes duplicate memberships or private fields', () => {
  const order = {
    schema: 'hyperframes.order-view/1',
    brandId: brand,
    assetId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    sceneSha256: 'c'.repeat(64),
    sourceVersionId: crypto.randomUUID(),
    sourceSceneSha256: 'c'.repeat(64),
    sourceSha256: 'a'.repeat(64),
    groups: [
      {
        parentId: 'root',
        parentTag: 'div',
        children: [
          { nodeId: 'a', tag: 'div' },
          { nodeId: 'b', tag: 'span' },
        ],
      },
    ],
  };
  expect(hyperframesOrderViewSchema.parse(order)).toEqual(order);
  for (const groups of [
    [...order.groups, ...order.groups],
    [
      {
        ...order.groups[0]!,
        children: [
          { nodeId: 'a', tag: 'div' },
          { nodeId: 'a', tag: 'div' },
        ],
      },
    ],
    [
      {
        ...order.groups[0]!,
        children: [
          { nodeId: 'root', tag: 'div' },
          { nodeId: 'a', tag: 'div' },
        ],
      },
    ],
    [{ ...order.groups[0]!, children: [{ nodeId: 'a', tag: 'div' }] }],
    [
      {
        ...order.groups[0]!,
        children: Array.from({ length: 20_001 }, (_, i) => ({ nodeId: String(i), tag: 'div' })),
      },
    ],
  ])
    expect(hyperframesOrderViewSchema.safeParse({ ...order, groups }).success).toBe(false);
  expect(
    hyperframesOrderViewSchema.safeParse({ ...order, storagePath: 'private/source.html' }).success,
  ).toBe(false);
});
