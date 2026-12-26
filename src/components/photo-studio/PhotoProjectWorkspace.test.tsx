import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import * as photoClient from '@/lib/api/photoProjects.client';
import * as downloads from '@/StudioCanvas/utils/downloadAsset';
import * as layerAssets from '@/StudioCanvas/utils/layers/layerAssets';
import { PhotoProjectWorkspace } from './PhotoProjectWorkspace';
import * as photoExport from './photoExport';
import type { PhotoProject } from './photoProject';
import { BRAND, PROJECT, photoProject, renderPhotoUi } from './photoTestSupport.testing';

const OUTPUT = {
  assetId: '44444444-4444-4444-8444-444444444444',
  versionId: '55555555-5555-4555-8555-555555555555',
  bucket: 'media-library',
  storagePath: 'brand/out.png',
};

// The real Layer Editor runs here; only the network, the pixels and the download are stood in.
const load = spyOn(photoClient, 'loadPhotoProject');
const save = spyOn(photoClient, 'savePhotoProject');
const draw = spyOn(photoExport, 'renderPhoto');
const encode = spyOn(photoExport, 'encodePhoto');
const file = spyOn(photoExport, 'savePhotoToLibrary');
const download = spyOn(downloads, 'downloadBlobAsset');
const sign = spyOn(layerAssets, 'signLayerAsset');
const spies = [load, save, draw, encode, file, download, sign];

let stored: PhotoProject;

beforeEach(() => {
  for (const spy of spies) spy.mockReset();
  stored = photoProject();
  load.mockImplementation(async () => stored);
  save.mockImplementation(async ({ document, output }) => {
    stored = {
      ...stored,
      updatedAt: `${stored.updatedAt}+`,
      ...(document ? { document } : {}),
      ...(output ? { output } : {}),
    };
    return stored;
  });
  draw.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  encode.mockImplementation(async (_png, format) => new Blob(['x'], { type: `image/${format}` }));
  file.mockResolvedValue(OUTPUT);
  download.mockReturnValue(true);
  sign.mockResolvedValue('blob:hero');
});

afterEach(cleanup);

const open = () => renderPhotoUi(<PhotoProjectWorkspace projectId={PROJECT} brandId={BRAND} />);

async function openEditor() {
  const view = open();
  await view.findByText('Layer Editor');
  return view;
}

async function closeEditor(view: ReturnType<typeof open>) {
  fireEvent.click(view.getByRole('button', { name: 'Close' }));
  // A boolean, because Bun prints a failed element assertion by walking the whole DOM graph.
  await waitFor(() => expect(view.queryByText('Layer Editor') === null).toBe(true));
}

const hideLayer = (view: ReturnType<typeof open>) =>
  fireEvent.click(view.getByRole('button', { name: 'Hide hero' }));

describe('PhotoProjectWorkspace', () => {
  it('saves an edit made in the Layer Editor and shows it again on reopen', async () => {
    const view = await openEditor();
    hideLayer(view);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toMatchObject({
      projectId: PROJECT,
      expectedUpdatedAt: photoProject().updatedAt,
    });
    expect(save.mock.calls[0][0].document?.layers[0].visible).toBe(false);
    cleanup();

    const again = await openEditor();
    expect(again.getByRole('button', { name: 'Show hero' })).toBeTruthy();
  });

  it('downloads the format that was chosen', async () => {
    const view = await openEditor();
    await closeEditor(view);
    fireEvent.click(view.getByRole('button', { name: 'WebP' }));
    await waitFor(() =>
      expect(view.getByRole('button', { name: 'Download' }).hasAttribute('disabled')).toBe(false),
    );
    fireEvent.click(view.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(download.mock.calls[0][0].data.type).toBe('image/webp');
  });

  it('links to the Library asset once the export is filed and recorded', async () => {
    const view = await openEditor();
    await closeEditor(view);
    await waitFor(() =>
      expect(view.getByRole('button', { name: 'Save to Library' }).hasAttribute('disabled')).toBe(
        false,
      ),
    );
    fireEvent.click(view.getByRole('button', { name: 'Save to Library' }));
    const link = await view.findByRole('link', { name: 'Open in Library' });
    expect(link.getAttribute('href')).toContain(`/library?assetId=${OUTPUT.assetId}`);
    await waitFor(() => expect(stored.output).toEqual(OUTPUT));
  });

  it('closes the editor on a conflict and saves over it only when asked', async () => {
    save.mockRejectedValueOnce(new photoClient.PhotoProjectError('conflict'));
    const view = await openEditor();
    hideLayer(view);
    fireEvent.click(await view.findByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1][0].document?.layers[0].visible).toBe(false);
    await waitFor(() =>
      expect(view.queryByRole('button', { name: 'Keep mine' }) === null).toBe(true),
    );
  });

  it('names the layer when a save is refused for having no stored source', async () => {
    save.mockRejectedValueOnce(new photoClient.PhotoProjectError('missing_source', ['Logo']));
    const view = await openEditor();
    hideLayer(view);
    expect(await view.findByText(/No stored Library version was found for: Logo/)).toBeTruthy();
  });

  it('says so when the project can not be opened', async () => {
    load.mockRejectedValue(new photoClient.PhotoProjectError('not_found'));
    const view = open();
    expect(await view.findByText('This photo project is not available.')).toBeTruthy();
  });
});
