import {
  applyEditorCommandBatch,
  createEditorProjectV2,
  editorCommandBatchSchema,
  videoEditorReviewSchema,
} from '@continuum/contracts';
export function reviewFixture() {
  const project = createEditorProjectV2({
    projectId: crypto.randomUUID(),
    title: 'Test',
    width: 1080,
    height: 1920,
  });
  const meta = {
    actor: { actorId: 'organic', actorType: 'agent' },
    issuedAt: '2026-09-29T00:00:00.000Z',
    expectedRevision: project.revision,
    idempotencyKey: 'test-marker',
  };
  const batch = editorCommandBatchSchema.parse({
    ...meta,
    batchId: 'markers',
    projectId: project.projectId,
    sequenceId: project.sequenceId,
    expectedFingerprint: project.fingerprint,
    commands: [
      {
        ...meta,
        commandId: 'marker',
        commandType: 'upsert_marker',
        marker: { id: 'intro', timeSec: 0, label: 'Intro' },
      },
    ],
  });
  const result = applyEditorCommandBatch(project, batch);
  const review = videoEditorReviewSchema.parse({
    version: 1,
    reviewId: crypto.randomUUID(),
    brandId: crypto.randomUUID(),
    userId: 'person',
    projectId: project.projectId,
    baseRevision: project.revision,
    baseFingerprint: project.fingerprint,
    resultFingerprint: result.fingerprint,
    batch,
    preview: {
      durationBeforeSec: 0,
      durationAfterSec: 0,
      steps: [{ op: 'apply_commands', summary: 'Add marker' }],
      clips: [],
      changedFields: ['markers'],
      blockers: [],
    },
    issuedAt: meta.issuedAt,
    expiresAt: '2099-09-29T00:00:00.000Z',
    signature: 'test',
  });
  return { project, result, review };
}
