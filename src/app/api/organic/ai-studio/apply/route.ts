import {
  attachOrganicCanvasCreativeResponseSchema,
  type StoredOrganicCreative,
} from '@continuum/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { ApiError } from '@/lib/api/errors';
import { httpServer } from '@/lib/api/http.server';
import { claimsIdentityOf } from '@/lib/auth/claims';
import { getCreativeAssetsBucket, resolveStoragePath } from '@/lib/creative-assets/config';
import {
  plannerAiStudioApplyRequestSchema,
  plannerAiStudioApplyResponseSchema,
} from '@/lib/organic/ai-studio-bridge';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const SOURCE_TIMEOUT_MS = 15_000;

function resolveAssetMimeType(kind: 'image' | 'video', provided?: string | null): string {
  const normalized = typeof provided === 'string' ? provided.trim().toLowerCase() : '';
  if (normalized.length > 0) return normalized;
  return kind === 'video' ? 'video/mp4' : 'image/png';
}

function resolveFileExtension(mimeType: string, kind: 'image' | 'video'): string {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('gif')) return 'gif';
  if (mimeType.includes('mp4')) return 'mp4';
  if (mimeType.includes('webm')) return 'webm';
  return kind === 'video' ? 'mp4' : 'png';
}

function decodeBase64ToBytes(value: string): Buffer {
  const normalized = value.replace(/\s+/g, '');
  return Buffer.from(normalized, 'base64');
}

function assertAssetSize(bytes: Uint8Array, kind: 'image' | 'video'): void {
  const limit = kind === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (bytes.byteLength === 0 || bytes.byteLength > limit) {
    throw new Error(
      `${kind} asset is empty or exceeds the ${Math.round(limit / 1024 / 1024)} MB limit.`,
    );
  }
}

function decodeBoundedBase64(value: string, kind: 'image' | 'video'): Buffer {
  const limit = kind === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (value.length > Math.ceil(limit / 3) * 4 + 4)
    throw new Error('Source asset exceeds size limit.');
  const bytes = decodeBase64ToBytes(value);
  assertAssetSize(bytes, kind);
  return bytes;
}

function isAllowedStorageUrl(rawUrl: string, brandId: string): boolean {
  try {
    const url = new URL(rawUrl);
    const storageUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    const storagePath = decodeURIComponent(url.pathname);
    const sourceBrand =
      /^\/storage\/v1\/object\/(sign|public|authenticated)\/[^/]+\/([^/]+)\//.exec(
        storagePath,
      )?.[2];
    return (
      (url.protocol === 'https:' ||
        (storageUrl.hostname === '127.0.0.1' && url.protocol === 'http:')) &&
      url.origin === storageUrl.origin &&
      sourceBrand === brandId
    );
  } catch {
    return false;
  }
}

async function readBoundedResponse(response: Response, kind: 'image' | 'video'): Promise<Buffer> {
  const limit = kind === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit)
    throw new Error('Source asset exceeds size limit.');
  if (!response.body) throw new Error('Source asset has no body.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error('Source asset exceeds size limit.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const bytes = Buffer.concat(chunks, total);
  assertAssetSize(bytes, kind);
  return bytes;
}

function extractDataUrlParts(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1],
    base64: match[2],
  };
}

async function resolveSourceBytes(input: {
  kind: 'image' | 'video';
  brandId: string;
  sourceUrl?: string;
  sourceDataUrl?: string;
  sourceBase64?: string;
  mimeType?: string;
}) {
  if (input.sourceDataUrl) {
    const parsed = extractDataUrlParts(input.sourceDataUrl);
    if (!parsed) {
      throw new Error('Invalid data URL received for apply asset.');
    }
    const bytes = decodeBoundedBase64(parsed.base64, input.kind);
    return {
      bytes,
      mimeType: resolveAssetMimeType(input.kind, parsed.mimeType),
    };
  }

  if (input.sourceBase64) {
    const bytes = decodeBoundedBase64(input.sourceBase64, input.kind);
    return {
      bytes,
      mimeType: resolveAssetMimeType(input.kind, input.mimeType),
    };
  }

  if (input.sourceUrl) {
    if (!isAllowedStorageUrl(input.sourceUrl, input.brandId))
      throw new Error('Source URL must be a project storage object.');
    const upstream = await fetch(input.sourceUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
    });
    if (upstream.status >= 300 && upstream.status < 400)
      throw new Error('Source asset redirects are not allowed.');
    if (!upstream.ok) {
      throw new Error(`Failed to fetch source asset URL (${upstream.status}).`);
    }
    const upstreamMime = upstream.headers.get('content-type');
    const mimeType = resolveAssetMimeType(input.kind, upstreamMime ?? input.mimeType);
    if (!mimeType.startsWith(`${input.kind}/`))
      throw new Error('Source asset type does not match the selected media kind.');
    return {
      bytes: await readBoundedResponse(upstream, input.kind),
      mimeType,
    };
  }

  throw new Error('Apply asset is missing source data.');
}

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsedRequest = plannerAiStudioApplyRequestSchema.safeParse(json);
  if (!parsedRequest.success) {
    return NextResponse.json(
      { error: 'Invalid apply payload.', issues: parsedRequest.error.flatten() },
      { status: 400 },
    );
  }

  const payload = parsedRequest.data;
  const supabase = await createSupabaseServerClient();
  const user = await claimsIdentityOf(supabase);

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const { data: hasAccess, error: accessError } = await supabase
    .schema('brand_profiles')
    .rpc('has_brand_access', { brand_id: payload.brandProfileId });

  if (accessError || !hasAccess) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    // The signed-in user's own client: row security already lets a brand member read the draft,
    // and Vercel holds no service key, by design.
    const organic = (supabase as unknown as SupabaseClient).schema('organic');
    const { data: draftRow, error: draftError } = await organic
      .from('organic_calendar_drafts')
      .select('updated_at')
      .eq('id', payload.draftId)
      .eq('brand_id', payload.brandProfileId)
      // A draft in Trash is not editable until it is restored.
      .is('deleted_at', null)
      .single();
    if (draftError || !draftRow)
      throw new Error(`Draft not found for apply: ${draftError?.message ?? 'no row'}`);
    const expectedUpdatedAt = (draftRow as { updated_at: string | null }).updated_at;
    if (!expectedUpdatedAt)
      throw new Error('Draft has no updated_at to compare against; refusing a blind write.');
    if (payload.expectedUpdatedAt !== expectedUpdatedAt) {
      return NextResponse.json(
        {
          error: 'The draft changed while AI Studio was open. Reopen it before applying.',
          code: 'draft_changed',
        },
        { status: 409 },
      );
    }

    const bucket = getCreativeAssetsBucket();
    const timestamp = Date.now();
    const persistedAssets = [];
    const creatives: StoredOrganicCreative[] = [];

    for (let index = 0; index < payload.assets.length; index += 1) {
      const asset = payload.assets[index];
      const source = await resolveSourceBytes({
        kind: asset.kind,
        brandId: payload.brandProfileId,
        sourceUrl: asset.sourceUrl,
        sourceDataUrl: asset.sourceDataUrl,
        sourceBase64: asset.sourceBase64,
        mimeType: asset.mimeType,
      });

      const extension = resolveFileExtension(source.mimeType, asset.kind);
      const roleToken = asset.role.replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
      const fileName = `${timestamp}-${index + 1}-${roleToken}.${extension}`;
      const storagePath = resolveStoragePath(
        payload.brandProfileId,
        `organic-planner/${payload.draftId}`,
        fileName,
      );

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(storagePath, source.bytes, {
          contentType: source.mimeType,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Storage upload failed for ${asset.role}: ${uploadError.message}`);
      }

      const { data: signedData, error: signedError } = await supabase.storage
        .from(bucket)
        .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

      if (signedError || !signedData?.signedUrl) {
        throw new Error(`Signed URL creation failed for ${asset.role}.`);
      }

      persistedAssets.push({
        role: asset.role,
        kind: asset.kind,
        slideIndex: asset.slideIndex,
        storagePath,
        storageUrl: signedData.signedUrl,
        mimeType: source.mimeType,
        width: asset.width,
        height: asset.height,
        generationContext: asset.generationContext,
      });

      creatives.push({
        kind: asset.kind,
        bucket,
        storagePath,
        fileName,
        // The Library stores the bare type; an upstream header can carry parameters.
        mimeType: source.mimeType.split(';')[0].trim(),
        sizeBytes: source.bytes.byteLength,
        ...(asset.width ? { width: asset.width } : {}),
        ...(asset.height ? { height: asset.height } : {}),
      });
    }

    // The Backend registers the stored creative in the Library and writes the draft through
    // the planner's own funnel, which compares `updated_at` again and keeps one mapping.
    await httpServer.request({
      path: `/api/ai-studio/publishing/organic/drafts/${payload.draftId}/stored-creative`,
      method: 'POST',
      body: { brandId: payload.brandProfileId, expectedUpdatedAt, creatives },
      schema: attachOrganicCanvasCreativeResponseSchema,
    });

    const responsePayload = plannerAiStudioApplyResponseSchema.parse({
      schemaVersion: 'planner_ai_apply_v1',
      draftId: payload.draftId,
      brandProfileId: payload.brandProfileId,
      postType: payload.postType,
      platform: payload.platform,
      overwrite: true,
      contentPatch: payload.contentPatch,
      assets: persistedAssets,
      appliedAt: new Date().toISOString(),
    });

    return NextResponse.json(responsePayload, { status: 200 });
  } catch (error) {
    // The funnel's own verdicts are the user's answer, not a 502. 409 means someone else
    // wrote the draft while this apply was in flight — retryable, and the client says so
    // instead of pretending the write landed. 422 means the creative would change what the
    // post is. Anything else is genuinely ours.
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    const message = error instanceof Error ? error.message : 'Failed to persist apply payload.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
