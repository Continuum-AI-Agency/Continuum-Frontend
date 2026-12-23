import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import type { MediaAsset } from '@continuum/contracts';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import * as actions from '@/app/[locale]/(post-auth)/studio/photo/actions';
import * as navigation from '@/i18n/navigation';
import * as compositor from '@/StudioCanvas/utils/layers/compositeLayers';
import * as layerAssets from '@/StudioCanvas/utils/layers/layerAssets';
import { EditTimelineButton } from '../library/editor/EditTimelineButton';
import {
  ASSET,
  BRAND,
  imageAsset,
  PATH,
  PROJECT,
  renderPhotoUi,
  VERSION,
} from './photoTestSupport.testing';

const push = mock((_href: string) => undefined);
const router = spyOn(navigation, 'useRouter').mockReturnValue({ push } as unknown as ReturnType<
  typeof navigation.useRouter
>);
const resolve = spyOn(actions, 'resolvePhotoProjectAction');
const create = spyOn(actions, 'createPhotoProjectAction');
const sign = spyOn(layerAssets, 'signLayerAsset').mockResolvedValue('https://example.test/hero');
const measure = spyOn(compositor, 'measureSource').mockResolvedValue({ width: 800, height: 1200 });

afterEach(() => {
  cleanup();
  for (const spy of [push, resolve, create]) spy.mockClear();
});

const show = (asset: MediaAsset) =>
  renderPhotoUi(<EditTimelineButton brandId={BRAND} asset={asset} />);

describe('Library photo entry', () => {
  it('starts a project pinned to the current version, at the size the browser draws', async () => {
    resolve.mockResolvedValue({ ok: true, value: null });
    create.mockResolvedValue({ ok: true, value: PROJECT });
    // The stored size is the one before the camera's rotation.
    const view = show({ ...imageAsset, width: 1200, height: 800 });
    fireEvent.click(view.getByRole('button', { name: 'Edit photo' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/studio/photo/${PROJECT}`));
    expect(create.mock.calls[0][0]).toEqual({
      brandId: BRAND,
      assetId: ASSET,
      versionId: VERSION,
      bucket: 'media-library',
      storagePath: PATH,
      width: 800,
      height: 1200,
    });
  });

  it('reopens an existing project without creating one', async () => {
    resolve.mockResolvedValue({ ok: true, value: PROJECT });
    const view = show(imageAsset);
    fireEvent.click(view.getByRole('button', { name: 'Edit photo' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/studio/photo/${PROJECT}`));
    expect(create).not.toHaveBeenCalled();
  });

  it('creates nothing for an asset with no stored version', async () => {
    resolve.mockResolvedValue({ ok: true, value: null });
    const view = show({ ...imageAsset, headVersionId: null });
    fireEvent.click(view.getByRole('button', { name: 'Edit photo' }));
    expect(await view.findByText(/No stored Library version was found for: hero.png/)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the video entries, and offers photo editing on images only', () => {
    const image = show(imageAsset);
    expect(image.getByRole('button', { name: 'Edit in timeline' })).toBeTruthy();
    expect(image.getByRole('link', { name: 'New edit' })).toBeTruthy();
    cleanup();
    const video = show({ ...imageAsset, kind: 'video', mimeType: 'video/mp4', fileName: 'a.mp4' });
    expect(video.getByRole('button', { name: 'Edit video' })).toBeTruthy();
    expect(video.queryByRole('button', { name: 'Edit photo' })).toBeNull();
  });
});
