import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attachStoredOrganicCreativeRequestSchema } from '@continuum/contracts';

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: (...args: unknown[]) =>
    (
      globalThis as { __testCreateSupabaseServerClient?: (...params: unknown[]) => unknown }
    ).__testCreateSupabaseServerClient?.(...args),
}));

type FunnelCall = { path: string; method?: string; body?: unknown };
const funnelCalls: FunnelCall[] = [];
let funnelError: unknown = null;

// The durable write is no longer this route's own UPDATE — it goes through the Backend's
// planner funnel, so what this suite verifies is the REQUEST that funnel receives.
mock.module('@/lib/api/http.server', () => ({
  httpServer: {
    request: async (options: FunnelCall) => {
      funnelCalls.push(options);
      if (funnelError) throw funnelError;
      return {
        draftId: '44444444-4444-4444-8444-444444444444',
        format: 'image',
        updatedAt: '2026-09-09T12:00:00.000Z',
      };
    },
  },
  request: async () => undefined,
}));

import { ApiError } from '@/lib/api/errors';
import { POST } from './route';

const BRAND_ID = '33333333-3333-4333-8333-333333333333';
const DRAFT_UPDATED_AT = '2026-09-09T11:59:00.000Z';

function applyRequest(overrides: Record<string, unknown> = {}): Request {
  return new Request('http://localhost/api/organic/ai-studio/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schemaVersion: 'planner_ai_apply_v1',
      draftId: 'draft-1',
      brandProfileId: BRAND_ID,
      expectedUpdatedAt: DRAFT_UPDATED_AT,
      postType: 'post',
      platform: 'instagram',
      overwrite: true,
      contentPatch: { captionPreview: 'Updated caption' },
      assets: [
        {
          role: 'primary',
          kind: 'image',
          sourceDataUrl:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5M4V8AAAAASUVORK5CYII=',
        },
      ],
      ...overrides,
    }),
  });
}

const uploadMock = mock(async () => ({ error: null }));
const signMock = mock(async () => ({
  data: { signedUrl: 'https://signed.example.com/file.png' },
  error: null,
}));

/** A signed-in brand member. Everything the route reads goes through this one client. */
function seedApplyClient(): void {
  const query = {
    select: () => query,
    eq: () => query,
    is: () => query,
    single: async () => ({ data: { updated_at: DRAFT_UPDATED_AT }, error: null }),
  };
  (
    globalThis as { __testCreateSupabaseServerClient?: (...params: unknown[]) => unknown }
  ).__testCreateSupabaseServerClient = async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: 'user-1' } }, error: null }) },
    schema: () => ({ rpc: async () => ({ data: true, error: null }), from: () => query }),
    storage: { from: () => ({ upload: uploadMock, createSignedUrl: signMock }) },
  });
}

describe('POST /api/organic/ai-studio/apply', () => {
  beforeEach(() => {
    uploadMock.mockClear();
    signMock.mockClear();
    funnelCalls.length = 0;
    funnelError = null;
  });

  afterEach(() => {
    (
      globalThis as {
        __testCreateSupabaseServerClient?: (...params: unknown[]) => unknown;
      }
    ).__testCreateSupabaseServerClient = undefined;
  });

  it('returns 400 for invalid payload', async () => {
    const response = await POST(
      new Request('http://localhost/api/organic/ai-studio/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );

    expect(response.status).toBe(400);
  });

  it('stores the creative and hands its coordinates to the Backend', async () => {
    seedApplyClient();
    const response = await POST(applyRequest());

    expect(response.status).toBe(200);
    expect(uploadMock).toHaveBeenCalledTimes(1);
    const payload = await response.json();
    expect(payload.schemaVersion).toBe('planner_ai_apply_v1');
    expect(payload.assets[0].storageUrl).toBe('https://signed.example.com/file.png');

    // The durable write is the Backend's: it registers the asset and compares updated_at.
    expect(funnelCalls).toHaveLength(1);
    expect(funnelCalls[0]?.path).toBe(
      '/api/ai-studio/publishing/organic/drafts/draft-1/stored-creative',
    );
    const body = attachStoredOrganicCreativeRequestSchema.parse(funnelCalls[0]?.body);
    expect(body).toMatchObject({ brandId: BRAND_ID, expectedUpdatedAt: DRAFT_UPDATED_AT });
    expect(body.creatives).toHaveLength(1);
    expect(body.creatives[0]).toMatchObject({
      kind: 'image',
      mimeType: 'image/png',
      sizeBytes: 68,
    });
    expect(body.creatives[0]?.storagePath).toStartWith(`${BRAND_ID}/organic-planner/draft-1/`);
  });

  // Production had this route down for every client: Vercel holds no service key, by design.
  it('never reaches for the service-role key', () => {
    const source = readFileSync(join(import.meta.dir, 'route.ts'), 'utf8');
    expect(source).not.toContain('@/lib/supabase/admin');
    expect(source).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
  });

  // A concurrent writer beat this apply to the row. That is the whole point of taking a
  // CAS token, and the user has to be told — the old raw UPDATE reported 200 and quietly
  // overwrote whatever had landed in between.
  it('passes the funnel refusal through instead of reporting a write that lost', async () => {
    seedApplyClient();
    funnelError = new ApiError(
      'The planner refused this write (rejected); re-read the draft and try again.',
      409,
      'draft_changed',
    );

    const response = await POST(applyRequest());

    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.code).toBe('draft_changed');
  });

  it('rejects a stale handoff before uploading an asset', async () => {
    seedApplyClient();
    const response = await POST(applyRequest({ expectedUpdatedAt: '2026-09-08T00:00:00.000Z' }));
    expect(response.status).toBe(409);
    expect(funnelCalls).toHaveLength(0);
  });

  it('refuses an arbitrary URL before the server fetches it', async () => {
    seedApplyClient();
    const originalFetch = global.fetch;
    const unsafeFetch = mock(async () => new Response('private'));
    global.fetch = unsafeFetch as unknown as typeof fetch;
    try {
      const response = await POST(
        applyRequest({
          assets: [
            {
              role: 'primary',
              kind: 'image',
              sourceUrl: 'http://169.254.169.254/latest/meta-data',
            },
          ],
        }),
      );
      expect(response.status).toBe(502);
      expect(unsafeFetch).not.toHaveBeenCalled();
      expect(funnelCalls).toHaveLength(0);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('refuses a storage URL from another brand and bounds allowed downloads', async () => {
    seedApplyClient();
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalFetch = global.fetch;
    const sourceFetch = mock(
      async () =>
        new Response('too large', {
          headers: { 'content-type': 'image/png', 'content-length': String(20 * 1024 * 1024 + 1) },
        }),
    );
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://storage.example.test';
    global.fetch = sourceFetch as unknown as typeof fetch;
    try {
      const otherBrand = await POST(
        applyRequest({
          assets: [
            {
              role: 'primary',
              kind: 'image',
              sourceUrl:
                'https://storage.example.test/storage/v1/object/sign/media/other-brand/photo.png?token=x',
            },
          ],
        }),
      );
      expect(otherBrand.status).toBe(502);
      expect(sourceFetch).not.toHaveBeenCalled();

      const oversized = await POST(
        applyRequest({
          assets: [
            {
              role: 'primary',
              kind: 'image',
              sourceUrl: `https://storage.example.test/storage/v1/object/sign/media/${BRAND_ID}/photo.png?token=x`,
            },
          ],
        }),
      );
      expect(oversized.status).toBe(502);
      expect(sourceFetch).toHaveBeenCalledTimes(1);
      expect(funnelCalls).toHaveLength(0);
    } finally {
      global.fetch = originalFetch;
      if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }
  });

  it('reports a format the assets would change as 422, not as success', async () => {
    seedApplyClient();
    funnelError = new ApiError(
      'draft already carries image creative',
      422,
      'draft_format_mismatch',
    );

    const response = await POST(applyRequest());

    expect(response.status).toBe(422);
  });
});
