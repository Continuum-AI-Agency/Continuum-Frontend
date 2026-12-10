import { z } from 'zod';
import { sceneRenderResultSchema } from './media/blend-scene';

export const cadShaSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const cadUnitsSchema = z.enum(['unknown', 'mm', 'cm', 'm', 'inch', 'foot']);
const point = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const row = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
]);
const partName = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/);
const partLength = z.number().finite().min(1e-6).max(1e6);
const partCoordinate = z.tuple([
  z.number().finite().min(-1e6).max(1e6),
  z.number().finite().min(-1e6).max(1e6),
  z.number().finite().min(-1e6).max(1e6),
]);
const partDimension = z.union([partLength, z.object({ parameter: partName }).strict()]);
export const cadPartRecipeSchema = z
  .object({
    kind: z.literal('continuum-cad-part'),
    schemaVersion: z.literal(1),
    units: cadUnitsSchema.exclude(['unknown']),
    parameters: z
      .array(
        z
          .object({ name: partName, value: partLength, min: partLength, max: partLength })
          .strict()
          .refine(
            (p) => p.min <= p.value && p.value <= p.max,
            'Parameter value must stay within declared bounds',
          ),
      )
      .max(128)
      .default([]),
    features: z
      .array(
        z.discriminatedUnion('kind', [
          z
            .object({
              kind: z.literal('box'),
              id: partName,
              width: partDimension,
              depth: partDimension,
              height: partDimension,
              origin: partCoordinate.default([0, 0, 0]),
            })
            .strict(),
          z
            .object({
              kind: z.literal('cylinder'),
              id: partName,
              radius: partDimension,
              height: partDimension,
              segments: z.number().int().min(8).max(4096).multipleOf(4).default(64),
              origin: partCoordinate.default([0, 0, 0]),
              axis: partCoordinate
                .refine((p) => p.some((v) => v !== 0), 'Axis must have nonzero length')
                .default([0, 0, 1]),
            })
            .strict(),
          z
            .object({
              kind: z.literal('polygon_extrude'),
              id: partName,
              profile: z
                .array(
                  z.tuple([
                    z.number().finite().min(-1e6).max(1e6),
                    z.number().finite().min(-1e6).max(1e6),
                  ]),
                )
                .min(3)
                .max(256),
              height: partDimension,
              origin: partCoordinate.default([0, 0, 0]),
            })
            .strict(),
        ]),
      )
      .min(1)
      .max(256),
  })
  .strict()
  .superRefine((recipe, ctx) => {
    const parameters = new Set(recipe.parameters.map((p) => p.name));
    if (
      parameters.size !== recipe.parameters.length ||
      new Set(recipe.features.map((f) => f.id)).size !== recipe.features.length
    )
      ctx.addIssue({ code: 'custom', message: 'Parameter names and feature IDs must be unique' });
    for (const feature of recipe.features) {
      const dimensions =
        feature.kind === 'box'
          ? [feature.width, feature.depth, feature.height]
          : feature.kind === 'cylinder'
            ? [feature.radius, feature.height]
            : [feature.height];
      if (dimensions.some((d) => typeof d !== 'number' && !parameters.has(d.parameter)))
        ctx.addIssue({
          code: 'custom',
          message: 'Feature dimension references an absent parameter',
        });
    }
  });
export const cadOperationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('set_parameter'), name: partName, value: partLength }).strict(),
  z
    .object({
      kind: z.literal('set_units'),
      units: cadUnitsSchema.exclude(['unknown']),
      provenance: z.string().min(1).max(1024),
    })
    .strict(),
  z
    .object({
      kind: z.literal('transform'),
      meshes: z.array(z.string().min(1).max(256)).min(1).max(10000),
      matrix: z.tuple([row, row, row, row]).refine((m) => {
        const [a, b, c, d] = m;
        const det =
          a[0] * (b[1] * c[2] - b[2] * c[1]) -
          a[1] * (b[0] * c[2] - b[2] * c[0]) +
          a[2] * (b[0] * c[1] - b[1] * c[0]);
        return (
          d[0] === 0 && d[1] === 0 && d[2] === 0 && d[3] === 1 && Number.isFinite(det) && det !== 0
        );
      }, 'Expected an invertible affine transform'),
    })
    .strict(),
]);
export const cadEntitySchema = z
  .object({
    id: z.string(),
    kind: z.string(),
    offset: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
    handle: z.string().nullable(),
    layer: z.string().nullable(),
    parent: z.string().nullable(),
    capability: z.string(),
    sourcePart: z.string().optional(),
  })
  .strict();
export const cadDocumentSchema = z
  .object({
    schemaVersion: z.literal(1),
    parser: z.string(),
    source: z
      .object({ sha256: cadShaSchema, format: z.string(), version: z.string().nullable() })
      .strict(),
    units: cadUnitsSchema,
    unitsProvenance: z.string(),
    ownedPart: cadPartRecipeSchema.optional(),
    entities: z.array(cadEntitySchema).max(500000),
    meshes: z.array(
      z
        .object({
          id: z.string(),
          name: z.string(),
          triangles: z.array(z.tuple([point, point, point])).max(500000),
          triangleSources: z.array(z.string()).max(500000),
        })
        .strict(),
    ),
    diagnostics: z.array(
      z.object({ code: z.string(), entity: z.string().nullable(), message: z.string() }).strict(),
    ),
    operations: z.array(cadOperationSchema),
    revision: z.object({ id: cadShaSchema, parent: cadShaSchema.nullable() }).strict(),
  })
  .strict();
export const cadObjectRefSchema = z
  .object({
    bucket: z.string().min(1),
    object: z.string().min(1),
    generation: z.string().regex(/^[0-9]+$/),
    sha256: cadShaSchema,
    sizeBytes: z.number().int().nonnegative(),
    crc32c: z.string(),
  })
  .strict();
const relativePath = z
  .string()
  .min(1)
  .max(512)
  .refine(
    (s) =>
      !s.startsWith('/') &&
      !/^[a-zA-Z]:/.test(s) &&
      !s.includes(':') &&
      !s.includes('\\') &&
      !s.split('/').some((p) => !p || p === '.' || p === '..') &&
      !/[\x00-\x1f]/.test(s),
    'Expected a safe relative package path',
  );
export const cadPackageFileSchema = z
  .object({
    path: relativePath,
    sha256: cadShaSchema,
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(64 * 1024 * 1024),
    dependencies: z.array(relativePath).max(256).default([]),
  })
  .strict();
export const cadUploadBeginSchema = z
  .object({
    brandId: z.string().uuid(),
    root: relativePath,
    files: z.array(cadPackageFileSchema).min(1).max(256),
    requestId: z.string().uuid(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const paths = new Set(value.files.map((f) => f.path));
    if (paths.size !== value.files.length || !paths.has(value.root))
      ctx.addIssue({ code: 'custom', message: 'Package needs unique paths and one declared root' });
    const graph = new Map(value.files.map((f) => [f.path, f.dependencies]));
    const active = new Set<string>(),
      done = new Set<string>();
    function visit(path: string): boolean {
      if (active.has(path)) return false;
      if (done.has(path)) return true;
      active.add(path);
      for (const dependency of graph.get(path) ?? []) {
        if (!graph.has(dependency) || !visit(dependency)) return false;
      }
      active.delete(path);
      done.add(path);
      return true;
    }
    if (
      value.files.some(
        (f) => new Set(f.dependencies).size !== f.dependencies.length || !visit(f.path),
      )
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Dependencies must be unique, declared and acyclic',
      });
    if (value.files.reduce((n, f) => n + f.sizeBytes, 0) > 256 * 1024 * 1024)
      ctx.addIssue({ code: 'custom', message: 'Package exceeds 256 MiB' });
  });
export const cadUploadTicketSchema = z
  .object({
    assetId: z.string().uuid(),
    files: z.array(
      z
        .object({
          path: relativePath,
          putUrl: z.string().url(),
          headers: z.record(z.string(), z.string()),
        })
        .strict(),
    ),
    expiresAt: z.string(),
  })
  .strict();
export const cadUploadFinalizeSchema = z
  .object({ brandId: z.string().uuid(), assetId: z.string().uuid() })
  .strict();
export const cadApplySchema = z
  .object({
    brandId: z.string().uuid(),
    assetId: z.string().uuid(),
    baseRevision: cadShaSchema,
    requestId: z.string().uuid(),
    operations: z.array(cadOperationSchema).min(1).max(100),
  })
  .strict();
export const cadRecipeSchema = z
  .object({
    camera: z.enum(['still', 'orbit']),
    color: point.refine((p) => p.every((v) => v >= 0 && v <= 1)),
    samples: z.number().int().min(1).max(128),
    seed: z.number().int().min(0).max(2147483647),
  })
  .strict();
export const cadRenderSchema = z
  .object({
    brandId: z.string().uuid(),
    assetId: z.string().uuid(),
    revisionId: cadShaSchema,
    requestId: z.string().uuid(),
    recipe: cadRecipeSchema,
    width: z.number().int().min(16).max(4096),
    height: z.number().int().min(16).max(4096),
    frames: z.number().int().min(1).max(600),
    fps: z.number().finite().positive().max(120),
  })
  .strict();
export const cadExportSchema = z
  .object({
    brandId: z.string().uuid(),
    assetId: z.string().uuid(),
    revisionId: cadShaSchema,
    requestId: z.string().uuid(),
    format: z.enum(['stl', 'dxf', '3mf']),
  })
  .strict();
export const cadManufacturingProfileSchema = z
  .object({
    maxCoordinateErrorMm: z.number().finite().positive().max(0.1).default(0.001),
    maxDimensionErrorMm: z.number().finite().positive().max(0.1).default(0.001),
    minTriangleAltitudeMm: z.number().finite().positive().max(10).default(0.000001),
    maxDimensionMm: z.number().finite().positive().max(1000000).default(1000000),
  })
  .strict();
export const cadManufacturingSchema = cadExportSchema
  .extend({
    shellPolicy: z.enum(['separate_bodies', 'oriented_cavities']).default('separate_bodies'),
    profile: cadManufacturingProfileSchema.default({
      maxCoordinateErrorMm: 0.001,
      maxDimensionErrorMm: 0.001,
      minTriangleAltitudeMm: 0.000001,
      maxDimensionMm: 1000000,
    }),
  })
  .strict();
export const cadBenchmarkSchema = cadManufacturingSchema
  .omit({ format: true })
  .extend({
    profileId: z.literal('offline-fff-pla-0.4-v1'),
  })
  .strict();
export const cadManufacturingReportSchema = z
  .object({
    schemaVersion: z.literal(1),
    sourceRevision: cadShaSchema,
    format: z.enum(['stl', 'dxf', '3mf']),
    units: z.literal('mm'),
    meshExportQualified: z.boolean(),
    processQualified: z.literal(false),
    manufacturedPartQualified: z.literal(false),
    reasons: z.array(z.object({ code: z.string(), message: z.string() }).passthrough()),
  })
  .passthrough();
export const cadManufacturingExportReceiptSchema = cadManufacturingReportSchema.extend({
  meshExportQualified: z.literal(true),
  sha256: cadShaSchema,
  bytes: z
    .number()
    .int()
    .positive()
    .max(256 * 1024 * 1024),
});
export const cadSlicerEstimatesSchema = z
  .object({
    layers: z.number().int().positive(),
    timeSeconds: z.number().finite().positive(),
    filamentLengthMm: z.number().finite().positive(),
    filamentVolumeMm3: z.number().finite().positive(),
    filamentMassG: z.number().finite().positive(),
  })
  .strict();
export const cadSlicerReceiptSchema = z
  .object({
    schemaVersion: z.literal(1),
    sourceRevision: cadShaSchema,
    meshExportQualified: z.literal(true),
    slicerChecked: z.literal(true),
    processQualified: z.literal(false),
    manufacturedPartQualified: z.literal(false),
    profileId: z.literal('offline-fff-pla-0.4-v1'),
    profileSha256: cadShaSchema,
    slicer: z
      .object({ name: z.literal('PrusaSlicer'), version: z.literal('2.7.2'), sha256: cadShaSchema })
      .strict(),
    constraints: z
      .object({
        technology: z.literal('FFF'),
        material: z.literal('PLA'),
        nozzleMm: z.literal(0.4),
        filamentDiameterMm: z.literal(1.75),
        nozzleTemperatureC: z.literal(210),
        bedTemperatureC: z.literal(60),
        bedMm: point,
      })
      .strict(),
    estimates: cadSlicerEstimatesSchema,
    sha256: cadShaSchema,
    bytes: z.number().int().positive(),
    warnings: z.array(z.string()),
  })
  .strict();
export type CadManufacturingRequest = z.infer<typeof cadManufacturingSchema>;
export type CadManufacturingReport = z.infer<typeof cadManufacturingReportSchema>;
export type CadSlicerReceipt = z.infer<typeof cadSlicerReceiptSchema>;
export const cadQuerySchema = z
  .object({
    action: z.enum(['capabilities', 'asset', 'entities', 'revision', 'job', 'artifact']),
    assetId: z.string().uuid().optional(),
    revisionId: cadShaSchema.optional(),
    jobId: z.string().uuid().optional(),
    artifact: cadObjectRefSchema.optional(),
    offset: z.number().int().min(0).max(500000).default(0),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .superRefine((query, ctx) => {
    if (['asset', 'entities', 'revision', 'artifact'].includes(query.action) && !query.assetId)
      ctx.addIssue({ code: 'custom', path: ['assetId'], message: 'This query requires assetId' });
    if (query.action === 'job' && !query.jobId)
      ctx.addIssue({ code: 'custom', path: ['jobId'], message: 'Job query requires jobId' });
    if (query.action === 'artifact' && !query.artifact)
      ctx.addIssue({
        code: 'custom',
        path: ['artifact'],
        message: 'Artifact query requires object reference',
      });
  });
export type CadDocument = z.infer<typeof cadDocumentSchema>;
export type CadPartRecipe = z.infer<typeof cadPartRecipeSchema>;
export type CadObjectRef = z.infer<typeof cadObjectRefSchema>;
export type CadUploadBegin = z.infer<typeof cadUploadBeginSchema>;
export type CadUploadTicket = z.infer<typeof cadUploadTicketSchema>;
export type CadApply = z.infer<typeof cadApplySchema>;
export type CadRender = z.infer<typeof cadRenderSchema>;
export type CadExport = z.infer<typeof cadExportSchema>;
export type CadQuery = z.infer<typeof cadQuerySchema>;

export const cadCancelSchema = z
  .object({ brandId: z.string().uuid(), jobId: z.string().uuid() })
  .strict();
export const cadArtifactTicketSchema = z
  .object({ url: z.string().url(), object: cadObjectRefSchema, expiresAt: z.string() })
  .strict();
export const cadPackageManifestSchema = z
  .object({
    root: relativePath,
    files: z
      .array(
        z
          .object({ path: relativePath, dependencies: z.array(relativePath).max(256).default([]) })
          .strict(),
      )
      .min(1)
      .max(256),
  })
  .strict();
export const cadApiSuccessSchema = z.object({ ok: z.literal(true), result: z.unknown() }).strict();
export const cadJobSchema = z
  .object({
    jobId: z.string().uuid(),
    job_id: z.string().uuid(),
    tool: z.literal('cad_manage'),
    status: z.enum(['pending', 'running', 'completed', 'failed', 'cancelled']),
    phase: z.string(),
    attempt: z.number().int().nonnegative(),
    result: z.unknown().nullable(),
    error: z.unknown().nullable(),
  })
  .strict();

export const cadSceneExecutionSchema = z
  .object({
    workerRevision: z.string().nullable(),
    workerBinarySha256: cadShaSchema,
    builderSha256: cadShaSchema,
    renderOrigin: point,
    renderScale: z.number().finite().positive(),
  })
  .strict();
export const cadSceneRenderResultSchema = sceneRenderResultSchema
  .extend({ cadExecution: cadSceneExecutionSchema })
  .strict();
export type CadSceneExecution = z.infer<typeof cadSceneExecutionSchema>;
export type CadSceneRenderResult = z.infer<typeof cadSceneRenderResultSchema>;
