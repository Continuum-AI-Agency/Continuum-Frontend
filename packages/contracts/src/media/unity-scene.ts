/**
 * Unity projects as scene templates: the forge's parse (template-forge `rust/unity-library`, `POST
 * /v1/unity/parse`) and the job a `continuum-unity` Cloud Run Job task renders (template-forge
 * `rust/continuum-scene/src/unity.rs`). Aüle sends the project as a ZIP of Assets, Packages and
 * ProjectSettings, and the worker runs Aüle's editor package (`Continuum.Aule.Editor.AuleRender`) in
 * a real Unity Editor: the project's own, else the image's copy. Render requests, template views and outcomes
 * are the scene routes' own (`blend-scene.ts`); a Unity template's key is `unity:<assetId>`.
 */

import { z } from 'zod';
import {
  blendFieldKindSchema,
  blendHexColorSchema,
  blendVector3Schema,
  MAX_FRAMES,
  sceneRenderRequestSchema,
  sceneRenderResultSchema,
} from './blend-scene';
import { templateParseSchema } from './template-source';

const MAX_PIXELS_SIDE = 4096;
const MIN_PIXELS_SIDE = 16;

/** A frame number: the worker and AuleRender read an int32. */
const frameSchema = z.number().int().min(-2_147_483_648).max(2_147_483_647);
/**
 * A Unity fileID: a signed 64-bit integer, as a decimal string, because a JavaScript number rounds
 * it to another id.
 */
// BigInt(2) ** BigInt(63), not 2n ** 63n: the Frontend compiles this file below ES2020, where
// bigint literals are a type error.
const INT64_BOUND = BigInt(2) ** BigInt(63);
const unityIdSchema = z
  .string()
  .regex(/^-?[0-9]{1,19}$/)
  .refine((id) => BigInt(id) >= -INT64_BOUND && BigInt(id) < INT64_BOUND, {
    message: 'not an int64',
  });

/**
 * Where a value goes: a serialized property of a component or GameObject, or a shader property of
 * the material at `materialIndex` on a Renderer. `fileId` and `prefabInstance` are the parts of
 * Unity's GlobalObjectId; `object` (the hierarchy path) is the worker's fallback.
 */
export const unityTargetSchema = z
  .object({
    scene: z.string().min(1),
    object: z.string().nullable(),
    component: z.string().min(1),
    propertyPath: z.string().nullable(),
    materialProperty: z.string().nullable(),
    materialIndex: z.number().int().nonnegative().nullable(),
    fileId: unityIdSchema,
    prefabInstance: unityIdSchema.nullable(),
  })
  .strict();
export type UnityTarget = z.infer<typeof unityTargetSchema>;

export const unityFieldSchema = z
  .object({
    key: z.string().min(1).max(256),
    name: z.string().min(1),
    kind: blendFieldKindSchema,
    target: unityTargetSchema,
    /** An image's default is its project asset path (`Assets/…`). */
    default: z.union([z.string(), z.number(), z.boolean(), blendVector3Schema]).nullable(),
    /** Marked with Aüle Fields in the editor; discovered fields are drafts' only. */
    exposed: z.boolean(),
    origin: z.enum(['marked', 'discovered']),
    /** The other scenes the key is marked in (a prefab placed in each): its value is set in every one. */
    scenes: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type UnityField = z.infer<typeof unityFieldSchema>;

/** A camera to render through: one with an Aüle Output, or each camera that is on when none has. */
export const unityOutputSchema = z
  .object({
    /** `<scene>/<camera>`, `-2`, `-3`… when two scenes share a name. */
    id: z.string().min(1),
    label: z.string().min(1),
    scene: z.string().min(1),
    scenePath: z.string().min(1),
    camera: z.string().min(1),
    cameraPath: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    ratio: z.string().regex(/^\d+:\d+$/),
    mediaType: z.enum(['image', 'video']),
    frameStart: frameSchema,
    frameEnd: frameSchema,
    fps: z.number().positive(),
    /** The project's pipeline: `urp`, `hdrp` or `builtin`. */
    engine: z.string(),
    samples: z.number().int().positive().nullable(),
  })
  .strict();
export type UnityOutput = z.infer<typeof unityOutputSchema>;

/** A guid the project references but does not carry, an LFS pointer, or a binary-serialized file. */
export const unityExternalSchema = z
  .object({
    kind: z.enum(['unresolved', 'lfs', 'binary']),
    guid: z.string().nullable(),
    path: z.string(),
  })
  .strict();
export type UnityExternal = z.infer<typeof unityExternalSchema>;

/** The forge's parse of a Unity project, stored in `media.template_sources.parse`. */
export const unityParseSchema = templateParseSchema.extend({
  sourceFamily: z.literal('unity'),
  fields: z.array(unityFieldSchema),
  outputs: z.array(unityOutputSchema),
  externals: z.array(unityExternalSchema).default([]),
});
export type UnityParse = z.infer<typeof unityParseSchema>;

/**
 * `GET /templates/:assetId/scene[?revisionId=]` for a Unity template: the scene routes' view with
 * Unity's fields and outputs. Render requests are the scene routes' own (`sceneRenderRequestSchema`); an
 * image field takes a Library pin or a project asset path (`Assets/…`).
 */
export const unitySceneTemplateViewSchema = z
  .object({
    family: z.literal('unity'),
    assetId: z.string().uuid(),
    versionId: z.string().uuid(),
    /** `unity:<assetId>`. */
    templateKey: z.string().regex(/^unity:/),
    /** Read at a saved revision: its source version, field values and camera (`edits.unity`). */
    revisionId: z.string().uuid().optional(),
    values: sceneRenderRequestSchema.shape.values.optional(),
    outputId: z.string().min(1).optional(),
    parseState: z.string(),
    unityVersion: z.string().nullable(),
    fields: z.array(unityFieldSchema),
    outputs: z.array(unityOutputSchema),
    externals: z.array(unityExternalSchema),
  })
  .strict();
export type UnitySceneTemplateView = z.infer<typeof unitySceneTemplateViewSchema>;

// ─── Render: Backend → continuum-unity ─────────────────────────────────────────────────

const safeFileNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/);
/** A project file: no `.`, `..` or empty segment, so the path stays in the project. */
const projectPathSchema = z.string().regex(/^(Assets|Packages)(\/(?!\.\.?(\/|$))[^/\\]+)+$/);
/** The signed storage URLs a job carries; the worker refuses anything else too. */
const httpsUrlSchema = z
  .string()
  .url()
  .refine((url) => url.startsWith('https://'), { message: 'must be https' });

const valueBase = { key: z.string().min(1).max(256), target: unityTargetSchema };

/**
 * One field's value. The worker hands `target` to the project's AuleRender untouched. An image is
 * a project asset path (`value: "Assets/…"`, as the parse lists images and a variant swaps them) or
 * a Library picture the worker downloads (`assetUrl`, `fileName`).
 */
export const unitySceneRenderValueSchema = z.union([
  z.object({ ...valueBase, kind: z.literal('text'), value: z.string().max(10_000) }).strict(),
  z.object({ ...valueBase, kind: z.literal('number'), value: z.number().finite() }).strict(),
  z.object({ ...valueBase, kind: z.literal('boolean'), value: z.boolean() }).strict(),
  z.object({ ...valueBase, kind: z.literal('color'), value: blendHexColorSchema }).strict(),
  z.object({ ...valueBase, kind: z.literal('vector3'), value: blendVector3Schema }).strict(),
  z
    .object({
      ...valueBase,
      kind: z.literal('image'),
      value: projectPathSchema,
    })
    .strict(),
  z
    .object({
      ...valueBase,
      kind: z.literal('image'),
      /** Signed GET; the worker downloads it beside the project. */
      assetUrl: httpsUrlSchema,
      fileName: safeFileNameSchema,
    })
    .strict(),
]);
export type UnitySceneRenderValue = z.infer<typeof unitySceneRenderValueSchema>;

export const unitySceneRenderJobSchema = z
  .object({
    template: z
      .object({ url: httpsUrlSchema, sha256: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict(),
    /** The parse's `appVersion`. A worker on another Editor renders an upgraded copy and says so. */
    unityVersion: z.string().min(1),
    output: z
      .object({
        id: z.string().min(1),
        scenePath: projectPathSchema.regex(/\.unity$/),
        /** The camera's hierarchy path in the scene. */
        cameraPath: z
          .string()
          .min(1)
          .max(1000)
          .regex(/^[^\p{Cc}]+$/u),
        width: z.number().int().min(MIN_PIXELS_SIDE).max(MAX_PIXELS_SIDE),
        height: z.number().int().min(MIN_PIXELS_SIDE).max(MAX_PIXELS_SIDE),
        frameStart: frameSchema,
        frameEnd: frameSchema,
        fps: z.number().positive(),
        mediaType: z.enum(['image', 'video']),
      })
      .strict()
      .refine((o) => o.frameEnd >= o.frameStart && o.frameEnd - o.frameStart < MAX_FRAMES, {
        message: `frame range must be 1..${MAX_FRAMES} frames`,
      })
      .refine((o) => o.mediaType === 'video' || o.frameStart === o.frameEnd, {
        message: 'an image output renders exactly one frame',
      }),
    values: z.array(unitySceneRenderValueSchema).max(200),
    /** Signed PUT for the one file this job produces. */
    upload: z
      .object({ putUrl: httpsUrlSchema, contentType: z.enum(['image/png', 'video/mp4']) })
      .strict(),
    /**
     * When the Backend's claim lease ends, in Unix seconds. The lease starts before the task does,
     * so the worker stops rendering a minute before it rather than finish after the row is reaped.
     */
    deadline: z.number().int().positive().optional(),
  })
  .strict()
  .refine(
    (job) => (job.output.mediaType === 'image') === (job.upload.contentType === 'image/png'),
    { message: 'an image output uploads image/png, a video output video/mp4' },
  );
export type UnitySceneRenderJob = z.infer<typeof unitySceneRenderJobSchema>;

export const unitySceneRenderResultSchema = sceneRenderResultSchema
  .omit({ blenderVersion: true })
  .extend({
    /** The Editor that rendered: may differ from the job's `unityVersion` (see `warnings`). */
    unityVersion: z.string().min(1),
  })
  .strict();
export type UnitySceneRenderResult = z.infer<typeof unitySceneRenderResultSchema>;

/** What a continuum-unity task PUTs to its `SCENE_RESULT_URL`. */
export const unitySceneRenderOutcomeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), result: unitySceneRenderResultSchema }).strict(),
  z.object({ ok: z.literal(false), code: z.string().min(1), message: z.string() }).strict(),
]);
export type UnitySceneRenderOutcome = z.infer<typeof unitySceneRenderOutcomeSchema>;

/**
 * A brand's own Unity licence: each brand renders Unity on its own account, never Continuum's.
 * The password and any serial are written once (PUT) and never read back; the worker gets them for
 * one render through `unityLicenceFileSchema`.
 */
export const UNITY_LICENCE_ROUTE = '/api/ai-studio/unity-licence';

/** A C0 or C1 control character, or DEL: what the worker's `char::is_control` refuses. */
const isControl = (c: string) => {
  const code = c.charCodeAt(0);
  return code < 0x20 || (code >= 0x7f && code <= 0x9f);
};
/** Unity ID passwords are free text; a control character would break the licensing client's argv. */
const licenceText = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((text) => ![...text].some(isControl), { message: 'no control characters' });
const unitySerialSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9-]{8,64}$/, 'a Unity serial: letters, digits and dashes');

export const unityLicenceInputSchema = z
  .object({
    brandId: z.string().uuid(),
    /** The Unity ID's email. */
    username: z.string().trim().email().max(320),
    password: licenceText(256),
    /** A Pro or Plus seat's serial; none for Personal. */
    serial: unitySerialSchema.optional(),
    /** How many renders may run at once: the activations the licence allows the cloud. */
    seats: z.number().int().min(1).max(8).default(1),
  })
  .strict();
export type UnityLicenceInput = z.infer<typeof unityLicenceInputSchema>;

/** What anyone in the brand sees: never the password or the serial. */
export const unityLicenceStatusSchema = z.object({
  connected: z.boolean(),
  username: z.string().nullable(),
  hasSerial: z.boolean(),
  seats: z.number().int().min(1).max(8).nullable(),
  /** `unverified` until a render activates it; `invalid` once Unity refused the login. */
  status: z.enum(['unverified', 'active', 'invalid']).nullable(),
  lastError: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type UnityLicenceStatus = z.infer<typeof unityLicenceStatusSchema>;

/** The login one task activates with, served to it at `SCENE_LICENCE_URL` until its lease ends. */
export const unityLicenceFileSchema = z
  .object({
    username: z.string().email().max(320),
    password: licenceText(256),
    serial: unitySerialSchema.nullable(),
  })
  .strict();
export type UnityLicenceFile = z.infer<typeof unityLicenceFileSchema>;
