import { describe, expect, it } from 'bun:test';
import { imageModelOptions, videoModelOptions } from '@continuum/contracts';

import { BARRED_MODEL_NOTE, optionsForBrand } from './trainingBar.client';

describe('optionsForBrand', () => {
  it('leaves an unbarred brand with every option', () => {
    expect(optionsForBrand(imageModelOptions(), false)).toEqual([...imageModelOptions()]);
  });

  it('hides FLUX and the fal video models from a barred brand', () => {
    const images = optionsForBrand(imageModelOptions(), true).map((o) => o.model);
    expect(images).not.toContain('flux-2-pro');
    expect(images).not.toContain('flux-2-max');
    expect(images).toContain('nano-banana-2-lite');
    const videos = optionsForBrand(videoModelOptions(), true).map((o) => o.model);
    expect(videos).not.toContain('kling-omni');
    expect(videos).toContain('veo-3.1');
  });

  it("keeps a node's current barred model listed but unselectable", () => {
    const current = optionsForBrand(imageModelOptions(), true, 'flux-2-max').find(
      (o) => o.model === 'flux-2-max',
    );
    expect(current).toMatchObject({ selectable: false, note: BARRED_MODEL_NOTE });
  });
});
