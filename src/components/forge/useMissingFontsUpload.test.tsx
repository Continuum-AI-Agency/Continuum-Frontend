/**
 * «Subir fuentes» where a render was refused (cq B61): the upload is scoped to the template being
 * rendered, what landed is said, the render is asked again only when something landed, and a role
 * refused by a Backend without the render's own upload gets one sentence instead of one per file.
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';

type Upload = { stored: string[]; refused: string[]; forbidden?: boolean };
const uploadMock = mock(
  async (
    _brandId: string,
    _files: readonly File[],
    _render?: { templateKey: string; bindingId?: string | null },
  ): Promise<Upload> => ({
    stored: [],
    refused: [],
  }),
);
mock.module('@/lib/library/templateSources', () => ({ uploadTemplateFontFiles: uploadMock }));
const said: Array<{ tone: string; title: string }> = [];
mock.module('@/components/ui/toast-imperative', () => ({
  toast: {
    success: (title: string) => said.push({ tone: 'success', title }),
    error: (title: string) => said.push({ tone: 'error', title }),
  },
}));

import { act, renderHook } from '@/components/library/__tests__/renderWithCreativeI18n';
import { useMissingFontsUpload } from './useMissingFontsUpload';

const BRAND = '22222222-2222-4222-8222-222222222222';
const FACE = new File([new Uint8Array([0, 1, 0, 0])], 'acme.ttf', { type: 'font/ttf' });

beforeEach(() => {
  uploadMock.mockReset();
  said.length = 0;
});
afterEach(() => {
  said.length = 0;
});

function setup(
  brandId: string | null = BRAND,
  render: { templateKey: string; bindingId?: string | null } | null = null,
) {
  const onStored = mock(() => undefined);
  const { result } = renderHook(() => useMissingFontsUpload(brandId, onStored, render));
  return { result, onStored };
}

describe('useMissingFontsUpload', () => {
  test('stored faces are said and the render is asked again', async () => {
    uploadMock.mockImplementation(async () => ({ stored: ['AcmeDisplay-Bold'], refused: [] }));
    const { result, onStored } = setup();
    await act(() => result.current.upload([FACE]));
    expect(uploadMock).toHaveBeenCalledWith(BRAND, [FACE], undefined);
    expect(said).toEqual([{ tone: 'success', title: 'Fonts added: AcmeDisplay-Bold' }]);
    expect(onStored).toHaveBeenCalledTimes(1);
    expect(result.current.uploading).toBe(false);
  });

  test('from a render, the upload is scoped to the template being rendered', async () => {
    uploadMock.mockImplementation(async () => ({ stored: ['AcmeDisplay-Bold'], refused: [] }));
    const { result } = setup(BRAND, { templateKey: '331', bindingId: null });
    await act(() => result.current.upload([FACE]));
    expect(uploadMock).toHaveBeenCalledWith(BRAND, [FACE], { templateKey: '331', bindingId: null });
  });

  test('a refused file is said with its reason, and nothing is asked again', async () => {
    uploadMock.mockImplementation(async () => ({
      stored: [],
      refused: ['notes.txt (not a TrueType or OpenType font)'],
    }));
    const { result, onStored } = setup();
    await act(() => result.current.upload([FACE]));
    expect(said).toEqual([
      { tone: 'error', title: 'Fonts not added: notes.txt (not a TrueType or OpenType font)' },
    ]);
    expect(onStored).not.toHaveBeenCalled();
  });

  test('a role refused by an older Backend gets one sentence about the role', async () => {
    uploadMock.mockImplementation(async () => ({
      stored: [],
      refused: [
        'acme.ttf (Brand edit access required)',
        'acme-italic.ttf (Brand edit access required)',
      ],
      forbidden: true,
    }));
    const { result, onStored } = setup();
    await act(() => result.current.upload([FACE, FACE]));
    expect(said).toEqual([
      {
        tone: 'error',
        title:
          'Your role can’t upload fonts yet. Ask a brand owner or admin to upload them, or accept the replacement.',
      },
    ]);
    expect(onStored).not.toHaveBeenCalled();
  });

  test('a failed upload is said, and the button comes back', async () => {
    uploadMock.mockImplementation(async () => {
      throw new Error('Network down');
    });
    const { result } = setup();
    await act(() => result.current.upload([FACE]));
    expect(said).toEqual([{ tone: 'error', title: 'Network down' }]);
    expect(result.current.uploading).toBe(false);
  });

  test('no brand or no files: nothing is sent', async () => {
    const { result } = setup(null);
    await act(() => result.current.upload([FACE]));
    const withBrand = setup();
    await act(() => withBrand.result.current.upload([]));
    expect(uploadMock).not.toHaveBeenCalled();
  });
});
