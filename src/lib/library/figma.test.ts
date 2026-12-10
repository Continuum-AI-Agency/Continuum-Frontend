import { afterEach, describe, expect, it, mock } from 'bun:test';

import { importFigmaPaste, isFigmaClipboard, listFigmaFolders } from './figma';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('Figma Library client', () => {
  it('calls the backend directly with a user JWT and canonical query', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com';
    let requestedUrl = '';
    let requestedInit: RequestInit | undefined;
    globalThis.fetch = mock(async (url, init) => {
      requestedUrl = String(url);
      requestedInit = init;
      return Response.json({
        folders: [{ id: 'folder-1', name: 'Campaign', parentFolderId: null }],
      });
    }) as typeof fetch;

    const folders = await listFigmaFolders(
      '11111111-1111-4111-8111-111111111111',
      { teamId: 'team 1' },
      async () => 'user-jwt',
    );
    expect(folders).toEqual([{ id: 'folder-1', name: 'Campaign', parentFolderId: null }]);
    expect(requestedUrl).toBe(
      'https://api.example.com/integrations/figma/folders?brandId=11111111-1111-4111-8111-111111111111&teamId=team+1',
    );
    expect((requestedInit?.headers as Record<string, string>).Authorization).toBe(
      'Bearer user-jwt',
    );
  });

  it('sends a Figma clipboard paste as-is and reads back one template per pasted layer', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com';
    const html = '<span data-buffer="<!--(figma)ZmlnLWtpd2k=(/figma)-->"></span>';
    let requestedUrl = '';
    let requestedBody: unknown;
    globalThis.fetch = mock(async (url, init) => {
      requestedUrl = String(url);
      requestedBody = JSON.parse(String(init?.body));
      return Response.json({
        templates: [{ assetId: 'asset-1', parseState: 'pending', status: 'created' }],
      });
    }) as typeof fetch;

    expect(isFigmaClipboard(html)).toBe(true);
    expect(isFigmaClipboard('<p>Copied from a doc</p>')).toBe(false);
    const templates = await importFigmaPaste(
      '11111111-1111-4111-8111-111111111111',
      html,
      async () => 'user-jwt',
    );
    expect(requestedUrl).toBe('https://api.example.com/integrations/figma/paste');
    expect(requestedBody).toEqual({ brandId: '11111111-1111-4111-8111-111111111111', html });
    expect(templates).toEqual([{ assetId: 'asset-1', parseState: 'pending', status: 'created' }]);
  });
});
