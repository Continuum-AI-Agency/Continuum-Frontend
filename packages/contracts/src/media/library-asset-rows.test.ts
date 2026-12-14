import { describe, expect, it } from 'bun:test';
import { masterFromRow } from './library-asset-rows';

const row = {
  role: 'master_tiktok_9x16',
  mime_type: 'video/mp4',
  size_bytes: 1000,
  width: 1080,
  height: 1920,
  qc: {
    profile: { id: 'tiktok-9x16', label: 'TikTok 9:16' },
    artifact: { qc: { state: 'pass' } },
  },
};

describe('masterFromRow', () => {
  it('names a master from its manifest', () => {
    expect(masterFromRow(row)).toMatchObject({
      profileId: 'tiktok-9x16',
      label: 'TikTok 9:16',
      extension: 'mp4',
      qcPassed: true,
    });
  });
  it('falls back to the role when the manifest names no plain profile', () => {
    expect(masterFromRow({ ...row, qc: { profile: { id: '../x' } } })).toMatchObject({
      profileId: 'tiktok_9x16',
      label: 'tiktok_9x16',
      qcPassed: null,
    });
  });
  it('is not a master outside the role pattern or the delivery formats', () => {
    expect(masterFromRow({ ...row, role: 'proxy_1080' })).toBeNull();
    expect(masterFromRow({ ...row, mime_type: 'video/webm' })).toBeNull();
  });
});
