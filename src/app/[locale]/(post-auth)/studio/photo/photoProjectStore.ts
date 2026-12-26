import 'server-only';

// Photo projects on the existing saved-workflow store. Reads go straight to the row under the
// caller's RLS; every write goes through the `ai_studio_workflows` Edge Function, whose
// `expectedUpdatedAt` turns a save made from a stale copy into a 409 instead of an overwrite.
// Failures are values: Next redacts an error thrown by a Server Action in production.

import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  newPhotoWorkflow,
  type PhotoProject,
  parsePhotoProject,
  photoDocumentSchema,
  photoOutputSchema,
  pinLayers,
  type StoredVersion,
  sameContent,
  updatedPhotoWorkflow,
} from '@/components/photo-studio/photoProject';
import { mediaSchema } from '@/lib/media/supabase-media';
import { type AiStudioWorkflowRow, aiStudioWorkflowRowSchema } from '@/lib/schemas/aiStudio';

export type PhotoFailureCode =
  | 'unauthorized'
  | 'not_found'
  | 'conflict'
  | 'missing_source'
  | 'failed';
export type PhotoFailure = { ok: false; code: PhotoFailureCode; layerNames?: string[] };
export type PhotoResult<T> = { ok: true; value: T } | PhotoFailure;

export type PhotoStoreContext = { client: SupabaseClient; accessToken: string };

const failure = (code: PhotoFailureCode, layerNames?: string[]): PhotoFailure => ({
  ok: false,
  code,
  ...(layerNames ? { layerNames } : {}),
});

const uuid = z.string().uuid();

export const resolvePhotoInputSchema = z.object({ brandId: uuid, assetId: uuid });
export const createPhotoInputSchema = z.object({
  brandId: uuid,
  assetId: uuid,
  versionId: uuid,
  /** The file the caller measured; it must be the named version's own file. */
  bucket: z.string().min(1),
  storagePath: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export const loadPhotoInputSchema = z.object({ brandId: uuid, projectId: uuid });
export const savePhotoInputSchema = z.object({
  brandId: uuid,
  projectId: uuid,
  expectedUpdatedAt: z.string().min(1),
  document: photoDocumentSchema.optional(),
  output: photoOutputSchema.optional(),
});

export type CreatePhotoInput = z.infer<typeof createPhotoInputSchema>;
export type SavePhotoInput = z.infer<typeof savePhotoInputSchema>;

const workflows = (client: SupabaseClient) =>
  client.schema('brand_profiles').from('canvas_workflows');

/** The project that made this asset, else the one that edits it. Oldest first, so all openers agree. */
export async function resolvePhotoProject(
  { client }: PhotoStoreContext,
  input: { brandId: string; assetId: string },
): Promise<PhotoResult<string | null>> {
  for (const role of ['outputAssetId', 'sourceAssetId']) {
    const { data, error } = await workflows(client)
      .select('id')
      .eq('brand_profile_id', input.brandId)
      .contains('metadata', { photoProject: { [role]: input.assetId } })
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error('[photo project] lookup failed', error);
      return failure('failed');
    }
    if (data) return { ok: true, value: (data as { id: string }).id };
  }
  return { ok: true, value: null };
}

async function readRow(
  client: SupabaseClient,
  input: { brandId: string; projectId: string },
): Promise<PhotoResult<{ row: AiStudioWorkflowRow; project: PhotoProject }>> {
  const { data, error } = await workflows(client)
    .select('*')
    .eq('id', input.projectId)
    .eq('brand_profile_id', input.brandId)
    .maybeSingle();
  if (error) {
    console.error('[photo project] read failed', error);
    return failure('failed');
  }
  const row = aiStudioWorkflowRowSchema.safeParse(data);
  const project = row.success ? parsePhotoProject(row.data) : null;
  return row.success && project
    ? { ok: true, value: { row: row.data, project } }
    : failure('not_found');
}

async function writeWorkflow(
  { client, accessToken }: PhotoStoreContext,
  body: Record<string, unknown>,
): Promise<PhotoResult<PhotoProject>> {
  const { data, error } = await client.functions.invoke('ai_studio_workflows', {
    body,
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (error) {
    const response: unknown = (error as { context?: unknown }).context;
    if (response instanceof Response && response.status === 409) return failure('conflict');
    console.error('[photo project] write failed', error);
    return failure('failed');
  }
  const row = aiStudioWorkflowRowSchema.safeParse((data as { workflow?: unknown })?.workflow);
  const project = row.success ? parsePhotoProject(row.data) : null;
  return project ? { ok: true, value: project } : failure('failed');
}

async function readVersions(
  client: SupabaseClient,
  input: { brandId: string; assetIds: string[]; storagePaths: string[] },
): Promise<PhotoResult<StoredVersion[]>> {
  const { data, error } = await mediaSchema(client)
    .from('asset_versions')
    .select('id, asset_id, bucket, storage_path')
    .eq('brand_id', input.brandId)
    .in('asset_id', input.assetIds)
    .in('storage_path', input.storagePaths)
    .order('version_number', { ascending: true });
  if (error) {
    console.error('[photo project] version lookup failed', error);
    return failure('failed');
  }
  const rows = (data ?? []) as {
    id: string;
    asset_id: string;
    bucket: string;
    storage_path: string;
  }[];
  return {
    ok: true,
    value: rows.map((row) => ({
      id: row.id,
      assetId: row.asset_id,
      bucket: row.bucket,
      storagePath: row.storage_path,
    })),
  };
}

/** Opens the asset's project, creating it from the exact version named when there is none. */
export async function createPhotoProject(
  context: PhotoStoreContext,
  input: CreatePhotoInput,
): Promise<PhotoResult<string>> {
  const existing = await resolvePhotoProject(context, input);
  if (!existing.ok) return existing;
  if (existing.value) return { ok: true, value: existing.value };

  const { data: asset, error } = await mediaSchema(context.client)
    .from('assets')
    .select('title, file_name')
    .eq('id', input.assetId)
    .eq('brand_id', input.brandId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) {
    console.error('[photo project] asset lookup failed', error);
    return failure('failed');
  }
  if (!asset) return failure('not_found');
  const { title, file_name: fileName } = asset as { title: string | null; file_name: string };

  const versions = await readVersions(context.client, {
    brandId: input.brandId,
    assetIds: [input.assetId],
    storagePaths: [input.storagePath],
  });
  if (!versions.ok) return versions;
  const pinned = versions.value.some(
    (version) => version.id === input.versionId && version.bucket === input.bucket,
  );
  if (!pinned) return failure('missing_source', [fileName]);

  const name = title?.trim() || fileName.replace(/\.[^.]+$/, '') || fileName;
  const created = await writeWorkflow(context, {
    action: 'create',
    brandProfileId: input.brandId,
    name,
    edges: [],
    ...newPhotoWorkflow({ ...input, name }),
  });
  if (!created.ok) return created;

  // Two people can open the same photo at once and each create a row. Both then ask again and
  // land on the older one, so they edit one project instead of two.
  const settled = await resolvePhotoProject(context, input);
  return { ok: true, value: (settled.ok && settled.value) || created.value.projectId };
}

export async function loadPhotoProject(
  { client }: PhotoStoreContext,
  input: { brandId: string; projectId: string },
): Promise<PhotoResult<PhotoProject>> {
  const read = await readRow(client, input);
  return read.ok ? { ok: true, value: read.value.project } : read;
}

/**
 * Saves the document, or refuses it whole: a layer with no stored version behind it would reopen
 * as a hole, so one such layer blocks the save and is named.
 */
export async function savePhotoProject(
  context: PhotoStoreContext,
  input: SavePhotoInput,
): Promise<PhotoResult<PhotoProject>> {
  let document = input.document;
  if (document) {
    const { layers } = document;
    const versions = await readVersions(context.client, {
      brandId: input.brandId,
      assetIds: [...new Set(layers.flatMap((layer) => layer.sourceAssetId ?? []))],
      storagePaths: [...new Set(layers.flatMap((layer) => layer.sourceStoragePath ?? []))],
    });
    if (!versions.ok) return versions;
    const pinned = pinLayers(layers, versions.value);
    if (pinned.missing.length > 0) return failure('missing_source', pinned.missing);
    document = { ...document, layers: pinned.layers };
  }

  const read = await readRow(context.client, input);
  if (!read.ok) return read;
  const change = { document, output: input.output };
  if (read.value.project.updatedAt === input.expectedUpdatedAt) {
    const saved = await writeWorkflow(context, {
      action: 'update',
      brandProfileId: input.brandId,
      workflowId: input.projectId,
      expectedUpdatedAt: input.expectedUpdatedAt,
      ...updatedPhotoWorkflow(read.value.row, change),
    });
    if (saved.ok || saved.code !== 'conflict') return saved;
  }

  // A save whose reply was lost comes back as a conflict with itself. When the row already holds
  // exactly this change, it landed.
  const latest = await readRow(context.client, input);
  if (!latest.ok) return latest;
  const { project } = latest.value;
  const landed =
    (!document || sameContent(project.document, document)) &&
    (!input.output || sameContent(project.output, input.output));
  return landed ? { ok: true, value: project } : failure('conflict');
}
