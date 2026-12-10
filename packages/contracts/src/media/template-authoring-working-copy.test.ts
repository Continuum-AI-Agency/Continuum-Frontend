import { describe, expect, test } from 'bun:test';
import { forgeAgentRequestSchema } from '../streaming/forge-agent';
import { hyperframesAepAuthoringRequestSchema } from '../hyperframes-aep/authoring';
import {
  templateAuthoringArtifactCommitSchema,
  templateAuthoringArtifactReviewSchema,
  templateAuthoringCompileRequestSchema,
  templateAuthoringDraftPutSchema,
  templateAuthoringScopeSchema,
} from './template-authoring';
import { templateAuthoringNativeRenderRequestSchema } from './template-authoring-native-render';
import { templateAuthoringPreparationRequestSchema } from './template-authoring-preparation';
import {
  templateAuthoringScopeQuerySchema,
  templateAuthoringWorkingCopyListSchema,
  templateAuthoringWorkingCopyOpenRequestSchema,
  templateAuthoringWorkingCopySchema,
} from './template-authoring-working-copy';
import { templateLayerPreviewRequestSchema, templateLayerViewQuerySchema } from './template-layer-edits';

const id = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const source = '33333333-3333-4333-8333-333333333333';
const version = '44444444-4444-4444-8444-444444444444';
const hash = 'a'.repeat(64);
const legacyScope = { brandId: id, assetId: source, baseVersionId: version };
const pins = { expectedDraftRevision: 1, sourceChecksum: hash, commandDigest: hash, packageChecksum: hash };

describe('shared authoring context contracts', () => {
  test('omitted scope stays legacy while branch scope preserves real source identities', () => {
    expect(templateAuthoringScopeSchema.parse(legacyScope)).toEqual(legacyScope);
    expect(templateAuthoringScopeSchema.parse({ ...legacyScope, workingCopyId: second })).toEqual({
      ...legacyScope, workingCopyId: second,
    });
    expect(templateAuthoringScopeSchema.safeParse({ ...legacyScope, workingCopyId: 'asset:alias' }).success).toBe(false);
  });

  test('all stateful authoring operations carry the same context without replacing source pins', () => {
    const scoped = { workingCopyId: second };
    const draft = templateAuthoringDraftPutSchema.parse({ ...scoped, brandId: id, baseVersionId: version,
      expectedRevision: 0, commands: [] });
    const compile = templateAuthoringCompileRequestSchema.parse({ ...scoped, brandId: id,
      baseVersionId: version, expectedRevision: 1 });
    const review = templateAuthoringArtifactReviewSchema.parse({ ...scoped, artifactId: id, ...pins });
    const commit = templateAuthoringArtifactCommitSchema.parse({ ...review, saveTo: 'this_variant',
      parentRevisionId: id, expectedHeadRevisionId: id, variantId: second });
    const preparation = templateAuthoringPreparationRequestSchema.parse({ ...scoped, artifactId: id, ...pins });
    const native = templateAuthoringNativeRenderRequestSchema.parse({ ...scoped, ...pins,
      frames: [{ compId: 1, frameIndices: [0], formatId: 'master' }] });
    const agent = forgeAgentRequestSchema.parse({ ...scoped, brandId: id, baseVersionId: version,
      prompt: 'Edit this branch', baseDraftRevision: 1 });
    const seed = hyperframesAepAuthoringRequestSchema.parse({ ...legacyScope, ...scoped, expectedDraftRevision: 1 });
    for (const request of [draft, compile, review, commit, preparation, native, seed, agent])
      expect(request.workingCopyId).toBe(second);
    expect(seed.assetId).toBe(source);
    expect(compile.baseVersionId).toBe(version);
  });

  test('inventory and preview retain explicit working-copy routing when source bytes are shared', () => {
    const query = templateAuthoringScopeQuerySchema.parse({ brandId: id, baseVersionId: version, workingCopyId: second });
    const view = templateLayerViewQuerySchema.parse({ brandId: id, versionId: version, workingCopyId: second });
    const preview = templateLayerPreviewRequestSchema.parse({ brandId: id, expectedVersionId: version,
      workingCopyId: second, edits: [] });
    expect(query.workingCopyId).toBe(second);
    expect(view.workingCopyId).toBe(second);
    expect(preview.workingCopyId).toBe(second);
    expect(preview.expectedVersionId).toBe(version);
  });

  test('working-copy records keep branch/base/source and authenticated principal separate', () => {
    const first = { id, brandId: id, principalId: id, templateId: id, variantId: id,
      baseRevisionId: id, sourceAssetId: source, sourceVersionId: version, sourceChecksum: hash,
      createdAt: '2026-10-31T00:00:00+00:00', landedRevisionId: null, closedAt: null };
    const other = { ...first, id: second, variantId: second, baseRevisionId: second };
    const copies = templateAuthoringWorkingCopyListSchema.parse({ items: [first, other] }).items;
    expect(copies[0].sourceAssetId).toBe(copies[1].sourceAssetId);
    expect(copies[0].id).not.toBe(copies[1].id);
    expect(copies[0].variantId).not.toBe(copies[1].variantId);
    expect(templateAuthoringWorkingCopySchema.safeParse({ ...first, sourceAssetId: 'branch:fake' }).success).toBe(false);
    expect(templateAuthoringWorkingCopySchema.safeParse({ ...first, readOnly: false }).success).toBe(false);
    expect(templateAuthoringWorkingCopyOpenRequestSchema.safeParse({ brandId: id, variantId: id,
      baseRevisionId: id, principalId: second }).success).toBe(false);
    expect(templateAuthoringWorkingCopyOpenRequestSchema.parse({ brandId: id, variantId: id,
      baseRevisionId: id, workingCopyId: second }).workingCopyId).toBe(second);
  });
});
