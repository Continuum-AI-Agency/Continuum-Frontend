// Shared by this feature's specs only. Registering `photo` in the app's own test provider is the
// i18n owner's change; until then these specs bring the catalog themselves.

import type { MediaAsset } from '@continuum/contracts';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { englishMessages } from '@/i18n/__tests__/render';
import photo from '../../../messages/photo/en.json';
import { newPhotoWorkflow, type PhotoProject, parsePhotoProject } from './photoProject';

export const BRAND = '00000000-0000-4000-8000-0000000000b1';
export const ASSET = '11111111-1111-4111-8111-111111111111';
export const VERSION = '22222222-2222-4222-8222-222222222222';
export const PROJECT = '33333333-3333-4333-8333-333333333333';
export const PATH = `${BRAND}/${ASSET}/hero.png`;

export const photoSource = {
  assetId: ASSET,
  versionId: VERSION,
  bucket: 'media-library',
  storagePath: PATH,
  name: 'hero',
  width: 1200,
  height: 800,
};

// Built once: a new layer gets a random id, and two fixtures must describe the same project.
const workflow = newPhotoWorkflow(photoSource);

export function photoRow(overrides: Record<string, unknown> = {}) {
  return {
    id: PROJECT,
    brand_profile_id: BRAND,
    name: 'hero',
    edges: [],
    ...structuredClone(workflow),
    created_at: '2026-12-01T00:00:00.000001+00:00',
    updated_at: '2026-12-01T00:00:00.000001+00:00',
    ...overrides,
  };
}

export function photoProject(): PhotoProject {
  const project = parsePhotoProject(photoRow());
  if (!project) throw new Error('the fixture row is not a photo project');
  return project;
}

export const imageAsset = {
  id: ASSET,
  brandId: BRAND,
  kind: 'image',
  bucket: 'media-library',
  storagePath: PATH,
  fileName: 'hero.png',
  mimeType: 'image/png',
  headVersionId: VERSION,
  source: 'upload',
  status: 'ready',
  reviewStatus: 'none',
  tags: [],
  detectedObjects: [],
  hasImageEmbedding: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
} as MediaAsset;

export function renderPhotoUi(ui: ReactNode) {
  return render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...englishMessages, photo }}
      onError={(error) => {
        throw error;
      }}
    >
      <ToastProvider>{ui}</ToastProvider>
    </NextIntlClientProvider>,
  );
}
