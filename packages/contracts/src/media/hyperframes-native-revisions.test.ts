import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  hyperframesRevisionSchema,
  saveHyperframesRevisionRequestSchema,
} from './hyperframes-native-revisions';
const base = {
  family: 'hyperframes' as const,
  brandId: randomUUID(),
  parentRevisionId: randomUUID(),
  expectedParentSceneSha256: 'a'.repeat(64),
  expectedSourceSceneSha256: 'b'.repeat(64),
  expectedHeadRevisionId: null,
  name: 'Native variant',
  idempotencyKey: randomUUID(),
  edits: { schema: 'hyperframes.edits/1' as const, sourceSha256: 'c'.repeat(64), operations: [] },
};
test('native branches require a name; updates require their exact parent head', () => {
  expect(saveHyperframesRevisionRequestSchema.parse(base)).toEqual(base);
  expect(saveHyperframesRevisionRequestSchema.safeParse({ ...base, name: undefined }).success).toBe(
    false,
  );
  expect(
    saveHyperframesRevisionRequestSchema.safeParse({ ...base, variantId: randomUUID() }).success,
  ).toBe(false);
  expect(
    saveHyperframesRevisionRequestSchema.safeParse({
      ...base,
      variantId: randomUUID(),
      expectedHeadRevisionId: base.parentRevisionId,
    }).success,
  ).toBe(true);
  expect(
    saveHyperframesRevisionRequestSchema.safeParse({
      ...base,
      expectedHeadRevisionId: base.parentRevisionId,
    }).success,
  ).toBe(false);
});
test('public native revision identity binds edits to the HTML entry and excludes private paths', () => {
  const revision = {
    family: 'hyperframes',
    schemaVersion: 'hyperframes.revision/1',
    sceneSha256: 'a'.repeat(64),
    entrySha256: base.edits.sourceSha256,
    compiler: 'fixture/1',
    editsSha256: 'd'.repeat(64),
    edits: base.edits,
  };
  expect(hyperframesRevisionSchema.parse(revision)).toEqual(revision);
  expect(
    hyperframesRevisionSchema.safeParse({ ...revision, entrySha256: 'e'.repeat(64) }).success,
  ).toBe(false);
  expect(
    hyperframesRevisionSchema.safeParse({ ...revision, storagePath: 'private/source' }).success,
  ).toBe(false);
});
