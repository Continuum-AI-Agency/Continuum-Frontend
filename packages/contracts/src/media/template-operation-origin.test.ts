import { expect, test } from 'bun:test';
import { scenePreviewRequestSchema, sceneRenderRequestSchema } from './blend-scene';
import { hyperframesSceneRenderRequestSchema } from './hyperframes-native-jobs';
import { saveHyperframesRevisionRequestSchema } from './hyperframes-native-revisions';
import { templateAuthoringDraftPutSchema } from './template-authoring';
import { templateOperationOriginSchema } from './template-operation-events';
import { saveTemplateRevisionRequestSchema } from './template-revisions';
import {
  templateReleaseRequestSchema, templateReleaseRollbackRequestSchema,
  templateVersionBranchRequestSchema, templateVersionMergeCommitRequestSchema, templateVersionRevertRequestSchema,
} from './template-versioning';

const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const origin = { control: 'Position X', gesture: 'canvas drag', tool: 'client-reported-tool' };

test('known controls and gestures remain optional client claims, never authenticated identity', () => {
  expect(templateOperationOriginSchema.parse(origin)).toEqual(origin);
  expect(templateOperationOriginSchema.parse({ button: 'Save', shortcut: 'Meta+S' })).toEqual({ button: 'Save', shortcut: 'Meta+S' });
  for (const changed of [{ principalId: id }, { userId: id }, { control: '' }, { gesture: '' }, { control: 'x'.repeat(201) }, { gesture: 'x'.repeat(201) }])
    expect(templateOperationOriginSchema.safeParse({ ...origin, ...changed }).success).toBe(false);
});

test('existing lifecycle and native render mutation DTOs carry the same optional origin', () => {
  const release = { brandId: id, bindingId: other, templateKey: 'card', expectedReleaseId: null, idempotencyKey: 'intent' };
  const scene = { brandId: id, versionId: id, outputId: 'Main/Camera', values: {} };
  const requests = [
    [templateVersionBranchRequestSchema, { brandId: id, parentRevisionId: id, name: 'Branch', idempotencyKey: 'intent' }],
    [templateVersionMergeCommitRequestSchema, { brandId: id, variantId: id, sourceVariantId: other, expectedHeadRevisionId: id, expectedSourceHeadRevisionId: other, previewToken: 'a'.repeat(64), idempotencyKey: 'intent', resolutions: [] }],
    [templateVersionRevertRequestSchema, { brandId: id, variantId: id, restoreRevisionId: other, expectedHeadRevisionId: id, idempotencyKey: 'intent' }],
    [templateReleaseRequestSchema, { ...release, revisionId: id }],
    [templateReleaseRollbackRequestSchema, { ...release, releaseId: id }],
    [saveTemplateRevisionRequestSchema, { brandId: id, parentRevisionId: id, expectedHeadRevisionId: id, variantId: other, idempotencyKey: id, edits: {} }],
    [saveHyperframesRevisionRequestSchema, { family: 'hyperframes', brandId: id, parentRevisionId: id, expectedHeadRevisionId: id, variantId: other, expectedParentSceneSha256: 'a'.repeat(64), expectedSourceSceneSha256: 'b'.repeat(64), idempotencyKey: id, edits: { schema: 'hyperframes.edits/1', sourceSha256: 'c'.repeat(64), operations: [] } }],
    [sceneRenderRequestSchema, scene], [scenePreviewRequestSchema, scene],
    [hyperframesSceneRenderRequestSchema, { family: 'hyperframes', brandId: id, revisionId: id, sceneSha256: 'a'.repeat(64), submissionId: id, engine: { implementation: 'fixture/1', sha256: 'b'.repeat(64) }, tools: { encoderSha256: 'c'.repeat(64), probeSha256: 'd'.repeat(64) }, outputs: [{ file: 'png', frame: 0 }] }],
    [templateAuthoringDraftPutSchema, { brandId: id, baseVersionId: other, expectedRevision: 0, commands: [] }],
  ] as const;
  for (const [schema, body] of requests) {
    expect(schema.safeParse(body).success).toBe(true);
    expect(schema.parse({ ...body, origin }).origin).toEqual(origin);
    expect(schema.safeParse({ ...body, origin: { ...origin, principalId: id } }).success).toBe(false);
  }
});
