import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { DesignImportResponse, MediaAsset } from '@continuum/contracts';
import {
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';

let role: string | null | undefined = 'operator';
const pushed: string[] = [];
const importDesign = mock(
  async (_brandId: string, _assetId: string): Promise<DesignImportResponse> => ({
    assetId: 'template-asset',
    parseState: 'pending',
    status: 'created',
  }),
);
const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...navigation,
  useRouter: () => ({ push: (href: string) => pushed.push(href) }),
}));
const roles = await import('@/lib/library/useBrandRole');
mock.module('@/lib/library/useBrandRole', () => ({ ...roles, useBrandRole: () => role }));
const sources = { ...(await import('@/lib/library/templateSources')) };
mock.module('@/lib/library/templateSources', () => ({
  ...sources,
  importDesignTemplate: importDesign,
}));

const { MakeTemplateButton } = await import('./MakeTemplateButton');

const BRAND = '00000000-0000-4000-8000-0000000000b1';
const design = (fileName: string) =>
  ({ id: 'design-asset', brandId: BRAND, kind: 'file', fileName }) as unknown as MediaAsset;

beforeEach(() => {
  role = 'operator';
  pushed.length = 0;
  importDesign.mockClear();
});
afterEach(cleanup);

describe('MakeTemplateButton', () => {
  it('imports a Library design file only on click, then opens the template', async () => {
    const view = render(<MakeTemplateButton brandId={BRAND} asset={design('poster.psd')} />);
    expect(importDesign).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: /Make a template/ }));
    await waitFor(() => expect(pushed.at(-1)).toContain('/forge?template=template-asset'));
    expect(importDesign.mock.calls).toEqual([[BRAND, 'design-asset']]);
  });

  it('stays usable and does not navigate when the import fails', async () => {
    importDesign.mockRejectedValueOnce(new Error('Could not contact Forge. Try again.'));
    const view = render(<MakeTemplateButton brandId={BRAND} asset={design('art.ai')} />);
    const button = view.getByRole('button', { name: /Make a template/ });
    fireEvent.click(button);
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    expect(pushed).toEqual([]);
  });

  it('is absent for files the import cannot read and for viewers', () => {
    expect(
      render(<MakeTemplateButton brandId={BRAND} asset={design('photo.png')} />).container
        .innerHTML,
    ).toBe('');
    role = 'viewer';
    expect(
      render(<MakeTemplateButton brandId={BRAND} asset={design('poster.psd')} />).container
        .innerHTML,
    ).toBe('');
  });
});
