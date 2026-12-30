'use client';

import type {
  ForgeLineageView,
  MediaAssetVersion,
  RenderWorkspace,
  TemplateAuthoringArtifact,
  TemplateAuthoringArtifactCommit,
  TemplateAuthoringArtifactReview,
  TemplateAuthoringCompileRequest,
  TemplateAuthoringDocument,
  TemplateAuthoringDraft,
  TemplateAuthoringDraftPut,
  TemplateAuthoringNativeRender,
  TemplateAuthoringNativeRenderRequest,
  TemplateAuthoringPreparation,
  TemplateAuthoringPreparationRequest,
  TemplateAuthoringWorkspacePreviewResponse,
  TemplateFontPushResponse,
  TemplateForgeBundle,
  TemplateForgeNeed,
  TemplateMappingReview,
  TemplateRebindPreview,
  TemplateSource,
  TemplateSourceSummary,
  WorkspaceTemplateDiscoveryResponse,
} from '@continuum/contracts';
import {
  type CreateTemplateVariantRequest,
  createTemplateVariantRequestSchema,
  type DesignArrangement,
  type DesignArrangementsResponse,
  type DesignImportRequest,
  type DesignImportResponse,
  type DesignLayersResponse,
  designArrangementsResponseSchema,
  designImportResponseSchema,
  designLayersResponseSchema,
  type FontInventoryRow,
  fontInventoryResponseSchema,
  type RenameTemplateSourceRequest,
  readFontNames,
  type SaveTemplateRevisionRequest,
  type TemplateColourFields,
  type TemplateFontAliasRequest,
  type TemplateFontCandidatesResponse,
  type TemplateFontHealResult,
  type TemplateLayerPreviewRequest,
  type TemplateRevisionPreviewRequest,
  type TemplateSourceEvent,
  type TemplateTextMoveRequest,
  type TemplateTextMoveResponse,
  type TemplateVariant,
  templateAuthoringArtifactCommitSchema,
  templateAuthoringArtifactReviewSchema,
  templateAuthoringArtifactSchema,
  templateAuthoringCompileRequestSchema,
  templateAuthoringDocumentSchema,
  templateAuthoringDraftSchema,
  templateAuthoringNativeRenderRequestSchema,
  templateAuthoringNativeRenderSchema,
  templateAuthoringPreparationRequestSchema,
  templateAuthoringPreparationSchema,
  templateAuthoringWorkspacePreviewResponseSchema,
  templateColourFieldsSchema,
  templateFontAliasRequestSchema,
  templateFontCandidatesResponseSchema,
  templateFontHealResultSchema,
  templateFontPushRequestSchema,
  templateFontPushResponseSchema,
  templateFontReadinessSchema,
  templateForgeBundleSchema,
  templateLayerInventorySchema,
  templateLayerPreviewResponseSchema,
  templateLayerSceneSchema,
  templateLayerVariantResponseSchema,
  templateMappingReviewSchema,
  templateRebindPreviewSchema,
  templateRevisionSchema,
  templateRevisionVariantsResponseSchema,
  templateSourceEventsResponseSchema,
  templateSourceListResponseSchema,
  templateSourceSchema,
  templateTextMoveResponseSchema,
  templateVariantDefaultsResponseSchema,
  templateVariantSchema,
  templateVariantsResponseSchema,
  workspaceTemplateDiscoveryResponseSchema,
} from '@continuum/contracts';
import { TemplateAuthoringDraftError } from '@/components/forge/layerDraft';
import {
  type PinnedArtworkAssetRef,
  resolvePinnedArtworkVersion,
} from '@/components/forge/templateArtworkPreview';
import { verifyTemplateAuthoringFontResponse } from '@/components/forge/templateAuthoringFont';
import { verifyTemplateAuthoringPackageResponse } from '@/components/forge/templateAuthoringPackage';
import { getApiUrl } from '@/lib/api/config';
import { parseResponse } from '@/lib/api/parseResponse';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { listAssetVersions } from './versions';

export type TemplateFontReadiness = import('@continuum/contracts').TemplateFontReadiness;

/** Reads the checkpoint lineage used to identify the bytes currently rendered by Forge. */
export async function fetchTemplateLineage(
  brandId: string,
  assetId: string,
): Promise<ForgeLineageView> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/lineage?brandId=${encodeURIComponent(brandId)}`,
  );
  return unwrap<ForgeLineageView>(response, 'Template lineage');
}

/** Resolves a freshly signed preview only for the immutable version in the draft. */
export async function fetchPinnedArtworkPreview(
  brandId: string,
  assetRef: PinnedArtworkAssetRef,
): Promise<MediaAssetVersion> {
  const versions = await listAssetVersions({ brandId, assetId: assetRef.assetId });
  return resolvePinnedArtworkVersion(versions, assetRef);
}

export async function repairTemplateText(
  assetId: string,
  request: TemplateTextMoveRequest,
): Promise<TemplateTextMoveResponse> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/repair-text`,
    { method: 'POST', body: JSON.stringify(request) },
  );
  return parseResponse(
    templateTextMoveResponseSchema,
    await unwrap(response, 'Text layout repair'),
  );
}

export async function editableTemplateFonts(brandId: string): Promise<FontInventoryRow[]> {
  const response = await authorizedFetch(
    `/api/ai-studio/fonts?brandId=${encodeURIComponent(brandId)}`,
  );
  const inventory = parseResponse(
    fontInventoryResponseSchema,
    await unwrap(response, 'Available fonts'),
  );
  return inventory.fonts.filter(
    (font) =>
      (font.brandId === brandId || font.brandId === null) &&
      !!font.postScriptName &&
      (font.format === 'ttf' || font.format === 'otf'),
  );
}

// Client for the template-source routes on the Fastify backend. They live there rather than
// in a Next route handler because they reach Template Forge with a server-only token, and
// because the font readiness check reads the private brand font store.

async function authorizedFetch(path: string, init?: RequestInit): Promise<Response> {
  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('A signed-in session is required');
  return fetch(getApiUrl(path), {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
}

async function unwrap<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) {
    const detail = (await response.json().catch(() => ({}))) as { detail?: string; error?: string };
    // The refusal's code rides along, so a caller can say what it means and offer the way past it.
    throw Object.assign(
      new Error(detail.detail ?? detail.error ?? `${what} failed (${response.status})`),
      { code: detail.error ?? null, status: response.status },
    );
  }
  return (await response.json()) as T;
}

/**
 * forge-store's history API for a template (Backend `/templates/:assetId/vcs/*`): the graph,
 * compare, proposals and a fork's upstream. 404 `template_forge_versioning_off` when the brand's
 * versioning is not on the forge yet.
 */
export async function readForgeHistory<T>(
  brandId: string,
  assetId: string,
  action: string,
  query: Record<string, string> = {},
): Promise<T> {
  const params = new URLSearchParams({ brandId, ...query });
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/vcs/${action}?${params.toString()}`,
  );
  return unwrap<{ data?: T } & T>(response, 'Template history').then(
    (body) => (body.data ?? body) as T,
  );
}

/** A write names its brand in its body; a delete (a stash drop) names it in its query, as a read does. */
export async function writeForgeHistory<T>(
  brandId: string,
  assetId: string,
  method: 'POST' | 'PUT' | 'DELETE',
  action: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const path = `/api/ai-studio/templates/${encodeURIComponent(assetId)}/vcs/${action}`;
  const response =
    method === 'DELETE'
      ? await authorizedFetch(`${path}?${new URLSearchParams({ brandId }).toString()}`, { method })
      : await authorizedFetch(path, { method, body: JSON.stringify({ brandId, ...body }) });
  return unwrap<{ data?: T } & T>(response, 'Template history').then(
    (answer) => (answer.data ?? answer) as T,
  );
}

/** One move of a ref (`GET …/vcs/reflog`), newest first; `id` is what an undo of it names. */
export type ForgeReflogEntry = {
  id: string;
  ref: string;
  from: string | null;
  to: string | null;
  by: unknown;
  at: string;
  why: Record<string, unknown> | null;
};
/** Work put aside (`GET …/vcs/stashes`): the change's opset, the ref and version it came from. */
export type ForgeStash = {
  id: string;
  ref: string;
  base: string;
  message: string | null;
  by: unknown;
  at: string;
};
/** A version `GET …/vcs/search` found, and the fields that matched. */
export type ForgeSearchHit = {
  versionId: string;
  parent: string | null;
  at: string;
  by: unknown;
  message: string | null;
  refs: string[];
  matches: Array<{ field: string; value: string }>;
};

/** The moves of the template's refs: who moved which, from where to where, when and why. */
export const readForgeReflog = (brandId: string, assetId: string) =>
  readForgeHistory<{ reflog: ForgeReflogEntry[] }>(brandId, assetId, 'reflog');

/** Versions whose message, author or changed comp, layer or property names hold every word of `q`. */
export const searchForgeHistory = (brandId: string, assetId: string, q: string) =>
  readForgeHistory<{ results: ForgeSearchHit[]; pathsTruncated?: boolean }>(brandId, assetId, 'search', { q });

export const readForgeStashes = (brandId: string, assetId: string) =>
  readForgeHistory<{ stashes: ForgeStash[] }>(brandId, assetId, 'stashes');

/** Drop work put aside; forge-store keeps its objects, only the entry goes. */
export const dropForgeStash = (brandId: string, assetId: string, stashId: string) =>
  writeForgeHistory(brandId, assetId, 'DELETE', `stashes/${encodeURIComponent(stashId)}`);

/**
 * Where a release lands: one render workspace (binding) and the template key it renders by. A
 * target the registry knows only by its key has no binding.
 */
export type TemplateReleaseTarget = {
  bindingId: string | null;
  templateKey: string;
  family?: string;
  workspace?: string;
};
export type TemplateReleaseRow = {
  id: string;
  revisionId: string;
  bindingId: string | null;
  templateKey: string;
  createdAt: string | null;
  createdBy: string;
};
/** `GET …/releases?includeTargets=true`: the releases newest first, each target's head, the targets. */
export type TemplateReleases = {
  items: TemplateReleaseRow[];
  heads: Array<{ bindingId: string | null; templateKey: string; releaseId: string | null }>;
  targets?: TemplateReleaseTarget[];
};
/**
 * A release or a rollback at one target, as the Backend's release routes take it
 * (`templateReleaseRequestSchema` / `templateReleaseRollbackRequestSchema` in
 * packages/contracts/src/media/template-versioning.ts, which this app's vendored contracts do not
 * carry yet). `expectedReleaseId` is the target's head as read, so a release made meanwhile is
 * refused instead of overwritten; the key makes a retried press land once.
 */
type TemplateReleaseMove = {
  brandId: string;
  bindingId?: string;
  templateKey: string;
  expectedReleaseId: string | null;
  idempotencyKey: string;
};
export type TemplateReleaseRequest = TemplateReleaseMove & { revisionId: string };
export type TemplateRollbackRequest = TemplateReleaseMove & { releaseId: string };

/** A template's releases from the Backend's release registry, with the targets it can release to. */
export async function fetchTemplateReleases(
  brandId: string,
  assetId: string,
): Promise<TemplateReleases> {
  const query = new URLSearchParams({ brandId, includeTargets: 'true' });
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/releases?${query}`,
  );
  return unwrap<TemplateReleases>(response, 'Template releases');
}

/**
 * Releases a version, or with `releaseId` rolls a target back to an earlier release, through the
 * Backend's release routes: they hold the plan check (403 `template_forge_tier_required`).
 */
export async function moveTemplateRelease(
  assetId: string,
  request: TemplateReleaseRequest | TemplateRollbackRequest,
) {
  const route = 'releaseId' in request ? 'releases/rollback' : 'releases';
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/${route}`,
    { method: 'POST', body: JSON.stringify(request) },
  );
  return unwrap<{ release: TemplateReleaseRow; pointerEventId: string }>(
    response,
    'Template release',
  );
}

/** One forge-store event: a ref of a template moved (`kind` says why: publish, merge, fetch, …). */
export type ForgeEvent = {
  template?: string;
  ref?: string;
  kind?: string;
  seq?: string;
};
export type ForgeEventsPage = { events: ForgeEvent[]; next: string };

/**
 * forge-store's events on the brand's templates (Backend `/forge/events`). Without `since` it answers
 * at once with the newest cursor; with it, it holds up to `wait` seconds until an event arrives.
 */
export async function readForgeEvents(
  brandId: string,
  { since, wait, signal }: { since: string | null; wait: number; signal?: AbortSignal },
): Promise<ForgeEventsPage> {
  const params = new URLSearchParams({ brandId });
  if (since) params.set('since', since);
  if (wait) params.set('wait', String(wait));
  const response = await authorizedFetch(`/api/ai-studio/forge/events?${params.toString()}`, {
    signal,
  });
  const page = await unwrap<Partial<ForgeEventsPage>>(response, 'Template events');
  // A page without a cursor would have the loop ask again at once, forever: treat it as a failure.
  if (typeof page.next !== 'string' || !Array.isArray(page.events)) {
    throw new Error('template_events_malformed');
  }
  return { events: page.events, next: page.next };
}

/** The brand's templates a page at a time, newest first, until the list runs out. */
export async function* streamTemplateSources(
  brandId: string,
  pageSize = 24,
): AsyncGenerator<TemplateSourceSummary[]> {
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({
      brandId,
      limit: String(pageSize),
      ...(cursor ? { cursor } : {}),
    });
    const page = parseResponse(
      templateSourceListResponseSchema,
      await unwrap(await authorizedFetch(`/api/ai-studio/templates?${params}`), 'Template list'),
    );
    yield page.items;
    cursor = page.nextCursor;
  } while (cursor);
}

/** Every template at once, for callers that need the whole list before they can use any of it. */
export async function fetchTemplateSources(brandId: string): Promise<TemplateSourceSummary[]> {
  const sources: TemplateSourceSummary[] = [];
  for await (const page of streamTemplateSources(brandId, 100)) sources.push(...page);
  return sources;
}

export async function fetchTemplateForgeBundle(
  brandId: string,
  assetId: string,
): Promise<TemplateForgeBundle | null> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/bundle?brandId=${encodeURIComponent(brandId)}`,
  );
  const body = await unwrap<{ bundle: unknown }>(response, 'Template bundle');
  return body.bundle == null ? null : parseResponse(templateForgeBundleSchema, body.bundle);
}

export async function advanceTemplateForgeBundle(
  brandId: string,
  assetId: string,
  action: 'smoke' | 'promotion-plan' | 'approve' | 'resume',
  options: { confirmation?: string; runId?: string } = {},
): Promise<TemplateForgeBundle> {
  const path =
    action === 'resume'
      ? `/api/ai-studio/templates/${encodeURIComponent(assetId)}/bundle/children/${encodeURIComponent(options.runId ?? '')}/resume`
      : `/api/ai-studio/templates/${encodeURIComponent(assetId)}/bundle/${action}`;
  const response = await authorizedFetch(path, {
    method: 'POST',
    body: JSON.stringify({ brandId, confirmation: options.confirmation }),
  });
  const body = await unwrap<{ bundle: unknown }>(response, 'Template bundle action');
  return parseResponse(templateForgeBundleSchema, body.bundle);
}

/** Rename a template: writes its Library asset's title, which becomes `displayName` everywhere. */
export async function renameTemplateSource(
  brandId: string,
  assetId: string,
  title: string,
): Promise<TemplateSource> {
  const body: RenameTemplateSourceRequest = { brandId, title };
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    },
  );
  return parseResponse(templateSourceSchema, await unwrap(response, 'Template rename'));
}

export async function previewTemplateRebind(input: {
  brandId: string;
  assetId: string;
  versionId: string;
  expectedVersionId: string;
}): Promise<TemplateRebindPreview> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(input.assetId)}/rebind/preview`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  return parseResponse(
    templateRebindPreviewSchema,
    await unwrap(response, 'Source revision preview'),
  );
}

export async function confirmTemplateRebind(input: {
  brandId: string;
  assetId: string;
  versionId: string;
  expectedVersionId: string;
  expectedChecksum: string;
  acceptMissing: boolean;
}): Promise<TemplateRebindPreview> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(input.assetId)}/rebind/confirm`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  return parseResponse(
    templateRebindPreviewSchema,
    await unwrap(response, 'Source revision update'),
  );
}

export async function fetchTemplateFonts(
  brandId: string,
  assetId: string,
): Promise<TemplateFontReadiness> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/fonts?brandId=${encodeURIComponent(brandId)}`,
  );
  return parseResponse(templateFontReadinessSchema, await unwrap(response, 'Template font check'));
}

export async function fetchTemplateFontCandidates(
  brandId: string,
  assetId: string,
): Promise<TemplateFontCandidatesResponse> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/fonts/candidates?brandId=${encodeURIComponent(brandId)}`,
  );
  return parseResponse(
    templateFontCandidatesResponseSchema,
    await unwrap(response, 'Template font candidates'),
  );
}

/** Accept a held face for one the template asks for, or clear that decision with `fontId: null`. */
export async function setTemplateFontAlias(
  brandId: string,
  assetId: string,
  input: TemplateFontAliasRequest,
): Promise<TemplateFontReadiness> {
  const body = templateFontAliasRequestSchema.parse(input);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/fonts/alias?brandId=${encodeURIComponent(brandId)}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return parseResponse(
    templateFontReadinessSchema,
    await unwrap(response, 'Template font substitution'),
  );
}

export async function pushTemplateFonts(
  brandId: string,
  assetId: string,
  fire: boolean,
  families: string[],
): Promise<TemplateFontPushResponse> {
  const body = templateFontPushRequestSchema.parse({ families, fire });
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/fonts/push?brandId=${encodeURIComponent(brandId)}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return parseResponse(
    templateFontPushResponseSchema,
    await unwrap(response, 'Template font install'),
  );
}

/** The workspaces this brand may build in. More than one is a supported, live shape. */
export async function fetchRenderWorkspaces(brandId: string): Promise<RenderWorkspace[]> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/workspaces?brandId=${encodeURIComponent(brandId)}`,
  );
  return (await unwrap<{ items: RenderWorkspace[] }>(response, 'Render workspaces')).items;
}

/**
 * What is already in the workspace, and what the brand may do about it.
 *
 * Not the same list as `fetchTemplateSources`: that one is the Library's uploads, this one is the
 * workspace's contents — which is where templates made before the forge, or by an operator
 * directly in NocoBase, actually live.
 */
export async function discoverWorkspaceTemplates(
  brandId: string,
  workspaceId?: string,
): Promise<WorkspaceTemplateDiscoveryResponse> {
  const params = new URLSearchParams({ brandId });
  if (workspaceId) params.set('workspaceId', workspaceId);
  const response = await authorizedFetch(`/api/ai-studio/templates/discover?${params}`);
  return parseResponse(
    workspaceTemplateDiscoveryResponseSchema,
    await unwrap<unknown>(response, 'Workspace templates'),
  );
}

/** Adopt a template that is already there, or put it back. */
export async function setTemplateAdoption(input: {
  brandId: string;
  templateKey: string;
  enabled: boolean;
  workspaceId?: string;
}): Promise<{ granted: boolean; reason?: string }> {
  const response = await authorizedFetch('/api/ai-studio/templates/adopt', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return unwrap<{ granted: boolean; reason?: string }>(response, 'Adopt template');
}

export async function sendTemplateToForge(
  brandId: string,
  assetId: string,
  // Asked for, never inferred: the forge names this template's render table after it, capped at
  // 40 characters and never truncated, so a filename is not a safe default.
  templateName: string,
): Promise<TemplateSource> {
  // No workspace: a build always lands in the brand's own space in the shared sub-app, which the
  // Backend provisions on first use. Operator tools still choose; the product does not.
  const response = await authorizedFetch(`/api/ai-studio/templates/${assetId}/forge`, {
    method: 'POST',
    body: JSON.stringify({ brandId, templateName }),
  });
  return unwrap<TemplateSource>(response, 'Template Forge hand-off');
}

/**
 * A Photoshop file already in the Library → an editable template beside it. Takes seconds: the
 * Backend reads every layer and the forge writes the project. `exists` when this exact version was
 * imported before — the call is idempotent, so a double drop makes one template.
 */
export async function importDesignTemplate(
  brandId: string,
  assetId: string,
): Promise<DesignImportResponse> {
  const body: DesignImportRequest = { brandId };
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/import-design`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return parseResponse(designImportResponseSchema, await unwrap(response, 'Design import'));
}

/**
 * A font file as base64, for a JSON body. Base64 in JSON, not multipart: the backend registers no
 * multipart parser, and a font is small enough that the encoding overhead is cheaper than adding
 * one. Chunked so a large face cannot blow the argument limit of String.fromCharCode.
 */
async function fontFileBase64(file: File): Promise<string> {
  const buffer = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < buffer.length; i += 0x8000) {
    binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

type FontFace = {
  brandId: string;
  family: string;
  file: File;
  weight?: number;
  style?: 'normal' | 'italic';
};

const faceFields = (input: FontFace) => ({
  family: input.family,
  ...(input.weight === undefined ? {} : { weight: input.weight }),
  ...(input.style === undefined ? {} : { style: input.style }),
});

/** The brand settings' upload: any face, so the Backend asks for an edit role. */
export async function uploadBrandFont(
  input: FontFace,
): Promise<{ family: string; format: string; bytes: number }> {
  const response = await authorizedFetch('/brand-knowledge/fonts', {
    method: 'POST',
    body: JSON.stringify({
      brand_id: input.brandId,
      base64: await fontFileBase64(input.file),
      ...faceFields(input),
    }),
  });
  return unwrap(response, 'Font upload');
}

/** The template being rendered, whose missing faces a render's own upload may store. */
export type RenderFontScope = { templateKey: string; bindingId?: string | null };

/**
 * A render's own upload (cq B61): any brand member, client included, may store a face the
 * template being rendered is missing (owner decision 2026-12-30). The Backend refuses any other
 * face, and a file whose own names say it is another face.
 */
export async function uploadRenderMissingFont(
  input: FontFace & RenderFontScope,
): Promise<{ family: string; format: string; bytes: number }> {
  const response = await authorizedFetch('/api/ai-studio/renders/fonts', {
    method: 'POST',
    body: JSON.stringify({
      brandId: input.brandId,
      templateKey: input.templateKey,
      ...(input.bindingId ? { bindingId: input.bindingId } : {}),
      base64: await fontFileBase64(input.file),
      ...faceFields(input),
    }),
  });
  return unwrap(response, 'Font upload');
}

const failure = (error: unknown) => error as { status?: unknown; code?: unknown } | null;

/**
 * Store font files a person handed Forge, each under the PostScript name its file carries.
 *
 * Package fonts arrive with hashed filenames, and a template asks for `PlusJakartaSans-Bold`,
 * so a family guessed from the filename can never match. The PostScript name is also unique per
 * face, which keeps two weights of one family from overwriting each other in the store.
 *
 * With `render`, the files go through the render's own upload, open to every brand member. A
 * Backend that does not have that route yet (Fastify's 404) gets the brand settings' upload, and
 * only then can a role be refused (`forbidden`).
 */
export async function uploadTemplateFontFiles(
  brandId: string,
  files: readonly File[],
  render?: RenderFontScope,
): Promise<{ stored: string[]; refused: string[]; forbidden?: boolean }> {
  const stored: string[] = [];
  const refused: string[] = [];
  // The brand's role refused the upload (403): one sentence about the role, not one per file.
  let forbidden = false;
  let renderRoute = Boolean(render);
  for (const file of files) {
    const names = readFontNames(await file.arrayBuffer());
    if (!names?.postScriptName) {
      refused.push(`${file.name} (not a TrueType or OpenType font)`);
      continue;
    }
    const face: FontFace = {
      brandId,
      family: names.postScriptName,
      file,
      ...(/italic|oblique/i.test(names.subfamily ?? '') ? { style: 'italic' as const } : {}),
    };
    try {
      if (render && renderRoute) {
        try {
          await uploadRenderMissingFont({ ...face, ...render });
        } catch (error) {
          if (failure(error)?.status !== 404 || failure(error)?.code !== 'Not Found') throw error;
          renderRoute = false;
          await uploadBrandFont(face);
        }
      } else await uploadBrandFont(face);
      stored.push(names.postScriptName);
    } catch (error) {
      const refusal = failure(error);
      // A face the template does not miss is a per-file answer, not a role.
      if (refusal?.status === 403 && refusal.code !== 'render_font_not_missing') forbidden = true;
      refused.push(`${file.name} (${error instanceof Error ? error.message : 'upload failed'})`);
    }
  }
  return { stored, refused, ...(forbidden ? { forbidden } : {}) };
}

/** Look for this template's missing faces in its package, then on Google Fonts. */
export async function healTemplateFonts(
  brandId: string,
  assetId: string,
): Promise<TemplateFontHealResult> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/fonts/heal?brandId=${encodeURIComponent(brandId)}`,
    { method: 'POST' },
  );
  return parseResponse(templateFontHealResultSchema, await unwrap(response, 'Font repair'));
}

/** What happened to this template on its way in, newest first. */
export async function fetchTemplateEvents(
  brandId: string,
  assetId: string,
): Promise<TemplateSourceEvent[]> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/events?brandId=${encodeURIComponent(brandId)}`,
  );
  return parseResponse(
    templateSourceEventsResponseSchema,
    await unwrap(response, 'Template activity'),
  ).events;
}

export type BrandFontSummary = {
  family: string;
  weight: number | null;
  style: string;
  format: string;
  bytes: number;
  updated_at?: string;
};

export async function fetchBrandFonts(brandId: string): Promise<BrandFontSummary[]> {
  const response = await authorizedFetch(
    `/brand-knowledge/design-system?brand_id=${encodeURIComponent(brandId)}`,
  );
  const body = await unwrap<{ fonts_in_store?: BrandFontSummary[] }>(response, 'Font list');
  return body.fonts_in_store ?? [];
}

// ── Forge: the run, and the variables ────────────────────────────────────────────────────────

/** An `ApiRenderVariable` as the Library editor sees it: the parse, with the brand's edits on top. */
export type TemplateVariable = {
  key: string;
  label: string;
  kind: string;
  required: boolean;
  multiple: boolean;
  accept: string[];
  options: string[];
  description: string | null;
  reserved: boolean;
  role: string | null;
  roleSource: 'human' | null;
  charBudget: number | null;
  comps: string[];
  sample: string | null;
  placement: null;
  /** A video slot's clip seconds — see `apiRenderVariableSchema.clip`. Null for anything else. */
  clip: { fromSec: number; toSec: number; playsSec: number } | null;
  /** False: in the template but switched off — no form asks for it; renders what the file says. */
  exposed?: boolean;
};

export type TemplateSlotEdit = {
  slotKey: string;
  publicName?: string | null;
  role?: string | null;
  charBudget?: number | null;
  required?: boolean | null;
  exposed?: boolean | null;
  defaultValue?: unknown;
  binding?: { source: string; path: string; label?: string; line?: number } | null;
};

export type TemplateVariablesResponse = {
  variables: TemplateVariable[];
  edits: Array<TemplateSlotEdit & { assetId: string; kind: string; updatedAt: string }>;
  /**
   * `pending` and an empty variable list mean "we have not opened the file yet", which is a very
   * different message from "this template has no knobs". Without this they are identical.
   */
  parseState: string;
};

export async function fetchTemplateVariables(
  brandId: string,
  assetId: string,
): Promise<TemplateVariablesResponse> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${assetId}/variables?brandId=${encodeURIComponent(brandId)}`,
  );
  return unwrap<TemplateVariablesResponse>(response, 'Template variables');
}

export async function saveTemplateVariables(
  brandId: string,
  assetId: string,
  slots: TemplateSlotEdit[],
): Promise<void> {
  const response = await authorizedFetch(`/api/ai-studio/templates/${assetId}/variables`, {
    method: 'PUT',
    body: JSON.stringify({ brandId, slots }),
  });
  await unwrap(response, 'Saving variables');
}

/** The render fields of one published template a person marked as colours. */
export async function fetchTemplateColourFields(
  brandId: string,
  assetId: string,
  templateKey: string,
): Promise<TemplateColourFields> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${assetId}/colour-fields?brandId=${encodeURIComponent(brandId)}&templateKey=${encodeURIComponent(templateKey)}`,
  );
  return parseResponse(templateColourFieldsSchema, await unwrap(response, 'Colour fields'));
}

/** Replaces the set: the keys sent are the template's marked colours afterwards. */
export async function saveTemplateColourFields(
  brandId: string,
  assetId: string,
  fields: TemplateColourFields,
): Promise<TemplateColourFields> {
  const response = await authorizedFetch(`/api/ai-studio/templates/${assetId}/colour-fields`, {
    method: 'PUT',
    body: JSON.stringify({ brandId, ...fields }),
  });
  return parseResponse(templateColourFieldsSchema, await unwrap(response, 'Saving colour fields'));
}

/** Every layer a design-import template's source file stacks, and the arrangements saved on it. */
/** A design import's own stack and arrangements; null for a template not imported from a design. */
export async function fetchDesignLayers(
  brandId: string,
  assetId: string,
): Promise<DesignLayersResponse | null> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${assetId}/design-layers?brandId=${encodeURIComponent(brandId)}`,
  );
  if (response.status === 422) {
    const body = (await response
      .clone()
      .json()
      .catch(() => ({}))) as { error?: string };
    if (body.error === 'not_a_design_import') return null;
  }
  return parseResponse(designLayersResponseSchema, await unwrap(response, 'Layers'));
}

/**
 * The whole approved set. On the golden import it lands as a new variant named `name`; on an
 * arrangement variant `this_variant` writes that variant's next revision.
 */
export async function saveDesignArrangements(
  brandId: string,
  assetId: string,
  save: {
    arrangements: DesignArrangement[];
    saveTo: 'new_variant' | 'this_variant';
    name?: string;
  },
): Promise<DesignArrangementsResponse> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${assetId}/design-arrangements`,
    { method: 'PUT', body: JSON.stringify({ brandId, ...save }) },
  );
  return parseResponse(
    designArrangementsResponseSchema,
    await unwrap(response, 'Saving arrangements'),
  );
}

/** The mirrored run row. The LIVE channel is Realtime; this is the mount backfill beside it. */
export type TemplateRunRow = {
  run_id: string;
  state: string;
  done: boolean;
  ok: boolean | null;
  progress: {
    total: number | null;
    done: number;
    pct: number | null;
    phase: string | null;
    detail: string | null;
    phases: Array<{ name: string; total: number | null; done: number }>;
  } | null;
  findings: Array<{ code: string; what?: string; why?: string; resolver?: string | null }>;
  // The contract's own shape, not a second hand-written one: `kind` is what tells a slot
  // nothing could bind apart from a media variable waiting for its picture, and a local
  // mirror that drifts from it is how the UI ends up calling the second one broken.
  needs: TemplateForgeNeed[];
  error: { code: string; message?: string } | null;
  root_table: string | null;
  application: string | null;
};

export async function fetchTemplateRun(
  brandId: string,
  assetId: string,
): Promise<TemplateRunRow | null> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${assetId}/run?brandId=${encodeURIComponent(brandId)}`,
  );
  const body = await unwrap<{ run: TemplateRunRow | null }>(response, 'Template run');
  return body.run;
}

export async function fetchTemplateMappingReview(
  brandId: string,
  assetId: string,
): Promise<TemplateMappingReview> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${assetId}/mapping-review?brandId=${encodeURIComponent(brandId)}`,
  );
  return parseResponse(
    templateMappingReviewSchema,
    await unwrap<unknown>(response, 'Template mapping'),
  );
}

export type ForgeLadderAction = 'decisions' | 'draft' | 'smoke' | 'promote' | 'resume';

/**
 * Move a parked run one rung on.
 *
 * The forge advances itself to `draft_ready` and stops, because everything past there writes into
 * a live workspace or spends a render.
 */
export async function advanceTemplateForgeRun(
  brandId: string,
  assetId: string,
  action: ForgeLadderAction,
  extra?: { decisions?: unknown; taskUID?: string },
): Promise<void> {
  const response = await authorizedFetch(`/api/ai-studio/templates/${assetId}/forge/${action}`, {
    method: 'POST',
    body: JSON.stringify({ brandId, ...(extra ?? {}) }),
  });
  await unwrap(response, `Forge ${action}`);
}

export async function fetchTemplateVariants(
  brandId: string,
  assetId?: string,
): Promise<TemplateVariant[]> {
  const params = new URLSearchParams({ brandId, ...(assetId ? { assetId } : {}) });
  const response = await authorizedFetch(`/api/ai-studio/template-variants?${params}`);
  return parseResponse(templateVariantsResponseSchema, await unwrap(response, 'Template variants'))
    .items;
}

export async function fetchTemplateAuthoringUserId(): Promise<string> {
  const { data } = await createSupabaseBrowserClient().auth.getSession();
  if (!data.session?.user.id) throw new Error('A signed-in session is required');
  return data.session.user.id;
}

export async function fetchTemplateAuthoringDocument(
  assetId: string,
  brandId: string,
  baseVersionId: string,
): Promise<TemplateAuthoringDocument> {
  const query = new URLSearchParams({ brandId, baseVersionId });
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-document?${query}`,
  );
  const result = (await unwrap(response, 'Authoring source')) as { document: unknown };
  return parseResponse(templateAuthoringDocumentSchema, result.document);
}

export async function fetchTemplateAuthoringWorkspacePreview(
  assetId: string,
  scope: { brandId: string; baseVersionId: string },
  expectedRevision: number,
  compId?: number,
): Promise<TemplateAuthoringWorkspacePreviewResponse> {
  const query = new URLSearchParams({
    ...scope,
    expectedRevision: String(expectedRevision),
    ...(compId ? { compId: String(compId) } : {}),
  });
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-workspace-preview?${query}`,
  );
  return parseResponse(
    templateAuthoringWorkspacePreviewResponseSchema,
    await unwrap(response, 'Private workspace preview'),
  );
}

export async function fetchTemplateAuthoringFontPreview(
  assetId: string,
  scope: { brandId: string; baseVersionId: string },
  font:
    | { fontId: string; postScriptName: string; sha256: string }
    | {
        kind: 'workspace_package';
        packageChecksum: string;
        postScriptName: string;
        sha256: string;
      },
  workspaceSeed?: { seedArtifactId: string; seedPackageChecksum: string; expectedRevision: number },
): Promise<{ bytes: ArrayBuffer; contentType: string; sha256: string }> {
  const packageFont = 'kind' in font;
  if (
    packageFont &&
    (!workspaceSeed ||
      font.packageChecksum.toLowerCase() !== workspaceSeed.seedPackageChecksum.toLowerCase())
  )
    throw new Error('The package font does not match the attached private workspace seed.');
  const query = new URLSearchParams({
    ...scope,
    postScriptName: font.postScriptName,
    sha256: font.sha256,
    ...('fontId' in font ? { fontId: font.fontId } : { kind: font.kind }),
    ...(workspaceSeed
      ? {
          seedArtifactId: workspaceSeed.seedArtifactId,
          seedPackageChecksum: workspaceSeed.seedPackageChecksum,
          expectedRevision: String(workspaceSeed.expectedRevision),
        }
      : {}),
  });
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-font-preview?${query}`,
  );
  return verifyTemplateAuthoringFontResponse(
    response,
    font.sha256,
    packageFont && workspaceSeed
      ? { postScriptName: font.postScriptName, ...workspaceSeed }
      : undefined,
  );
}

export async function fetchTemplateAuthoringDraft(
  assetId: string,
  brandId: string,
  baseVersionId: string,
): Promise<TemplateAuthoringDraft | null> {
  const query = new URLSearchParams({ brandId, baseVersionId });
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-draft?${query}`,
  );
  const result = (await unwrap(response, 'Private draft')) as {
    draft: TemplateAuthoringDraft | null;
  };
  return result.draft === null ? null : parseResponse(templateAuthoringDraftSchema, result.draft);
}

export async function putTemplateAuthoringDraft(
  assetId: string,
  request: TemplateAuthoringDraftPut,
): Promise<TemplateAuthoringDraft> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-draft`,
    { method: 'PUT', body: JSON.stringify(request) },
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const code = typeof body.error === 'string' ? body.error : `http_${response.status}`;
    throw new TemplateAuthoringDraftError(
      response.status,
      code,
      typeof body.detail === 'string'
        ? body.detail
        : `Private draft save failed (${response.status})`,
      body,
    );
  }
  const result = (await response.json()) as { draft: TemplateAuthoringDraft };
  return parseResponse(templateAuthoringDraftSchema, result.draft);
}

export async function compileTemplateAuthoring(
  assetId: string,
  request: TemplateAuthoringCompileRequest,
): Promise<TemplateAuthoringArtifact> {
  const body = templateAuthoringCompileRequestSchema.parse(request);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-compile`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  const result = (await unwrap(response, 'Prepare private package')) as { artifact: unknown };
  return parseResponse(templateAuthoringArtifactSchema, result.artifact);
}

export async function fetchTemplateAuthoringArtifact(
  assetId: string,
  artifactId: string,
  scope: { brandId: string; baseVersionId: string },
): Promise<TemplateAuthoringArtifact> {
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}?${query}`,
  );
  const result = (await unwrap(response, 'Private package')) as { artifact: unknown };
  return parseResponse(templateAuthoringArtifactSchema, result.artifact);
}

export async function fetchTemplateAuthoringArtifactPackage(
  assetId: string,
  artifact: TemplateAuthoringArtifact,
  scope: { brandId: string; baseVersionId: string },
): Promise<Blob> {
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifact.artifactId)}/package?${query}`,
  );
  return verifyTemplateAuthoringPackageResponse(response, artifact);
}

export async function prepareTemplateAuthoringArtifact(
  assetId: string,
  artifactId: string,
  scope: { brandId: string; baseVersionId: string },
  request: TemplateAuthoringPreparationRequest,
): Promise<TemplateAuthoringPreparation> {
  const body = templateAuthoringPreparationRequestSchema.parse(request);
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}/prepare?${query}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  const result = (await unwrap(response, 'Prepare private package')) as { preparation: unknown };
  return parseResponse(templateAuthoringPreparationSchema, result.preparation);
}

export async function fetchTemplateAuthoringPreparation(
  assetId: string,
  artifactId: string,
  scope: { brandId: string; baseVersionId: string },
): Promise<TemplateAuthoringPreparation> {
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}/preparation?${query}`,
  );
  const result = (await unwrap(response, 'Private package preparation')) as {
    preparation: unknown;
  };
  return parseResponse(templateAuthoringPreparationSchema, result.preparation);
}

export async function requestTemplateAuthoringNativeRender(
  assetId: string,
  artifactId: string,
  scope: { brandId: string; baseVersionId: string },
  request: TemplateAuthoringNativeRenderRequest,
): Promise<TemplateAuthoringNativeRender> {
  const body = templateAuthoringNativeRenderRequestSchema.parse(request);
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}/native-renders?${query}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  const result = (await unwrap(response, 'Native sample render')) as { render: unknown };
  return parseResponse(templateAuthoringNativeRenderSchema, result.render);
}

export async function fetchTemplateAuthoringNativeRender(
  assetId: string,
  artifactId: string,
  renderId: string,
  scope: { brandId: string; baseVersionId: string },
): Promise<TemplateAuthoringNativeRender> {
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}/native-renders/${encodeURIComponent(renderId)}?${query}`,
  );
  const result = (await unwrap(response, 'Native sample render')) as { render: unknown };
  return parseResponse(templateAuthoringNativeRenderSchema, result.render);
}

export async function fetchTemplateAuthoringNativeRenderFrame(
  assetId: string,
  artifactId: string,
  renderId: string,
  frameId: string,
  scope: { brandId: string; baseVersionId: string },
): Promise<{ blob: Blob; sha256: string; stale: boolean }> {
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}/native-renders/${encodeURIComponent(renderId)}/frames/${encodeURIComponent(frameId)}?${query}`,
  );
  if (!response.ok) await unwrap(response, 'Native sample frame');
  const sha256 = response.headers.get('x-content-sha256');
  if (!sha256 || !/^[a-f0-9]{64}$/i.test(sha256))
    throw new Error('Native sample frame did not include a verified checksum.');
  const stale = response.headers.get('x-authoring-stale') === 'true';
  if (stale) throw new Error('This native sample belongs to an older private draft.');
  const blob = await response.blob();
  const bytes = await blob.arrayBuffer();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const actual = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  if (actual !== sha256.toLowerCase())
    throw new Error('Native sample checksum verification failed.');
  return { blob, sha256: actual, stale };
}

export async function reviewTemplateAuthoringArtifact(
  assetId: string,
  artifactId: string,
  scope: { brandId: string; baseVersionId: string },
  request: TemplateAuthoringArtifactReview,
): Promise<TemplateAuthoringArtifact> {
  const body = templateAuthoringArtifactReviewSchema.parse(request);
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}/review?${query}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  const result = (await unwrap(response, 'Review private package')) as { artifact: unknown };
  return parseResponse(templateAuthoringArtifactSchema, result.artifact);
}

export async function commitTemplateAuthoringArtifact(
  assetId: string,
  artifactId: string,
  scope: { brandId: string; baseVersionId: string },
  request: TemplateAuthoringArtifactCommit,
): Promise<TemplateAuthoringArtifact> {
  const body = templateAuthoringArtifactCommitSchema.parse(request);
  const query = new URLSearchParams(scope);
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/authoring-artifacts/${encodeURIComponent(artifactId)}/commit?${query}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  const result = (await unwrap(response, 'Save verified package')) as { artifact: unknown };
  return parseResponse(templateAuthoringArtifactSchema, result.artifact);
}

export async function saveTemplateLayerVariant(
  assetId: string,
  request: CreateTemplateVariantRequest,
): Promise<TemplateVariant> {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/variants`,
    { method: 'POST', body: JSON.stringify(createTemplateVariantRequestSchema.parse(request)) },
  );
  return parseResponse(templateVariantSchema, await unwrap(response, 'Create variant'));
}

export async function createTemplateVariant(
  assetId: string,
  request: CreateTemplateVariantRequest,
): Promise<TemplateVariant> {
  return saveTemplateLayerVariant(assetId, request);
}

/** No workspace is normal for a new brand; discovery is advisory to its upload list. */
export async function loadWorkspaceTemplates(brandId: string) {
  return discoverWorkspaceTemplates(brandId)
    .then((result) => result.items)
    .catch(() => []);
}

export async function fetchTemplateRevisionVariants(
  brandId: string,
  assetId?: string,
  includeArchived = false,
) {
  const query = new URLSearchParams({
    brandId,
    ...(includeArchived ? { includeArchived: 'true' } : {}),
  });
  const path = assetId
    ? `/api/ai-studio/templates/${encodeURIComponent(assetId)}/revision-variants?${query}`
    : `/api/ai-studio/templates/revision-variants?${query}`;
  return parseResponse(
    templateRevisionVariantsResponseSchema,
    await unwrap(await authorizedFetch(path), 'Template revision variants'),
  ).items;
}

export async function previewTemplateRevision(
  assetId: string,
  request: TemplateRevisionPreviewRequest,
) {
  return parseResponse(
    templateLayerPreviewResponseSchema,
    await unwrap(
      await authorizedFetch(
        `/api/ai-studio/templates/${encodeURIComponent(assetId)}/revisions/preview`,
        { method: 'POST', body: JSON.stringify(request) },
      ),
      'Template revision preview',
    ),
  );
}

export async function previewTemplateLayers(assetId: string, request: TemplateLayerPreviewRequest) {
  return parseResponse(
    templateLayerPreviewResponseSchema,
    await unwrap(
      await authorizedFetch(
        `/api/ai-studio/templates/${encodeURIComponent(assetId)}/layer-preview`,
        {
          method: 'POST',
          body: JSON.stringify(request),
        },
      ),
      'Layer preview',
    ),
  );
}

export async function saveTemplateRevision(assetId: string, request: SaveTemplateRevisionRequest) {
  return parseResponse(
    templateRevisionSchema,
    await unwrap(
      await authorizedFetch(`/api/ai-studio/templates/${encodeURIComponent(assetId)}/revisions`, {
        method: 'POST',
        body: JSON.stringify(request),
      }),
      'Save template revision',
    ),
  );
}

/**
 * The Layers tab's unedited layer list for one source version (the open revision's file). The
 * Backend stores it per version, so only a first open reaches the forge.
 */
export async function fetchTemplateLayerInventory(
  brandId: string,
  assetId: string,
  versionId: string,
) {
  const query = new URLSearchParams({ brandId, versionId });
  return parseResponse(
    templateLayerInventorySchema,
    await unwrap(
      await authorizedFetch(
        `/api/ai-studio/templates/${encodeURIComponent(assetId)}/layers?${query}`,
      ),
      'Layers',
    ),
  );
}

/** One comp's unedited layout preview; the template's default comp when none is named. */
export async function fetchTemplateLayerScene(
  brandId: string,
  assetId: string,
  versionId: string,
  compId: number | null,
) {
  const query = new URLSearchParams({
    brandId,
    versionId,
    ...(compId ? { compId: String(compId) } : {}),
  });
  return parseResponse(
    templateLayerSceneSchema,
    await unwrap(
      await authorizedFetch(
        `/api/ai-studio/templates/${encodeURIComponent(assetId)}/layer-scene?${query}`,
      ),
      'Layout preview',
    ),
  );
}

export async function archiveTemplateRevisionVariant(
  brandId: string,
  assetId: string,
  variantId: string,
) {
  await unwrap(
    await authorizedFetch(
      `/api/ai-studio/templates/${encodeURIComponent(assetId)}/revision-variants/${encodeURIComponent(variantId)}/archive`,
      { method: 'POST', body: JSON.stringify({ brandId }) },
    ),
    'Archive template variant',
  );
}

/** Success may come with or without a body; only a refusal is read. */
async function variantAction(path: string, init: RequestInit, what: string) {
  const response = await authorizedFetch(path, init);
  if (!response.ok) await unwrap(response, what);
}

export async function unarchiveTemplateRevisionVariant(
  brandId: string,
  assetId: string,
  variantId: string,
) {
  await variantAction(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/revision-variants/${encodeURIComponent(variantId)}/unarchive`,
    { method: 'POST', body: JSON.stringify({ brandId }) },
    'Restore template variant',
  );
}

/** The variant each family opens on. Making the Original the default clears the pointer. */
export async function setTemplateVariantDefault(
  brandId: string,
  assetId: string,
  variantId: string,
) {
  await variantAction(
    `/api/ai-studio/templates/${encodeURIComponent(assetId)}/revision-variants/${encodeURIComponent(variantId)}/default`,
    { method: 'PUT', body: JSON.stringify({ brandId }) },
    'Make variant the default',
  );
}

export async function fetchTemplateVariantDefaults(brandId: string) {
  const response = await authorizedFetch(
    `/api/ai-studio/templates/variant-defaults?${new URLSearchParams({ brandId })}`,
  );
  // A Backend that predates defaults has no such route: every family opens on its Original.
  if (response.status === 404) return [];
  return parseResponse(
    templateVariantDefaultsResponseSchema,
    await unwrap(response, 'Template variant defaults'),
  ).items;
}
