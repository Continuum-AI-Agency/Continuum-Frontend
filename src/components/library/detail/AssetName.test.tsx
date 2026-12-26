import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { MediaAsset } from '@continuum/contracts';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';

let canEdit = true;
const access = await import('@/lib/library/useBrandRole');
mock.module('@/lib/library/useBrandRole', () => ({
  ...access,
  useLibraryAccess: () => ({ brandRole: 'owner', collectionRole: null, canEdit }),
}));
const operations = await import('@/lib/library/creativeOperations');
const renameMock = mock(async (_client: unknown, input: { name: string; assetId: string }) => ({
  assetId: input.assetId,
  title: input.name,
  fileName: `${input.name}.jpg`,
}));
mock.module('@/lib/library/creativeOperations', () => ({
  ...operations,
  renameAssetOperation: renameMock,
}));
const supabaseClient = await import('@/lib/supabase/client');
mock.module('@/lib/supabase/client', () => ({
  ...supabaseClient,
  createSupabaseBrowserClient: () => ({}),
}));

import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { AssetName } from './AssetName';

const asset = {
  id: 'asset-1',
  brandId: 'brand-1',
  title: 'Hero shot',
  fileName: 'hero.jpg',
} as MediaAsset;

const onRenamed = mock();
const onOpenChange = mock();
const mount = () =>
  render(
    <ToastProvider>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <AssetName asset={asset} onRenamed={onRenamed} />
        </DialogContent>
      </Dialog>
    </ToastProvider>,
  );
const edit = (value: string) => {
  fireEvent.click(screen.getByTestId('asset-rename'));
  const input = screen.getByTestId('asset-rename-input');
  fireEvent.change(input, { target: { value } });
  return input;
};

beforeEach(() => {
  canEdit = true;
  renameMock.mockClear();
  onRenamed.mockClear();
  onOpenChange.mockClear();
});
afterEach(cleanup);

describe('AssetName', () => {
  it('saves the new name once on Enter', async () => {
    mount();
    const input = edit('  Vitrina de verano ');
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);

    await waitFor(() => expect(onRenamed).toHaveBeenCalledTimes(1));
    expect(renameMock).toHaveBeenCalledTimes(1);
    expect(renameMock.mock.calls[0]?.[1]).toEqual({
      brandId: 'brand-1',
      assetId: 'asset-1',
      name: 'Vitrina de verano',
    } as never);
  });

  it('Escape keeps the old name and the dialog', async () => {
    mount();
    fireEvent.keyDown(edit('Otra cosa'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByTestId('asset-rename-input')).toBeNull());
    expect(renameMock).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('a refused rename says so and keeps what was typed', async () => {
    renameMock.mockImplementationOnce(async () => {
      throw new Error('forbidden');
    });
    mount();
    fireEvent.keyDown(edit('Nuevo nombre'), { key: 'Enter' });

    await waitFor(() => expect(screen.getByText("Couldn't rename the file")).toBeDefined());
    expect((screen.getByTestId('asset-rename-input') as HTMLInputElement).value).toBe(
      'Nuevo nombre',
    );
    expect(onRenamed).not.toHaveBeenCalled();
  });

  it('a viewer gets the name without the pencil', () => {
    canEdit = false;
    mount();
    expect(screen.queryByTestId('asset-rename')).toBeNull();
    expect(screen.getByText('Hero shot')).toBeDefined();
  });
});
