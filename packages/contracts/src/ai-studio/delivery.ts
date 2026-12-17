import { z } from 'zod';
import { microMediaToolSchema } from './delivery-timing';
import { frameManifestSchema, microRenderRequestBaseSchema } from './micro-render';

/**
 * Delivery exports: any render output or Library version, in any delivery spec, traceable to the
 * template and render that made it. The wire contract is template-forge
 * `docs/design/delivery-export-contract.md`; the plan is
 * `docs/plans/delivery-formats-and-provenance.md`.
 *
 * Three wires live here:
 * - micro-render's delivery routes (`/v1/forge/delivery`, `/v1/forge/delivery/validate`,
 *   `/v1/forge/export`), which the Backend calls with a Google ID token;
 * - the Backend's export routes, which the web app, Aulë and the Forge admin call;
 * - the provenance sidecar (`continuum.provenance/1`) a user downloads beside a file.
 *
 * A spec is a `delivery-spec/1` document owned by micro-render's `crates/delivery-spec`. Nothing
 * here re-implements its rules: the Backend forwards a spec and micro-render validates it, so the
 * spec is typed here only as far as the Backend reads it (its container).
 */

export const DELIVERY_SPEC_SCHEMA = 'delivery-spec/1' as const;
export const FORGE_EXPORT_SCHEMA = 'micro-render/forge-export/1' as const;
export const PROVENANCE_SCHEMA = 'continuum.provenance/1' as const;
/** micro-render's 409: the re-render's frames are not the ones the job recorded. */
export const EXPORT_DRIFT = 'EXPORT_DRIFT' as const;
/** A processing export older than this is taken to have lost its worker and is re-armed. */
export const EXPORT_STALE_MS = 70 * 60 * 1000;

const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/);
const uuidSchema = z.string().uuid();

/** A preset id as micro-render names it (`prores-422-hq`). */
export const deliveryPresetIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);

/** A `delivery-spec/1` document. micro-render owns its fields and validates it. */
export const deliverySpecSchema = z.object({ container: z.string().min(1) }).passthrough();
export type DeliverySpec = z.infer<typeof deliverySpecSchema>;

// ---------------------------------------------------------------- micro-render §1.1, §1.2

/** One preset, its spec resolved (defaults filled in) and that spec's hash. */
export const deliveryPresetSchema = z
  .object({
    id: deliveryPresetIdSchema,
    label: z.string().min(1),
    /** web | social | broadcast | post | archive | audio | stills: the menu's grouping. */
    group: z.string().min(1),
    spec: deliverySpecSchema,
    hash: sha256HexSchema,
  })
  .passthrough();
export type DeliveryPreset = z.infer<typeof deliveryPresetSchema>;

/**
 * `GET /v1/forge/delivery` (`delivery_spec::capabilities()`), served unchanged by the Backend's
 * capabilities route: what a custom form may offer, and the presets.
 */
export const deliveryCapabilitiesSchema = z
  .object({
    schema: z.literal(DELIVERY_SPEC_SCHEMA),
    containers: z.array(
      z
        .object({
          container: z.string().min(1),
          ext: z.string().min(1),
          mime: z.string().min(1),
          still: z.boolean(),
          video: z.array(z.string()),
          audio: z.array(z.string()),
          max_audio_tracks: z.number().int().nonnegative(),
          timecode: z.boolean(),
        })
        .passthrough(),
    ),
    video: z.array(
      z
        .object({
          codec: z.string().min(1),
          profile: z.string().nullable(),
          chroma: z.array(z.string()),
          bit_depth: z.array(z.number().int()),
          alpha: z.boolean(),
          interlace: z.boolean(),
          crf_max: z.number().int().nullable(),
        })
        .passthrough(),
    ),
    audio: z.array(
      z
        .object({
          codec: z.string().min(1),
          sample_rates: z.array(z.number().int()),
          max_channels: z.number().int(),
          lossy: z.boolean(),
        })
        .passthrough(),
    ),
    layouts: z.array(z.string()),
    presets: z.array(deliveryPresetSchema),
  })
  .passthrough();
export type DeliveryCapabilities = z.infer<typeof deliveryCapabilitiesSchema>;

/** `POST /v1/forge/delivery/validate`. */
export const deliveryValidateRequestSchema = z.object({ spec: deliverySpecSchema }).strict();
/** Its 200: the resolved spec, its hash, and the file it makes. */
export const deliveryValidateResultSchema = z.object({
  spec: deliverySpecSchema,
  hash: sha256HexSchema,
  ext: z.string().min(1),
  mime: z.string().min(1),
});
export type DeliveryValidateResult = z.infer<typeof deliveryValidateResultSchema>;

/** A 422 from validate or export: `spec:<code>` for a spec, a render refusal by name otherwise. */
export const deliveryRefusalSchema = z.object({
  refused: z.string().min(1),
  at: z.string().nullable().default(null),
  detail: z.string().optional(),
});
export type DeliveryRefusal = z.infer<typeof deliveryRefusalSchema>;

// ---------------------------------------------------------------- micro-render §1.3

/** The job's render request as persisted, minus its outputs: the export says where its one file goes. */
export const forgeExportRenderRequestSchema = microRenderRequestBaseSchema
  .omit({ outputs: true })
  .refine(
    (request) =>
      request.bindings.every((binding) => (binding.kind === 'color') === (binding.property !== null)),
    { message: 'property is set exactly on a color binding', path: ['bindings'] },
  );
export type ForgeExportRenderRequest = z.infer<typeof forgeExportRenderRequestSchema>;

export const forgeExportSourceSchema = z.union([
  /** First generation: re-render the job, checked against its frame manifest when it has one. */
  z
    .object({
      render: z
        .object({
          request: forgeExportRenderRequestSchema,
          frames: frameManifestSchema.nullable(),
        })
        .strict(),
    })
    .strict(),
  /** A delivered file (transcode) or a Library original (source). */
  z
    .object({
      file: z
        .object({
          url: z.string().url(),
          sha256: sha256HexSchema.nullable(),
          filename: z.string().min(1),
        })
        .strict(),
    })
    .strict(),
]);
export type ForgeExportSource = z.infer<typeof forgeExportSourceSchema>;

/** `POST /v1/forge/export`: one file, synchronous, like render. */
export const forgeExportRequestSchema = z
  .object({
    schema: z.literal(FORGE_EXPORT_SCHEMA),
    /** The rendition id; embedded in the file as `cntm:file/<file>`. */
    file: uuidSchema,
    spec: deliverySpecSchema,
    source: forgeExportSourceSchema,
    /** A create-only signed PUT. */
    upload: z.object({ url: z.string().url(), contentType: z.string().min(1) }).strict(),
    tags: z.record(z.string().regex(/^[a-z0-9_]{1,64}$/), z.string()).optional(),
  })
  .strict();
export type ForgeExportRequest = z.infer<typeof forgeExportRequestSchema>;

export const forgeExportProbeSchema = z.object({
  container: z.string(),
  durationSeconds: z.string().nullable(),
  video: z
    .object({
      codec: z.string(),
      profile: z.string().nullable(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      pixFmt: z.string().nullable(),
      rate: z.string().nullable(),
      fieldOrder: z.string().nullable(),
    })
    .nullable(),
  audio: z.array(
    z.object({
      codec: z.string(),
      channels: z.number().int().positive(),
      sampleRate: z.number().int().positive(),
    }),
  ),
});
export type ForgeExportProbe = z.infer<typeof forgeExportProbeSchema>;

/**
 * The finished file's programme loudness (ebur128). `tp` is null for digital silence: its true
 * peak is -inf dBTP, which JSON cannot carry, so micro-render answers null (`Option<f64>`).
 */
export const exportLoudnessSchema = z.object({
  i: z.number(),
  tp: z.number().nullable(),
  lra: z.number(),
});

/** Its 200: the file uploaded, hashed and probed. */
export const forgeExportResultSchema = z.object({
  file: uuidSchema,
  bytes: z.number().int().nonnegative(),
  sha256: sha256HexSchema,
  uploaded: z.literal(true),
  ext: z.string().min(1),
  mime: z.string().min(1),
  /** The spec hash the file was encoded to. */
  hash: sha256HexSchema,
  /** micro-render says `transcode` for any file source; the Backend records `source` for an original. */
  generation: z.enum(['first', 'transcode']),
  frames: frameManifestSchema.nullable(),
  probe: forgeExportProbeSchema,
  loudness: exportLoudnessSchema.nullable(),
  encoder: microMediaToolSchema,
  prober: microMediaToolSchema,
  renderMs: z.number().int().nonnegative(),
  encodeMs: z.number().int().nonnegative(),
});
export type ForgeExportResult = z.infer<typeof forgeExportResultSchema>;

/** Its 409: the file was made, but from frames that are not the job's. Not used. */
export const forgeExportDriftSchema = z.object({
  error: z.literal(EXPORT_DRIFT),
  expected: frameManifestSchema,
  measured: frameManifestSchema,
  sha256: sha256HexSchema,
  bytes: z.number().int().nonnegative(),
});
export type ForgeExportDrift = z.infer<typeof forgeExportDriftSchema>;

// ---------------------------------------------------------------- Backend §2

export const DELIVERY_CAPABILITIES_ROUTE = '/api/ai-studio/delivery/capabilities';
export const EXPORTS_ROUTE = '/api/ai-studio/exports';
export const FILES_BY_SHA256_ROUTE = '/api/ai-studio/files/by-sha256';
export const INTERNAL_LIBRARY_EXPORTS_ROUTE = '/api/ai-studio/internal/library/exports';
export const INTERNAL_DELIVERY_CAPABILITIES_ROUTE = '/api/ai-studio/internal/delivery/capabilities';
export const jobExportsRoute = (jobId: string) => `/api/ai-studio/renders/jobs/${jobId}/exports`;
export const versionExportsRoute = (assetId: string, versionId: string) =>
  `/api/ai-studio/library/assets/${assetId}/versions/${versionId}/exports`;

export const exportStateSchema = z.enum(['processing', 'ready', 'failed']);
export const exportGenerationSchema = z.enum(['first', 'transcode', 'source']);
export type ExportGeneration = z.infer<typeof exportGenerationSchema>;

/**
 * An export's rendition role: `master_<preset id, - as _>` for a preset, `master_x<first 32 hex of
 * the spec hash>` for a custom spec. With the asset version it is the dedupe key.
 */
export function exportRoleOf(presetId: string | null, specHash: string): string {
  return presetId ? `master_${presetId.replaceAll('-', '_')}` : `master_x${specHash.slice(0, 32)}`;
}
/** The preset an export role names, or null for a custom spec. */
export function presetIdOfRole(role: string): string | null {
  if (/^master_x[0-9a-f]{32}$/.test(role)) return null;
  return role.startsWith('master_') ? role.slice('master_'.length).replaceAll('_', '-') : null;
}

/** One export: a `media.asset_renditions` row with a spec. */
export const exportSchema = z
  .object({
    id: uuidSchema,
    assetId: uuidSchema,
    assetVersionId: uuidSchema,
    role: z.string().regex(/^master_[a-z0-9_]{1,40}$/),
    presetId: z.string().nullable(),
    specHash: sha256HexSchema,
    spec: deliverySpecSchema,
    state: exportStateSchema,
    generation: exportGenerationSchema,
    fileName: z.string().min(1),
    ext: z.string().min(1),
    mimeType: z.string().min(1),
    sizeBytes: z.number().int().nonnegative().nullable(),
    sha256: sha256HexSchema.nullable(),
    error: z.object({ code: z.string(), message: z.string() }).strict().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();
export type Export = z.infer<typeof exportSchema>;

const presetOrSpec = <T extends { presetId?: string; spec?: unknown }>(body: T) =>
  (body.presetId === undefined) !== (body.spec === undefined);
const presetOrSpecIssue = { message: 'Send exactly one of presetId and spec', path: ['presetId'] };
const presetOrSpecFields = {
  presetId: deliveryPresetIdSchema.optional(),
  spec: deliverySpecSchema.optional(),
};

/** `POST /api/ai-studio/renders/jobs/:jobId/exports`. `outputId` is the output FILE's id. */
export const createJobExportRequestSchema = z
  .object({ brandId: uuidSchema, outputId: z.string().min(1), ...presetOrSpecFields })
  .strict()
  .refine(presetOrSpec, presetOrSpecIssue);
export type CreateJobExportRequest = z.infer<typeof createJobExportRequestSchema>;

/** `POST /api/ai-studio/library/assets/:assetId/versions/:versionId/exports`. */
export const createVersionExportRequestSchema = z
  .object({ brandId: uuidSchema, ...presetOrSpecFields })
  .strict()
  .refine(presetOrSpec, presetOrSpecIssue);
export type CreateVersionExportRequest = z.infer<typeof createVersionExportRequestSchema>;

/**
 * `POST /api/ai-studio/internal/library/exports` (TEMPLATE_FORGE_TOKEN): a job output (by job id,
 * or by the job's `task_uid` within the brand, as the Forge admin knows it) or a version.
 */
export const internalExportRequestSchema = z.union([
  z
    .object({
      brandId: uuidSchema,
      jobId: uuidSchema,
      outputId: z.string().min(1),
      ...presetOrSpecFields,
    })
    .strict()
    .refine(presetOrSpec, presetOrSpecIssue),
  z
    .object({
      brandId: uuidSchema,
      taskUid: z.string().min(1).max(200),
      outputId: z.string().min(1),
      ...presetOrSpecFields,
    })
    .strict()
    .refine(presetOrSpec, presetOrSpecIssue),
  z
    .object({
      brandId: uuidSchema,
      assetId: uuidSchema,
      assetVersionId: uuidSchema,
      ...presetOrSpecFields,
    })
    .strict()
    .refine(presetOrSpec, presetOrSpecIssue),
]);
export type InternalExportRequest = z.infer<typeof internalExportRequestSchema>;

/** 202 (new or in progress) or 200 (a ready dedupe hit). */
export const exportAnswerSchema = z.object({ export: exportSchema }).strict();
export type ExportAnswer = z.infer<typeof exportAnswerSchema>;

/** `GET /api/ai-studio/exports/:exportId`: a 60 s download link once ready. */
export const exportReadResponseSchema = z
  .object({ export: exportSchema, downloadUrl: z.string().url().nullable() })
  .strict();
export type ExportReadResponse = z.infer<typeof exportReadResponseSchema>;

/** `GET /api/ai-studio/renders/jobs/:jobId/exports`: the output's version's exports. */
export const exportListResponseSchema = z.object({ exports: z.array(exportSchema) }).strict();
export type ExportListResponse = z.infer<typeof exportListResponseSchema>;

/** 422 from either POST: micro-render refused the spec. */
export const exportSpecRefusedSchema = z.object({
  error: z.literal('spec_refused'),
  refused: z.string(),
  at: z.string().nullable().optional(),
  detail: z.string().optional(),
});

// ---------------------------------------------------------------- §3 the sidecar

/**
 * `<file>.provenance.json`. For an export, `file` is the export and `source` the Library version
 * it was made from. For a Library version found by its hash, `file` is the version itself and its
 * spec fields are null.
 */
export const provenanceSidecarSchema = z
  .object({
    schema: z.literal(PROVENANCE_SCHEMA),
    file: z
      .object({
        id: uuidSchema,
        fileName: z.string().min(1),
        sha256: sha256HexSchema.nullable(),
        bytes: z.number().int().nonnegative().nullable(),
        mime: z.string().nullable(),
        generation: exportGenerationSchema.nullable(),
        spec: deliverySpecSchema.nullable(),
        specHash: sha256HexSchema.nullable(),
        presetId: z.string().nullable(),
      })
      .strict(),
    source: z
      .object({
        assetId: uuidSchema,
        assetVersionId: uuidSchema,
        versionNumber: z.number().int().nullable(),
        fileName: z.string().nullable(),
        sha256: sha256HexSchema.nullable(),
      })
      .strict(),
    template: z
      .object({
        key: z.string().nullable(),
        name: z.string().nullable(),
        ref: z.string().nullable(),
        contractHash: z.string().nullable(),
        versionSha256: z.string().nullable(),
        commitSha: z.string().nullable(),
        pinState: z.string().nullable(),
      })
      .strict()
      .nullable(),
    render: z
      .object({
        jobId: uuidSchema,
        engine: z.string(),
        environment: z.string().nullable(),
        forgeRunId: z.string().nullable(),
        finishedAt: z.string().nullable(),
        frames: frameManifestSchema.nullable(),
      })
      .strict()
      .nullable(),
    renderer: z.object({ name: z.string(), version: z.string().nullable() }).strict().nullable(),
    encoder: microMediaToolSchema.nullable(),
    prober: microMediaToolSchema.nullable(),
    issuedAt: z.string(),
  })
  .strict();
export type ProvenanceSidecar = z.infer<typeof provenanceSidecarSchema>;

/** `GET /api/ai-studio/files/by-sha256/:sha256`: what a file is, from `media.file_provenance`. */
export const fileBySha256ResponseSchema = z
  .object({
    match: z.enum(['rendition', 'version']).nullable(),
    export: exportSchema.optional(),
    provenance: provenanceSidecarSchema.nullable(),
  })
  .strict();
export type FileBySha256Response = z.infer<typeof fileBySha256ResponseSchema>;
