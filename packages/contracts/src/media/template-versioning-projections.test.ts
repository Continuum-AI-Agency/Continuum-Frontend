import { expect, test } from 'bun:test';
import { templateAuthoringArtifactCommitSchema } from './template-authoring';
import {
  templateReleaseListQuerySchema,
  templateReleaseListResponseSchema,
} from './template-versioning';

const id = '11111111-1111-4111-8111-111111111111';

test('native release targets are optional and preserve existing release-list readers', () => {
  const legacy = { items: [], heads: [] };
  expect(templateReleaseListResponseSchema.parse(legacy)).toEqual(legacy);
  expect(templateReleaseListResponseSchema.parse({ ...legacy, targets: [] }).targets).toEqual([]);
  for (const family of ['blender', 'hyperframes'] as const) {
    const target = { family, bindingId: id, templateKey: `${family}:${id}`, workspace: 'Studio' };
    expect(templateReleaseListResponseSchema.parse({ ...legacy, targets: [target] }).targets).toEqual([target]);
    for (const invalid of [{ ...target, family: 'aep' }, { ...target, bindingId: 'not-a-uuid' }, { ...target, workspace: '' }])
      expect(templateReleaseListResponseSchema.safeParse({ ...legacy, targets: [invalid] }).success).toBe(false);
  }
});

test('native release target projection requires an explicit boolean opt-in', () => {
  expect(templateReleaseListQuerySchema.parse({ brandId: id })).not.toHaveProperty('includeTargets');
  for (const value of [false, 'false'])
    expect(templateReleaseListQuerySchema.parse({ brandId: id, includeTargets: value }).includeTargets).toBe(false);
  for (const value of [true, 'true'])
    expect(templateReleaseListQuerySchema.parse({ brandId: id, includeTargets: value }).includeTargets).toBe(true);
  for (const value of ['', 'yes', '1', 1, null])
    expect(templateReleaseListQuerySchema.safeParse({ brandId: id, includeTargets: value }).success).toBe(false);
});

const commit = {
  artifactId: id, expectedDraftRevision: 1, sourceChecksum: 'a'.repeat(64),
  commandDigest: 'b'.repeat(64), packageChecksum: 'c'.repeat(64),
  saveTo: 'new_variant', parentRevisionId: id, expectedHeadRevisionId: id, name: 'Reviewed branch',
};

test('reviewed artifact commits carry rich client origin without weakening review or ancestry pins', () => {
  expect(templateAuthoringArtifactCommitSchema.parse(commit)).toEqual(commit);
  const origin = { button: 'Commit reviewed artifact', shortcut: 'Enter', control: 'Confirm', gesture: 'click', tool: 'client tool', model: 'client model' };
  expect(templateAuthoringArtifactCommitSchema.parse({ ...commit, origin })).toEqual({ ...commit, origin });
  for (const invalid of [
    { ...commit, origin: { ...origin, principalId: id } },
    { ...commit, origin: { control: '' } },
    { ...commit, sourceChecksum: 'unverified', origin },
    { ...commit, expectedHeadRevisionId: '22222222-2222-4222-8222-222222222222', origin },
    { ...commit, variantId: id, origin },
    { ...commit, saveTo: 'this_variant', origin },
  ]) expect(templateAuthoringArtifactCommitSchema.safeParse(invalid).success).toBe(false);
});
