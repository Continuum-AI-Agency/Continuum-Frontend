import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

mock.module('@/lib/api/sseHeaders', () => ({
  authedSseHeaders: async () => ({ 'Content-Type': 'application/json' }),
}));

import { enrichPrompt, generateImage, omniEditTurn } from './nodeAssist';

const realFetch = globalThis.fetch;
let requested: Array<{ url: string; body: unknown }> = [];

/** The Backend's SSE answer, one `event:` block per entry. */
function stream(events: Array<[string, unknown]>, status = 200): void {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    requested.push({ url: String(url), body: JSON.parse(String(init.body)) });
    const text = events
      .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      .join('');
    return new Response(text, { status });
  }) as typeof fetch;
}

beforeEach(() => {
  requested = [];
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('enrichPrompt', () => {
  it('streams the rewritten prompt as it grows and returns the whole text', async () => {
    stream([
      ['text', { delta: 'A copper ' }],
      ['text', { delta: 'espresso machine' }],
      ['complete', {}],
    ]);
    const seen: string[] = [];
    const result = await enrichPrompt({ prompt: 'coffee', brandId: 'b1' }, (text) =>
      seen.push(text),
    );
    expect(result).toEqual({ ok: true, text: 'A copper espresso machine' });
    expect(seen).toEqual(['A copper ', 'A copper espresso machine']);
    expect(requested[0]?.url).toContain('/api/ai-studio/enrich');
  });

  it('names the Backend error instead of returning an empty prompt', async () => {
    stream([['error', { message: 'model overloaded' }]]);
    const result = await enrichPrompt({ prompt: 'coffee', brandId: 'b1' }, () => undefined);
    expect(result).toMatchObject({ ok: false, error: 'model overloaded' });
  });
});

describe('generateImage', () => {
  it('returns the stored image URL and its Library asset', async () => {
    stream([
      ['image', { signed_url: 'https://storage/plate.png', mime_type: 'image/png' }],
      ['complete', { asset_id: 'asset-1' }],
    ]);
    const result = await generateImage({ prompt: 'plate', medium: 'image' } as never);
    expect(result).toEqual({
      ok: true,
      url: 'https://storage/plate.png',
      mimeType: 'image/png',
      assetId: 'asset-1',
    });
    expect(requested[0]?.url).toContain('/ai-studio/generate');
  });

  it('keeps the final image, never a thought sketch', async () => {
    stream([
      ['image', { signed_url: 'https://storage/sketch.png', thought: true }],
      ['image', { base64: 'AAAA', mime_type: 'image/jpeg' }],
    ]);
    const result = await generateImage({ prompt: 'plate', medium: 'image' } as never);
    expect(result).toMatchObject({ ok: true, url: 'data:image/jpeg;base64,AAAA' });
  });

  it('fails when nothing came back', async () => {
    stream([['complete', {}]]);
    const result = await generateImage({ prompt: 'plate', medium: 'image' } as never);
    expect(result.ok).toBe(false);
  });
});

describe('omniEditTurn', () => {
  it('returns the edited clip and the interaction that threads the next edit', async () => {
    stream([
      ['interaction', { interactionId: 'int-2' }],
      [
        'video',
        { signedUrl: 'https://storage/clip.mp4', storagePath: 'b1/clip.mp4', bucket: 'media' },
      ],
    ]);
    const result = await omniEditTurn({
      brandId: 'b1',
      turn: 'edit',
      prompt: 'warmer light',
      previousInteractionId: 'int-1',
    } as never);
    expect(result).toEqual({
      ok: true,
      interactionId: 'int-2',
      video: { url: 'https://storage/clip.mp4', storagePath: 'b1/clip.mp4', bucket: 'media' },
    });
  });
});
