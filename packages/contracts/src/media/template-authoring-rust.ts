import { z } from 'zod';

/**
 * The Rust template authoring engine, as the Backend admits and records it. The server selects
 * the compiler (never the request); this first slice admits only static transforms of existing
 * native layers in a raw `.aep`. Three revisions stay distinct and must never be conflated:
 *   - the Backend draft revision and its flat command digest (`commandDigest` on artifacts);
 *   - the canonical Rust batch digest (`forge_rust_authoring_batches/v1`);
 *   - the Rust history revision, which counts admitted batches.
 */
export const TEMPLATE_AUTHORING_COMPILERS = ['forge_writer', 'rust_transforms'] as const;
export const templateAuthoringCompilerSchema = z.enum(TEMPLATE_AUTHORING_COMPILERS);
export type TemplateAuthoringCompiler = z.infer<typeof templateAuthoringCompilerSchema>;

/** The native layer.edit fields the Rust transform compiler writes. */
export const TEMPLATE_AUTHORING_RUST_TRANSFORM_FIELDS = [
  'x',
  'y',
  'scale',
  'rotation',
  'opacity',
] as const;
export const TEMPLATE_AUTHORING_RUST_BATCH_DIGEST_SCHEMA = 'forge_rust_authoring_batches/v1';
export const TEMPLATE_AUTHORING_RUST_MAX_BATCH_COMMANDS = 64;

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const uuid = z.string().uuid();
const u32 = z.number().int().positive().max(0xffffffff);
const coordinate = z.number().finite().min(-100_000).max(100_000);

/** One admitted Rust command: exactly the shape Forge's adapter validates. */
export const templateAuthoringRustTransformCommandSchema = z
  .object({
    type: z.literal('layer.edit'),
    nodeId: z.string().regex(/^aep:[1-9]\d*:[1-9]\d*$/),
    edit: z
      .object({
        compId: u32,
        layerId: u32,
        x: coordinate.optional(),
        y: coordinate.optional(),
        scale: z
          .tuple([
            z.number().finite().min(-10_000).max(10_000),
            z.number().finite().min(-10_000).max(10_000),
          ])
          .optional(),
        rotation: z.number().finite().min(-36_000).max(36_000).optional(),
        opacity: z.number().finite().min(0).max(100).optional(),
      })
      .strict()
      .refine(
        (edit) => TEMPLATE_AUTHORING_RUST_TRANSFORM_FIELDS.some((key) => edit[key] !== undefined),
        'Choose a transform',
      ),
  })
  .strict()
  .refine(
    (command) => command.nodeId === `aep:${command.edit.compId}:${command.edit.layerId}`,
    'The command must pin its matching native node identity',
  );
export type TemplateAuthoringRustTransformCommand = z.infer<
  typeof templateAuthoringRustTransformCommandSchema
>;

/** One atomic Rust history batch over the exact source bytes. */
export const templateAuthoringRustBatchSchema = z
  .object({
    request_id: z.string().min(1).max(128),
    base_sha256: sha256,
    expected_revision: z.number().int().nonnegative(),
    commands: z
      .array(templateAuthoringRustTransformCommandSchema)
      .min(1)
      .max(TEMPLATE_AUTHORING_RUST_MAX_BATCH_COMMANDS),
  })
  .strict();
export type TemplateAuthoringRustBatch = z.infer<typeof templateAuthoringRustBatchSchema>;

/** Where a compile ran: the selected compiler, or why the Rust compiler refused the draft. */
export const templateAuthoringCompilePlanSchema = z.discriminatedUnion('engine', [
  z.object({ engine: z.literal('forge_writer') }).strict(),
  z
    .object({
      engine: z.literal('rust_transforms'),
      commands: z.array(templateAuthoringRustTransformCommandSchema).min(1),
    })
    .strict(),
  z
    .object({
      engine: z.literal('refused'),
      compiler: z.literal('rust_transforms'),
      code: z.string().min(1),
      nodeId: z.string().optional(),
      detail: z.string().optional(),
    })
    .strict(),
]);
export type TemplateAuthoringCompilePlan = z.infer<typeof templateAuthoringCompilePlanSchema>;

/** Recorded on the derivative compiled_output artifact a Rust compile stages. */
export const templateAuthoringRustCompileProvenanceSchema = z
  .object({
    compiler: z.literal('rust_transforms'),
    /** The Rust CLI's own compiler identity from its receipt. */
    engineVersion: z.string().min(1).max(200),
    /** The private `source_intake` artifact holding the exact original bytes. */
    sourceArtifact: z
      .object({
        artifactId: uuid,
        packageChecksum: sha256,
        filename: z.string().min(1).max(255),
        sizeBytes: z.number().int().positive(),
      })
      .strict(),
    draftRevision: z.number().int().positive(),
    /** The flat Backend digest of the captured draft (the artifacts' `commandDigest`). */
    backendCommandDigest: sha256,
    /** The canonical digest of the admitted Rust batches. */
    rustBatchDigest: sha256,
    /** Rust history revision: the number of admitted batches. */
    rustRevision: z.number().int().nonnegative(),
    outputSha256: sha256,
    changes: z
      .array(
        z
          .object({
            nodeId: z.string().regex(/^aep:[1-9]\d*:[1-9]\d*$/),
            property: z.enum(['ADBE Position', 'ADBE Scale', 'ADBE Rotate Z', 'ADBE Opacity']),
            offset: z.number().int().nonnegative(),
            length: z.number().int().positive(),
          })
          .strict(),
      )
      .min(1)
      .max(4 * 64 * 64),
    /** Bytes outside every declared change range are identical to the source. */
    undeclaredBytes: z.literal('preserved'),
    /**
     * Forge's native inspector re-read source and output: every change is its own node's
     * property, and every other inspected transform in the touched compositions is unchanged.
     */
    propertyReadback: z.literal('native_inspect'),
    readback: z.literal('published_file_descriptor'),
    /** Forge-local staging names retained for custody; never host paths. */
    forgeStaging: z
      .object({
        requestDirectory: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/),
        retainedDirectory: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/),
      })
      .strict(),
    /** What this compile does NOT prove. Native review still decides the artifact. */
    qualification: z.record(z.string().regex(/^[A-Za-z]{1,40}$/), z.string().min(1).max(40)),
  })
  .strict();
export type TemplateAuthoringRustCompileProvenance = z.infer<
  typeof templateAuthoringRustCompileProvenanceSchema
>;
