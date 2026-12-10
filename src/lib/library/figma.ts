import {
  type FigmaFile,
  type FigmaFolder,
  type FigmaFrame,
  type FigmaImportedAsset,
  figmaFilesResponseSchema,
  figmaFoldersResponseSchema,
  figmaFramesResponseSchema,
  type ImportFigmaPasteResponse,
  importFigmaFramesRequestSchema,
  importFigmaFramesResponseSchema,
  importFigmaPasteRequestSchema,
  importFigmaPasteResponseSchema,
} from '@continuum/contracts';

import { getApiUrl } from '@/lib/api/config';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

async function userJwt(): Promise<string> {
  const { data, error } = await createSupabaseBrowserClient().auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error(error?.message ?? 'unauthenticated');
  }
  return data.session.access_token;
}

async function requestJson(
  path: string,
  init: RequestInit = {},
  tokenResolver: () => Promise<string> = userJwt,
): Promise<unknown> {
  const token = await tokenResolver();
  const response = await fetch(getApiUrl(`/integrations/figma${path}`), {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code =
      payload && typeof payload === 'object' && 'error' in payload
        ? String(payload.error)
        : `http_${response.status}`;
    throw new Error(code);
  }
  return payload;
}

export async function beginFigmaConnection(input: {
  brandId: string;
  callbackUrl: string;
}): Promise<string> {
  const query = new URLSearchParams({
    brand_id: input.brandId,
    callback_url: input.callbackUrl,
    return_to: '/library',
  });
  const payload = await requestJson(`/sync?${query}`);
  if (!payload || typeof payload !== 'object' || !('url' in payload)) {
    throw new Error('invalid_provider_response');
  }
  return String(payload.url);
}

/** A team's top-level folders, or a folder's direct subfolders. */
export async function listFigmaFolders(
  brandId: string,
  parent: { teamId: string } | { folderId: string },
  tokenResolver?: () => Promise<string>,
): Promise<FigmaFolder[]> {
  const query = new URLSearchParams({ brandId, ...parent });
  return figmaFoldersResponseSchema.parse(await requestJson(`/folders?${query}`, {}, tokenResolver))
    .folders;
}

export async function listFigmaFiles(brandId: string, folderId: string): Promise<FigmaFile[]> {
  const query = new URLSearchParams({ brandId, folderId });
  return figmaFilesResponseSchema.parse(await requestJson(`/files?${query}`)).files;
}

export async function listFigmaFrames(
  brandId: string,
  fileKey: string,
): Promise<{ fileName: string; modifiedAt: string | null; frames: FigmaFrame[] }> {
  const query = new URLSearchParams({ brandId, fileKey });
  return figmaFramesResponseSchema.parse(await requestJson(`/frames?${query}`));
}

export async function importFigmaFrames(input: {
  brandId: string;
  fileKey: string;
  nodeIds: string[];
  scale?: number;
}): Promise<FigmaImportedAsset[]> {
  const body = importFigmaFramesRequestSchema.parse(input);
  return importFigmaFramesResponseSchema.parse(
    await requestJson('/import', { method: 'POST', body: JSON.stringify(body) }),
  ).assets;
}

/** Copying in Figma puts the layers themselves on the clipboard, between `(figma)` markers. */
export const isFigmaClipboard = (html: string): boolean => html.includes('(figma)');

/** A Figma copy, pasted: one editable template per top-level layer, no Figma connection needed. */
export async function importFigmaPaste(
  brandId: string,
  html: string,
  tokenResolver?: () => Promise<string>,
): Promise<ImportFigmaPasteResponse['templates']> {
  const body = importFigmaPasteRequestSchema.parse({ brandId, html });
  return importFigmaPasteResponseSchema.parse(
    await requestJson('/paste', { method: 'POST', body: JSON.stringify(body) }, tokenResolver),
  ).templates;
}
