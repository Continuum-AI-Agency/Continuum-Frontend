import { afterEach, describe, expect, it } from 'bun:test';
import type { MediaAsset, MediaAssetVersion } from '@continuum/contracts';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { VersionRail } from './VersionRail';

const ORIGINAL = 'https://signed.example/photo.heic';
const STILL = 'https://signed.example/still.webp';

const version = (still: string | null) =>
  ({
    id: 'version-1',
    versionNumber: 1,
    fileName: 'photo.heic',
    mimeType: 'image/heic',
    signedUrl: ORIGINAL,
    preview: still ? { state: 'ready', signedUrl: still } : null,
    createdAt: '2026-09-01T00:00:00.000Z',
    isHead: true,
  }) as unknown as MediaAssetVersion;

const rail = (still: string | null) => (
  <VersionRail
    brandId="brand-1"
    asset={{ id: 'asset-1', kind: 'image' } as unknown as MediaAsset}
    versions={[version(still)]}
    loadError={null}
    onRetry={() => {}}
    viewedVersionId={null}
    onView={() => {}}
    commentCounts={new Map()}
    onVersionsChanged={() => {}}
  />
);
const thumbnail = () => screen.queryByAltText('photo.heic') as HTMLImageElement | null;

describe('the version rail with a HEIC', () => {
  afterEach(cleanup);

  it('draws the converted still when there is one', () => {
    render(rail(STILL));
    expect(thumbnail()?.src).toBe(STILL);
  });

  it('tries the original while there is no still: Safari paints it', () => {
    render(rail(null));
    expect(thumbnail()?.src).toBe(ORIGINAL);
  });

  it('shows the file icon, not a broken picture, where the original does not paint', () => {
    const { rerender } = render(rail(null));
    fireEvent.error(thumbnail() as HTMLImageElement);
    expect(thumbnail()).toBeNull();
    rerender(rail(STILL));
    expect(thumbnail()?.src).toBe(STILL);
  });
});
