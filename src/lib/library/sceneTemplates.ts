import {
  type ScenePreview,
  type ScenePreviewRequest,
  type SceneRenderHistory,
  type SceneRenderRequest,
  type SceneRenderStatus,
  type SceneTemplateView,
  scenePreviewRequestSchema,
  scenePreviewSchema,
  sceneRenderHistorySchema,
  sceneRenderRequestSchema,
  sceneRenderStatusSchema,
  sceneTemplateViewSchema,
} from '@continuum/contracts';
import type { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';

// A Blender scene template on the Backend: what the .blend exposes, draft previews while editing,
// and final renders into the Library. Every body is parsed against the shared contract on the way
// out and every answer on the way in, so a drifted field fails here, not inside a render.

const scenePath = (assetId: string) =>
  `/api/ai-studio/templates/${encodeURIComponent(assetId)}/scene`;
const brandQuery = (brandId: string) => `?brandId=${encodeURIComponent(brandId)}`;

/** The 202 answer. Derived from the status contract so the id keeps one definition. */
const sceneRenderAcceptedSchema = sceneRenderStatusSchema.pick({ jobId: true });

export function fetchSceneTemplate(
  brandId: string,
  assetId: string,
  signal?: AbortSignal,
): Promise<SceneTemplateView> {
  return request({
    path: `${scenePath(assetId)}${brandQuery(brandId)}`,
    schema: sceneTemplateViewSchema,
    signal,
  });
}

export async function requestScenePreview(
  assetId: string,
  body: ScenePreviewRequest,
  signal?: AbortSignal,
): Promise<ScenePreview> {
  return request({
    path: `${scenePath(assetId)}/previews`,
    method: 'POST',
    body: scenePreviewRequestSchema.parse(body),
    schema: scenePreviewSchema,
    signal,
  });
}

export async function requestSceneRender(
  assetId: string,
  body: SceneRenderRequest,
): Promise<{ jobId: string }> {
  return request({
    path: `${scenePath(assetId)}/renders`,
    method: 'POST',
    body: sceneRenderRequestSchema.parse(body),
    schema: sceneRenderAcceptedSchema,
  });
}

export function fetchSceneRender(
  brandId: string,
  assetId: string,
  jobId: string,
  signal?: AbortSignal,
): Promise<SceneRenderStatus> {
  return request({
    path: `${scenePath(assetId)}/renders/${encodeURIComponent(jobId)}${brandQuery(brandId)}`,
    schema: sceneRenderStatusSchema,
    signal,
  });
}

export function listSceneRenders(
  brandId: string,
  assetId: string,
  signal?: AbortSignal,
): Promise<SceneRenderHistory> {
  return request({
    path: `${scenePath(assetId)}/renders${brandQuery(brandId)}`,
    schema: sceneRenderHistorySchema,
    signal,
  });
}

const TERMINAL_RENDER_STATES = new Set(['completed', 'failed', 'cancelled', 'superseded']);
export const isTerminalSceneRender = (state: string) => TERMINAL_RENDER_STATES.has(state);

/**
 * The scene routes answer `{ error: <code>, detail: <sentence> }`, so `ApiError.code` is empty and
 * `message` is the bare code. `detail` is a fixed sentence the Backend writes for people (never
 * renderer output), so it is what the editor shows; a proxy error with no body falls back to the
 * status line.
 */
export function sceneProblem(error: unknown): { code: string | null; message: string } {
  if (!(error instanceof ApiError)) {
    return { code: null, message: error instanceof Error ? error.message : String(error) };
  }
  const code =
    typeof error.payload?.error === 'string' ? error.payload.error : (error.code ?? null);
  const detail = typeof error.payload?.detail === 'string' ? error.payload.detail : null;
  return { code, message: detail ?? error.message };
}

/** The sentences below live in the `library` catalog, so Forge and the Library word them alike. */
export type SceneText = ReturnType<typeof useTranslations<'library'>>;

/** The forge's refusal codes (`blend-library` `Refusal`); it reads Blender 2.80 to 5.2. */
const BLEND_REFUSALS = new Map([
  ['too_old', 'blendRefusalTooOld'],
  ['too_new', 'blendRefusalTooNew'],
  ['big_endian', 'blendRefusalOldBuild'],
  ['pointer_32bit', 'blendRefusalOldBuild'],
  ['not_blend', 'blendRefusalNotBlend'],
  ['too_large', 'blendRefusalTooLarge'],
  ['malformed', 'blendRefusalMalformed'],
] as const satisfies readonly (readonly [string, Parameters<SceneText>[0]])[]);

/**
 * Why a .blend did not parse, for a person. The stored error ends with the forge's code
 * ("ATV_Buggy.blend is not a readable Blender file: too_old"); an unknown one is shown as it is.
 */
export function blendParseProblem(parseError: string | null, t: SceneText): string {
  if (!parseError) return t('blendUnreadable');
  const code = /([a-z0-9_]+)\s*$/.exec(parseError)?.[1] ?? '';
  const refusal = BLEND_REFUSALS.get(code);
  return refusal ? t(refusal) : t('blendUnreadableBecause', { reason: parseError });
}

/** Any family's parse error: a Blender refusal reads as its sentence, anything else as written. */
export function parseErrorSentence(parseError: string, t: SceneText): string {
  const code = /readable Blender file: ([a-z0-9_]+)\s*$/.exec(parseError)?.[1];
  const refusal = code ? BLEND_REFUSALS.get(code) : undefined;
  return refusal ? t(refusal) : parseError;
}

/** The render worker's stored error codes (`scene_render_crashed`…) that have their own sentence. */
const SCENE_RENDER_ERRORS = new Map([
  ['scene_render_crashed', 'sceneRenderErrorCrashed'],
  ['scene_render_refused', 'sceneRenderErrorRefused'],
  ['scene_render_start_failed', 'sceneRenderErrorStartFailed'],
  ['scene_job_unconfigured', 'sceneRenderErrorUnavailable'],
] as const satisfies readonly (readonly [string, Parameters<SceneText>[0]])[]);

/** A render's stored error is a code only; a code without its own sentence reads as a failed render. */
export function sceneErrorSentence(code: string, t: SceneText): string {
  return t(SCENE_RENDER_ERRORS.get(code.trim()) ?? 'sceneRenderErrorFailed');
}
