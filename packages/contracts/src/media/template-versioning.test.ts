import { describe, expect, test } from 'bun:test';
import { templateVersionDiffResponseSchema, templateVersionCommitsResponseSchema } from './template-versioning';
import { scenePreviewRequestSchema } from './blend-scene';

test('version review retains service from/to values and both-parent commit metadata', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const diff = { fromRevisionId: id, toRevisionId: id, sourceChanged: false,
    changes: [{ path: '/layers/1:2/opacity', from: 50, to: 75 }] };
  expect(templateVersionDiffResponseSchema.parse(diff)).toEqual(diff);
  expect(templateVersionCommitsResponseSchema.parse({ items: [{ revisionId: id, kind: 'merge', message: 'Combine', mergeParentRevisionId: id }] }).items[0]?.mergeParentRevisionId).toBe(id);
  expect(templateVersionCommitsResponseSchema.safeParse({ items: [{ revisionId: id, kind: 'rewrite', message: 'Invalid', mergeParentRevisionId: null }] }).success).toBe(false);
});
test('Blender proof preview carries an exact revision identity across the shared boundary', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  expect(scenePreviewRequestSchema.parse({ brandId: id, versionId: id, revisionId: id, outputId: 'Camera', values: {} }).revisionId).toBe(id);
});
import { templateAuthoringDraftAttemptSchema, templateAuthoringDraftPutSchema } from './template-authoring';
import { sceneRenderRequestSchema, sceneRenderValueSchema } from './blend-scene';
import { saveHyperframesRevisionRequestSchema } from './hyperframes-native-revisions';
import { templateLayerViewQuerySchema } from './template-layer-edits';
import { templateRevisionPinSchema } from './template-revision-pin';
import { diffTemplateRevisionEdits, saveTemplateRevisionRequestSchema, templateRevisionEditsSchema } from './template-revisions';
import {
  templateBlenderDependencySchema,
  templateOperationInputSchema,
  templateOperationSchema,
  templateReleaseRequestSchema,
  templateVersionHistoryAppendRequestSchema,
  templateVersionHistoryAppendResponseSchema,
  templateVersionHistoryQuerySchema,
  templateVersionHistoryResponseSchema,
  templateVersionMergeCommitRequestSchema,
  templateVersioningAcceptedSchema,
  templateVersioningCandidateSchema,
} from './template-versioning';

const uuid = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const operation = {
  id: uuid, workingCopyId: other, sequence: 1, command: 'edit_set',
  baseRevisionId: null, channel: 'ui', outcome: 'succeeded',
  changes: { text: 'New headline' }, origin: { button: 'inspector.text' },
};

describe('permanent procedural evidence', () => {
  test('keeps command origin and defaults causal/evidence fields', () => {
    const parsed = templateOperationInputSchema.parse(operation);
    expect(parsed.origin?.button).toBe('inspector.text');
    expect(parsed.evidence).toBe('recorded');
    expect(parsed.causedBy).toEqual([]);
  });
  test('refuses client-supplied authenticated principal', () => {
    expect(templateOperationInputSchema.safeParse({ ...operation, principalId: uuid }).success).toBe(false);
  });
  test('rejects duplicate ids and reused stream sequence in one upload', () => {
    expect(templateVersionHistoryAppendRequestSchema.safeParse({ brandId: uuid, operations: [operation, operation] }).success).toBe(false);
    expect(templateVersionHistoryAppendRequestSchema.safeParse({ brandId: uuid, operations: [operation, { ...operation, id: other }] }).success).toBe(false);
  });
  test('does not use sequence cursors across unrelated streams', () => {
    expect(templateVersionHistoryQuerySchema.safeParse({ brandId: uuid, afterSequence: 12 }).success).toBe(false);
    expect(templateVersionHistoryQuerySchema.parse({ brandId: uuid, workingCopyId: other, afterSequence: '12' }).afterSequence).toBe(12);
  });
  test('accepts opaque continuation separately from compatible legacy stream cursors', () => {
    expect(
      templateVersionHistoryQuerySchema.parse({
        brandId: uuid,
        cursor: 'opaque_ABC-123',
        limit: '25',
      }),
    ).toEqual({ brandId: uuid, cursor: 'opaque_ABC-123', limit: 25 });
    for (const query of [
      { cursor: 'opaque', workingCopyId: other },
      { cursor: 'opaque', workingCopyId: other, afterSequence: 12 },
      { cursor: '' },
      { cursor: '=' },
      { cursor: 'x'.repeat(2049) },
      { cursor: 'opaque', limit: 501 },
    ])
      expect(templateVersionHistoryQuerySchema.safeParse({ brandId: uuid, ...query }).success).toBe(
        false,
      );
    expect(templateVersionHistoryResponseSchema.parse({ items: [] }).nextCursor).toBeUndefined();
    expect(
      templateVersionHistoryResponseSchema.parse({ items: [], nextCursor: null }).nextCursor,
    ).toBeNull();
    expect(
      templateVersionHistoryResponseSchema.parse({ items: [], nextCursor: 'opaque_ABC-123' })
        .nextCursor,
    ).toBe('opaque_ABC-123');
  });
  test('accepts explicit inferred imports without claiming recorded action', () => {
    expect(templateOperationInputSchema.parse({ ...operation, channel: 'import', evidence: 'inferred', rawRecord: { tool: 'legacy' } }).evidence).toBe('inferred');
  });
});

describe('versioning trust boundaries', () => {
  test('copied projection preserves the original candidate ref and requires a numbered destination in the same family', () => {
    const candidateRef = `library/${uuid}/${other}/variants/${uuid}`;
    const ref = `library/${uuid}/${other}/variants/${other}`;
    const receipt = { intentId: 'copy-1', revisionId: uuid, revisionNumber: 8, ref, candidateRef,
      derivationCommitSha: 'a'.repeat(64), artifactSha256: 'b'.repeat(64), expectedRef: null };
    expect(templateVersioningAcceptedSchema.parse(receipt)).toEqual(receipt);
    for (const changes of [
      { revisionNumber: undefined },
      { ref: `library/${other}/${other}/variants/${uuid}` },
      { ref: `library/${uuid}/${uuid}/variants/${other}` },
      { candidateRef: `${candidateRef}/extra` },
      { ref: 'unscoped' },
      { candidateRef: `library/${'z'.repeat(36)}/${other}/variants/${uuid}` },
    ]) expect(templateVersioningAcceptedSchema.safeParse({ ...receipt, ...changes }).success).toBe(false);
  });
  test('acceptance preserves unnumbered receipts and the existing identities when a branch revision number is supplied', () => {
    const legacy = { intentId: 'save-1', revisionId: uuid,
      ref: `library/${uuid}/${other}/variants/${uuid}`, derivationCommitSha: 'a'.repeat(64),
      artifactSha256: 'b'.repeat(64), expectedRef: null };
    expect(templateVersioningAcceptedSchema.parse(legacy)).toEqual(legacy);
    expect(templateVersioningAcceptedSchema.parse(legacy)).not.toHaveProperty('revisionNumber');
    for (const revisionNumber of [1, 27, Number.MAX_SAFE_INTEGER])
      expect(templateVersioningAcceptedSchema.parse({ ...legacy, revisionNumber })).toEqual({ ...legacy, revisionNumber });
    for (const revisionNumber of [0, -1, 1.5, '2', null, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])
      expect(templateVersioningAcceptedSchema.safeParse({ ...legacy, revisionNumber }).success).toBe(false);
  });
  test('release requires explicit expected pointer and accepts no supplied manifest', () => {
    const request = { brandId: uuid, revisionId: uuid, bindingId: uuid, templateKey: 'card', expectedReleaseId: null, idempotencyKey: uuid };
    expect(templateReleaseRequestSchema.parse(request).expectedReleaseId).toBeNull();
    expect(templateReleaseRequestSchema.safeParse({ ...request, manifest: { materialization: 'claimed' } }).success).toBe(false);
    const { expectedReleaseId: _, ...missingPointer } = request;
    expect(templateReleaseRequestSchema.safeParse(missingPointer).success).toBe(false);
  });
  test('merge allows choices only and refuses duplicate resolutions', () => {
    const request = { brandId: uuid, variantId: uuid, sourceVariantId: other, expectedHeadRevisionId: uuid, expectedSourceHeadRevisionId: other, previewToken: 'a'.repeat(64), idempotencyKey: uuid, resolutions: [{ path: 'layers/1/text', choice: 'ours' }] };
    expect(templateVersionMergeCommitRequestSchema.safeParse(request).success).toBe(true);
    expect(templateVersionMergeCommitRequestSchema.safeParse({ ...request, edits: {} }).success).toBe(false);
    expect(templateVersionMergeCommitRequestSchema.safeParse({ ...request, resolutions: [...request.resolutions, ...request.resolutions] }).success).toBe(false);
  });
  test('derivation, source, artifact and checkout identities remain separate', () => {
    const source = { sha256: 'a'.repeat(64), size: 23 };
    const artifact = { sha256: 'b'.repeat(64), size: 29, mediaType: 'application/zip' };
    const candidate = templateVersioningCandidateSchema.parse({ schemaVersion: 1, intentId: uuid, ref: 'library/brand/template/variants/branch', expectedRef: null, parentCommitSha: 'c'.repeat(64), derivationCommitSha: 'd'.repeat(64), operationSha256: 'e'.repeat(64), source, artifact, checkout: { source, artifact: { sha256: 'f'.repeat(64), size: 17 } }, format: 'after-effects', qualification: 'verified-bytes' });
    expect(candidate.operationSha256).not.toBe(candidate.artifact.sha256);
    expect(candidate.artifact.sha256).not.toBe(candidate.checkout.artifact.sha256);
    expect(candidate.source.sha256).not.toBe(candidate.artifact.sha256);
  });
});


describe('cross-format immutable editing contracts', () => {
  test('AE and native saves retain exact pre-coalescing evidence and a longer uploaded stream boundary', () => {
    const coverage = { workingCopyId: other, throughSequence: 1400 };
    const common = { brandId: uuid, parentRevisionId: uuid, expectedHeadRevisionId: uuid, variantId: other, idempotencyKey: uuid, operations: [operation], operationCoverage: coverage };
    expect(saveTemplateRevisionRequestSchema.parse({ ...common, edits: {} }).operationCoverage).toEqual(coverage);
    expect(saveHyperframesRevisionRequestSchema.parse({ ...common, family: 'hyperframes', expectedParentSceneSha256: 'a'.repeat(64), expectedSourceSceneSha256: 'b'.repeat(64), edits: { schema: 'hyperframes.edits/1', sourceSha256: 'c'.repeat(64), operations: [] } }).operations?.[0]?.origin?.button).toBe('inspector.text');
    expect(saveTemplateRevisionRequestSchema.safeParse({ ...common, edits: {}, operationCoverage: { ...coverage, throughSequence: 0 } }).success).toBe(false);
  });
  test('Blender snapshot is reviewable without inventing an AE layer identity', () => {
    const before = templateRevisionEditsSchema.parse({ blender: { outputId: 'Scene/Camera', values: { headline: 'Before' } } });
    const after = templateRevisionEditsSchema.parse({ blender: { outputId: 'Scene/Camera', values: { headline: 'After', position: [1, 2, 3] } } });
    expect(diffTemplateRevisionEdits(before, after).blender).toEqual({ from: before.blender, to: after.blender });
    expect(templateRevisionEditsSchema.safeParse({ blender: { outputId: 'Scene/Camera', values: { image: { assetId: uuid } } } }).success).toBe(false);
  });
  test('Blender requests and production pins preserve revision and release selection', () => {
    const request = sceneRenderRequestSchema.parse({ brandId: uuid, versionId: uuid, revisionId: other, releaseId: other, bindingId: uuid, templateKey: 'blend:fixture', outputId: 'Scene/Camera' });
    expect(request.releaseId).toBe(other);
    expect(templateRevisionPinSchema.parse({ templateId: uuid, variantId: uuid, revisionId: other, sourceAssetId: uuid, sourceVersionId: uuid, checksum: 'a'.repeat(64), templateKey: 'card', bindingId: uuid, contractHash: 'fixture', releaseId: other }).releaseId).toBe(other);
  });
});


describe('materialized inputs retain separate original and image custody', () => {
  test('a generated design input can retain the verified uploaded source identity separately', () => {
    const source = { sha256: 'a'.repeat(64), size: 23 };
    const parsed = templateVersioningCandidateSchema.parse({ schemaVersion: 1, intentId: uuid, ref: 'library/fixture', expectedRef: null, parentCommitSha: 'b'.repeat(64), derivationCommitSha: 'c'.repeat(64), operationSha256: 'd'.repeat(64), source, uploadedSource: { assetId: uuid, versionId: other, sha256: 'e'.repeat(64) }, artifact: { sha256: 'f'.repeat(64), size: 29, mediaType: 'application/zip' }, checkout: { source, artifact: source }, format: 'photoshop', qualification: 'verified-bytes' });
    expect(parsed.uploadedSource?.sha256).not.toBe(parsed.source.sha256);
  });
  test('frozen Blender image defaults require exact source version and generation-qualified bytes', () => {
    const receipt = { key: 'packshot', assetId: uuid, versionId: other, bucket: 'gs://approved-fixture', path: `${uuid}/template-versioning/image`, generation: '12345', sha256: 'a'.repeat(64), sizeBytes: 321, application: 'frozen-render-default' };
    expect(templateBlenderDependencySchema.parse(receipt).generation).toBe('12345');
    expect(templateBlenderDependencySchema.safeParse({ ...receipt, generation: 'latest' }).success).toBe(false);
    expect(templateBlenderDependencySchema.safeParse({ ...receipt, sizeBytes: (50 << 20) + 1 }).success).toBe(false);
    expect(saveTemplateRevisionRequestSchema.safeParse({ brandId: uuid, variantId: other, parentRevisionId: uuid, expectedHeadRevisionId: uuid, idempotencyKey: other, edits: {}, blenderImageDefaults: [receipt] }).success).toBe(false);
  });
  test('worker image values preserve checksum, length and generation while historical views select a revision', () => {
    const value = sceneRenderValueSchema.parse({ kind: 'image', target: { idCode: 'IM', idName: 'Packshot', path: 'image.file' }, assetUrl: 'https://example.test/image.png', fileName: 'image.png', sha256: 'a'.repeat(64), byteLength: 321, generation: '12345' });
    expect(value.kind === 'image' && value.byteLength).toBe(321);
    expect(templateLayerViewQuerySchema.parse({ brandId: uuid, versionId: uuid, revisionId: other }).revisionId).toBe(other);
  });
});


describe('history retains revision associations and actual writer evidence', () => {
  test('history supports multiple revision associations and full commit causal references', () => {
    const row = { ...operation, principalId: uuid, revisionId: null, receivedAt: '2026-10-31T00:00:00Z' };
    expect(templateOperationSchema.parse(row).revisionIds).toEqual([]);
    const parsed = templateOperationSchema.parse({ ...row, revisionIds: [uuid, other], causedBy: Array.from({ length: 501 }, () => other) });
    expect(parsed.revisionIds).toEqual([uuid, other]);
    expect(parsed.causedBy).toHaveLength(501);
    expect(templateOperationInputSchema.safeParse({ ...operation, causedBy: parsed.causedBy }).success).toBe(false);
  });
  test('candidate keeps the real ordered writer records rather than a synthesized summary', () => {
    const source = { sha256: 'a'.repeat(64), size: 23 };
    const recordedOperations = [{ op: 'text', layer: 17, value: 'Before' }, { op: 'text', layer: 17, value: 'After' }];
    const parsed = templateVersioningCandidateSchema.parse({ schemaVersion: 1, intentId: uuid, ref: 'library/fixture', expectedRef: null, parentCommitSha: 'b'.repeat(64), derivationCommitSha: 'c'.repeat(64), operationSha256: 'd'.repeat(64), recordedOperations, requestEvents: [{ id: 'forge-request-1', sequence: 1, command: 'edit.checkpoint', outcome: 'requested', authenticatedPrincipal: { kind: 'service', authentication: 'forge-service-bearer', subject: null }, clientReportedActor: 'cli' }], source, artifact: { sha256: 'f'.repeat(64), size: 29, mediaType: 'application/zip' }, checkout: { source, artifact: source }, format: 'after-effects', qualification: 'verified-bytes' });
    expect(parsed.recordedOperations).toEqual(recordedOperations);
    expect(parsed.recordedOperations?.[0]).not.toEqual(parsed.recordedOperations?.[1]);
    expect(parsed.requestEvents?.[0]?.clientReportedActor).toBe('cli');
  });
});


describe('authoring attempt identities', () => {
  test('accepts exact-replay identity and client-reported origin while keeping principal private', () => {
    const request = { brandId: uuid, baseVersionId: other, expectedRevision: 0, commands: [],
      requestId: uuid, origin: { button: 'forge.save', shortcut: 'Meta+S', tool: 'reported-tool' } };
    expect(templateAuthoringDraftPutSchema.parse(request).requestId).toBe(uuid);
    expect(templateAuthoringDraftPutSchema.safeParse({ ...request, principalId: uuid }).success).toBe(false);
    expect(templateAuthoringDraftPutSchema.safeParse({ ...request, origin: { userId: uuid } }).success).toBe(false);
    expect(templateAuthoringDraftPutSchema.safeParse({ ...request, requestId: 'not-a-uuid' }).success).toBe(false);
    expect(templateAuthoringDraftPutSchema.safeParse({ brandId: uuid, baseVersionId: other,
      expectedRevision: 0, commands: [] }).success).toBe(true);
  });
  test('history append responses require authenticated principal and retain causal terminal fields', () => {
    const recorded = { ...templateOperationInputSchema.parse({ ...operation, outcome: 'failed',
      causedBy: [other], changes: { requestId: uuid, representation: 'submitted_command_snapshot',
        upstreamOperationOrder: 'unknown' } }), principalId: uuid, revisionId: null,
      receivedAt: '2026-10-31T00:00:00.000Z' };
    expect(templateVersionHistoryAppendResponseSchema.parse({ items: [recorded] }).items[0].causedBy).toEqual([other]);
    expect(templateVersionHistoryAppendResponseSchema.safeParse({ items: [operation] }).success).toBe(false);
    expect(templateVersionHistoryAppendResponseSchema.safeParse({ items: [], principalId: uuid }).success).toBe(false);
  });
});


test('raw draft evidence identifies hash encoding and never asserts upstream action order', () => {
  const attempt = { requestId: uuid, scope: { brandId: uuid, assetId: uuid, baseVersionId: other },
    principalId: uuid, expectedRevision: 0, commands: [], clientReportedOrigin: { tool: 'reported' },
    snapshotSha256: 'a'.repeat(64), snapshotHashEncoding: 'postgres-jsonb-text-utf8',
    representation: 'submitted_command_snapshot', upstreamOperationOrder: 'unknown',
    requestedEventId: uuid, terminalEventId: other, receivedAt: '2026-10-31T00:00:00Z', result: null };
  expect(templateAuthoringDraftAttemptSchema.parse(attempt).result).toBeNull();
  expect(templateAuthoringDraftAttemptSchema.safeParse({ ...attempt, upstreamOperationOrder: 'recorded' }).success).toBe(false);
  expect(templateAuthoringDraftAttemptSchema.safeParse({ ...attempt, snapshotHashEncoding: 'http-body-bytes' }).success).toBe(false);
  expect(templateAuthoringDraftAttemptSchema.safeParse({ ...attempt, result: { status: 'failed',
    failure: { status: 422, code: 'authoring_target_missing', details: {} } } }).success).toBe(true);
  expect(templateAuthoringDraftAttemptSchema.safeParse({ ...attempt, result: { status: 'failed',
    failure: { status: 200, code: 'accepted', details: {} } } }).success).toBe(false);
});
