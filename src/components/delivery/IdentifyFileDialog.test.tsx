/**
 * "Identify a file": the file is hashed in the browser (mocked here; the hasher has its own
 * tests in src/lib/delivery/sha256.test.ts), only the hash is looked up, and the answer is the
 * provenance or "unknown".
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import type { FileBySha256Response, ProvenanceSidecar } from '@continuum/contracts';

const BRAND = '22222222-2222-4222-8222-222222222222';
const SHA = 'ab'.repeat(32);

const hashed: Blob[] = [];
const sha256OfBlob = mock(
  async (blob: Blob, options: { onProgress?: (fraction: number) => void } = {}) => {
    hashed.push(blob);
    options.onProgress?.(0.5);
    options.onProgress?.(1);
    return SHA;
  },
);
mock.module('@/lib/delivery/sha256', () => ({ sha256OfBlob }));

const SIDECAR: ProvenanceSidecar = {
  schema: 'continuum.provenance/1',
  file: {
    id: '33333333-3333-4333-8333-333333333333',
    fileName: 'Story.prores_422_hq.mov',
    sha256: SHA,
    bytes: 2048,
    mime: 'video/quicktime',
    generation: 'first',
    spec: { container: 'mov' },
    specHash: '3'.repeat(64),
    presetId: 'prores-422-hq',
  },
  source: {
    assetId: '44444444-4444-4444-8444-444444444444',
    assetVersionId: '55555555-5555-4555-8555-555555555555',
    versionNumber: 3,
    fileName: 'Story.mp4',
    sha256: null,
  },
  template: {
    key: '529',
    name: 'Card A',
    ref: 'main',
    contractHash: 'c'.repeat(64),
    versionSha256: 'd'.repeat(64),
    commitSha: 'e'.repeat(40),
    pinState: 'pinned',
  },
  render: null,
  renderer: { name: 'micro-render', version: 'f'.repeat(64) },
  encoder: null,
  prober: null,
  issuedAt: '2026-12-17T00:00:00Z',
};
let answer: FileBySha256Response = { match: 'rendition', provenance: SIDECAR };
const fileBySha256 = mock(async (_brandId: string, _sha: string) => answer);
mock.module('@/StudioCanvas/nodes/api-render/apiRendersApi', () => ({
  apiRendersApi: { fileBySha256 },
}));

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { IdentifyFileDialog } from './IdentifyFileDialog';

const realCreateElement = document.createElement.bind(document);
let saved: string[] = [];

beforeEach(() => {
  hashed.length = 0;
  saved = [];
  sha256OfBlob.mockClear();
  fileBySha256.mockClear();
  answer = { match: 'rendition', provenance: SIDECAR };
  document.createElement = ((tag: string) => {
    const element = realCreateElement(tag);
    if (tag === 'a') {
      const anchor = element as HTMLAnchorElement;
      anchor.click = () => saved.push(anchor.download);
    }
    return element;
  }) as typeof document.createElement;
});

afterEach(() => {
  cleanup();
  document.createElement = realCreateElement;
});

async function dropFile() {
  render(<IdentifyFileDialog brandId={BRAND} />);
  await act(async () => {
    fireEvent.click(screen.getByTestId('library-identify-file'));
  });
  const file = new File([new Uint8Array([1, 2, 3])], 'mystery.mov', { type: 'video/quicktime' });
  await act(async () => {
    fireEvent.drop(await screen.findByTestId('identify-drop'), { dataTransfer: { files: [file] } });
  });
  return file;
}

describe('IdentifyFileDialog', () => {
  test('hashes the dropped file here and looks up only its hash', async () => {
    const file = await dropFile();
    expect(hashed).toEqual([file]);
    expect(fileBySha256).toHaveBeenCalledWith(BRAND, SHA);
  });

  test('shows what made a known file, and saves its provenance.json', async () => {
    await dropFile();
    const result = await screen.findByTestId('identify-result');
    expect(within(result).getByText('An export of a Library version')).toBeTruthy();
    const facts = within(result).getByTestId('provenance-facts');
    for (const text of ['Card A', 'dddddddddddd', 'eeeeeeeeeeee', 'pinned', 'prores-422-hq', 'v3'])
      expect(within(facts).getByText(text)).toBeTruthy();
    expect(within(facts).getByText('micro-render · ffffffffffff')).toBeTruthy();
    expect(within(facts).getByText('First generation, rendered again')).toBeTruthy();

    fireEvent.click(within(result).getByRole('button', { name: 'Download provenance.json' }));
    expect(saved).toEqual(['Story.prores_422_hq.mov.provenance.json']);
  });

  test('says unknown, with the hash, when nothing has these bytes', async () => {
    answer = { match: null, provenance: null };
    await dropFile();
    const result = await screen.findByTestId('identify-result');
    expect(
      within(result).getByText('Unknown: no Library file or export has these exact bytes.'),
    ).toBeTruthy();
    expect(within(result).getByText(`mystery.mov · sha256 ${SHA}`)).toBeTruthy();
    expect(within(result).queryByTestId('provenance-facts')).toBeNull();
  });
});
