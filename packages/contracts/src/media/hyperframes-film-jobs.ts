import { z } from 'zod';

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const uuid = z.string().uuid();
const nodeId = z.string().min(1).max(200);
const objectPath = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (value) =>
      !/[\\\x00-\x1f\x7f?#]/.test(value) &&
      !value.startsWith('/') &&
      value.split('/').every((part) => part && part !== '.' && part !== '..'),
    'Expected a storage object path, never a URL',
  );

export const hyperframesFilmSourcePinSchema = z
  .object({
    family: z.literal('hyperframes'),
    assetId: uuid,
    versionId: uuid,
    uploadSha256: sha256,
    entrySha256: sha256,
    entrypoint: objectPath,
  })
  .strict();

export const hyperframesFilmTargetSchema = z
  .object({
    nodeId,
    width: z.number().int().min(64).max(3840).multipleOf(2),
    height: z.number().int().min(64).max(3840).multipleOf(2),
    fps: z.union([z.literal(30), z.literal(60)]),
    durationSeconds: z.number().positive().max(180),
    frameCount: z.number().int().min(1).max(10800),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.width * value.height > 8_388_608 ||
      value.frameCount !== Math.round(value.durationSeconds * value.fps)
    )
      ctx.addIssue({ code: 'custom', message: 'Invalid composition geometry or source clock' });
  });

export const hyperframesFilmJobRequestSchema = z
  .object({
    submissionId: uuid,
    source: hyperframesFilmSourcePinSchema,
    edits: z.array(z.object({ fieldId: nodeId, value: z.string().max(10000) }).strict()).max(200),
    targets: z.array(hyperframesFilmTargetSchema).min(1).max(24),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      new Set(value.targets.map((target) => target.nodeId)).size !== value.targets.length ||
      new Set(value.edits.map((edit) => edit.fieldId)).size !== value.edits.length
    )
      ctx.addIssue({ code: 'custom', message: 'Duplicate composition or text field' });
    // Bound the entire batch, not each composition independently.
    if (value.targets.reduce((sum, target) => sum + target.frameCount, 0) > 10800)
      ctx.addIssue({ code: 'custom', message: 'Requested output batch exceeds the render budget' });
  });
export type HyperframesFilmJobRequest = z.infer<typeof hyperframesFilmJobRequestSchema>;

export const hyperframesFilmSnapshotLocationSchema = z
  .object({
    bucket: z.string().regex(/^gs:\/\/[a-z0-9][a-z0-9.-]{1,220}$/),
    path: objectPath,
  })
  .strict();
export const hyperframesFilmSealedSnapshotSchema = hyperframesFilmSnapshotLocationSchema
  .extend({
    sha256,
    generation: z.string().regex(/^[1-9][0-9]{0,24}$/),
  })
  .strict();

export const hyperframesFilmExecutionSpecSchema = z
  .object({
    schemaVersion: z.literal('hyperframes_template.chrome/1'),
    brandId: uuid,
    actorId: uuid,
    request: hyperframesFilmJobRequestSchema,
    // Top-level family activates the existing immutable execution-spec DB guard.
    source: hyperframesFilmSourcePinSchema,
    editsSha256: sha256,
    independentRootIds: z.array(nodeId).min(1).max(256),
    sourceSnapshot: hyperframesFilmSealedSnapshotSchema,
    dependencySnapshot: hyperframesFilmSnapshotLocationSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      JSON.stringify(value.source) !== JSON.stringify(value.request.source) ||
      new Set(value.independentRootIds).size !== value.independentRootIds.length ||
      value.request.targets.some((target) => !value.independentRootIds.includes(target.nodeId))
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Source pins or independent root inventory do not match',
      });
  });
export type HyperframesFilmExecutionSpec = z.infer<typeof hyperframesFilmExecutionSpecSchema>;

/** Private verified metadata accepted by the service-only publication RPC. No caller payload. */
export const hyperframesFilmCompletionSchema = z
  .object({
    schemaVersion: z.literal('hyperframes_template.chrome-result/1'),
    source: hyperframesFilmSourcePinSchema,
    editsSha256: sha256,
    dependencySnapshot: hyperframesFilmSealedSnapshotSchema,
    outputs: z
      .array(
        z
          .object({
            target: hyperframesFilmTargetSchema,
            sha256,
            sizeBytes: z
              .number()
              .int()
              .positive()
              .max(512 * 1024 * 1024),
            generation: z.string().regex(/^[1-9][0-9]{0,24}$/),
          })
          .strict(),
      )
      .min(1)
      .max(24),
  })
  .strict();
export type HyperframesFilmCompletion = z.infer<typeof hyperframesFilmCompletionSchema>;

export const hyperframesFilmOutputSchema = z
  .object({
    nodeId,
    assetId: uuid,
    versionId: uuid,
    // Minted by an authorized status/retrieval request. Never persisted in the execution spec.
    url: z.string().url().optional(),
  })
  .strict();
export const hyperframesFilmJobSchema = z
  .object({
    jobId: uuid,
    submissionId: uuid,
    source: hyperframesFilmSourcePinSchema,
    targets: z.array(hyperframesFilmTargetSchema).min(1).max(24),
    wholeProject: z.boolean(),
    state: z.enum(['ready', 'claimed', 'rendering', 'saving', 'completed', 'failed', 'cancelled']),
    createdAt: z.string(),
    error: z.object({ code: z.string(), message: z.string() }).strict().nullable(),
    outputs: z.array(hyperframesFilmOutputSchema).max(24),
  })
  .strict();
export const hyperframesFilmJobSubmissionSchema = z
  .object({ job: hyperframesFilmJobSchema })
  .strict();
export const hyperframesFilmJobHistorySchema = z
  .object({ jobs: z.array(hyperframesFilmJobSchema).max(50) })
  .strict();
export const hyperframesFilmJobCancelSchema = z.object({ job: hyperframesFilmJobSchema }).strict();
export const hyperframesFilmCapabilitiesSchema = z
  .object({
    source: hyperframesFilmSourcePinSchema,
    targets: z.array(hyperframesFilmTargetSchema).max(24),
    textFields: z.array(z.object({ fieldId: nodeId, value: z.string() }).strict()).max(200),
    refusals: z.array(z.object({ nodeId, code: z.string(), message: z.string() }).strict()),
  })
  .strict();
export type HyperframesFilmJob = z.infer<typeof hyperframesFilmJobSchema>;

// Transient Backend-to-Render capabilities. Never persisted in a job or returned to a browser.
export const hyperframesAttemptControlSchema = z
  .object({
    attemptId: uuid,
    claimPut: z.string().url(),
    claimGet: z.string().url(),
    cancelGet: z.string().url(),
    stoppedPut: z.string().url(),
    stoppedGet: z.string().url(),
    expiresAt: z.number().int().positive(),
  })
  .strict();
export const hyperframesAttemptClaimSchema = z.discriminatedUnion('state', [
  z.object({ attemptId: uuid, state: z.literal('started'), ownerId: uuid }).strict(),
  z.object({ attemptId: uuid, state: z.literal('cancelled') }).strict(),
]);
export const hyperframesAttemptStoppedSchema = z
  .object({ attemptId: uuid, ownerId: uuid, state: z.literal('stopped') })
  .strict();
export type HyperframesAttemptControl = z.infer<typeof hyperframesAttemptControlSchema>;
