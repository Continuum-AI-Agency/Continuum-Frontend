/**
 * "Download as…" against a mocked render API: the presets grouped as the renderer groups them,
 * an export row polled from processing to ready and then downloaded, a ready dedupe hit
 * downloaded at once, a failed export with its reason, and the Custom form sending a spec and
 * showing the renderer's refusal on the field it names.
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import type { DeliverySpec, Export, ExportReadResponse } from '@continuum/contracts';
import { CAPABILITIES } from '@/lib/delivery/__fixtures__/capabilities';

const BRAND = '22222222-2222-4222-8222-222222222222';
const JOB = '11111111-1111-4111-8111-111111111111';
const EXPORT_ID = '33333333-3333-4333-8333-333333333333';

const exportRow = (overrides: Partial<Export> = {}): Export => ({
  id: EXPORT_ID,
  assetId: '44444444-4444-4444-8444-444444444444',
  assetVersionId: '55555555-5555-4555-8555-555555555555',
  role: 'master_prores_422_hq',
  presetId: 'prores-422-hq',
  specHash: '3'.repeat(64),
  spec: { container: 'mov' },
  state: 'processing',
  generation: 'first',
  fileName: 'Story.prores_422_hq.mov',
  ext: 'mov',
  mimeType: 'video/quicktime',
  sizeBytes: null,
  sha256: null,
  error: null,
  createdAt: '2026-12-17T00:00:00Z',
  updatedAt: '2026-12-17T00:00:00Z',
  ...overrides,
});
const ready = (overrides: Partial<Export> = {}): ExportReadResponse => ({
  export: exportRow({ state: 'ready', sizeBytes: 2048, sha256: 'a'.repeat(64), ...overrides }),
  downloadUrl: 'https://storage.test/media-masters/Story.prores_422_hq.mov?token=t',
});

const deliveryCapabilities = mock(async () => CAPABILITIES);
const requestExport = mock(
  async (_target: unknown, _choice: { presetId: string } | { spec: DeliverySpec }) => ({
    export: exportRow(),
  }),
);
const readExport = mock(
  async (_brandId: string, _id: string): Promise<ExportReadResponse> => ready(),
);
const listJobExports = mock(async () => ({ exports: [] as Export[] }));

mock.module('@/StudioCanvas/nodes/api-render/apiRendersApi', () => ({
  apiRendersApi: { deliveryCapabilities, requestExport, readExport, listJobExports },
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { ApiError } from '@/lib/api/errors';
import { DownloadAsMenu, groupPresets } from './DownloadAsMenu';
import { ExportRows } from './ExportRows';
import { useDeliveryExports } from './useDeliveryExports';

const TARGET = { kind: 'job' as const, brandId: BRAND, jobId: JOB, outputId: 'out-1' };

function Harness() {
  const exports = useDeliveryExports(TARGET);
  return (
    <>
      <DownloadAsMenu exports={exports} />
      <ExportRows exports={exports} />
    </>
  );
}

function mount(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
  render(<Harness />, { wrapper });
}

const realCreateElement = document.createElement.bind(document);
let saved: { href: string; download: string }[] = [];

beforeEach(() => {
  saved = [];
  document.createElement = ((tag: string) => {
    const element = realCreateElement(tag);
    if (tag === 'a') {
      const anchor = element as HTMLAnchorElement;
      anchor.click = () => saved.push({ href: anchor.href, download: anchor.download });
    }
    return element;
  }) as typeof document.createElement;
  for (const fn of [deliveryCapabilities, requestExport, readExport, listJobExports])
    fn.mockClear();
});

afterEach(() => {
  cleanup();
  document.createElement = realCreateElement;
});

async function openMenu() {
  await act(async () => {
    fireEvent.click(screen.getByTestId('download-as-menu'));
  });
  await screen.findByTestId('download-as-web-h264');
}

async function pick(presetId: string) {
  await openMenu();
  await act(async () => {
    fireEvent.click(screen.getByTestId(`download-as-${presetId}`));
  });
}

describe('the presets', () => {
  test("group in the renderer's order, each preset under its own group", () => {
    expect(
      groupPresets(CAPABILITIES.presets).map(([group, presets]) => [
        group,
        presets.map((p) => p.id),
      ]),
    ).toEqual([
      ['web', ['web-h264', 'webm-vp9']],
      ['post', ['prores-422-hq', 'dnxhr-hqx-mxf-4ch']],
      ['broadcast', ['xdcam-hd422-1080i5994']],
      ['audio', ['wav-48k-24']],
      ['stills', ['png']],
    ]);
  });

  test('the menu reads nothing until opened, then lists each group under its name, then Custom…', async () => {
    mount();
    await act(async () => {});
    expect(deliveryCapabilities).not.toHaveBeenCalled();
    expect(listJobExports).not.toHaveBeenCalled();

    await openMenu();
    expect(listJobExports).toHaveBeenCalledWith(BRAND, JOB, 'out-1');
    const menu = screen.getByRole('menu');
    const lines = Array.from(
      menu.querySelectorAll('[data-slot="dropdown-menu-label"], [data-slot="dropdown-menu-item"]'),
      (node) => node.textContent,
    );
    expect(lines).toEqual([
      'Web',
      'H.264 MP4 (web)',
      'VP9 WebM',
      'Edit and post',
      'ProRes 422 HQ (MOV)',
      'DNxHR HQX 10-bit (MXF OP1a, L/R/L/R)',
      'Broadcast',
      'XDCAM HD422 1080i59.94 (MXF)',
      'Audio only',
      'WAV 48 kHz 24-bit',
      'Stills',
      'PNG still',
      'Custom…',
    ]);
  });
});

describe('an export row', () => {
  test('is polled while processing, then downloads itself when ready', async () => {
    readExport
      .mockImplementationOnce(async () => ({ export: exportRow(), downloadUrl: null }))
      .mockImplementationOnce(async () => ready());
    mount();
    await pick('prores-422-hq');

    expect(requestExport).toHaveBeenCalledWith(TARGET, { presetId: 'prores-422-hq' });
    const row = await screen.findByTestId(`export-row-${EXPORT_ID}`);
    expect(row.getAttribute('data-state')).toBe('processing');
    expect(within(row).getByText('ProRes 422 HQ (MOV)')).toBeTruthy();
    expect(within(row).getByText('Preparing…')).toBeTruthy();
    expect(saved).toEqual([]);

    await waitFor(() => expect(row.getAttribute('data-state')).toBe('ready'), { timeout: 6_000 });
    expect(readExport).toHaveBeenCalledTimes(2);
    expect(readExport).toHaveBeenCalledWith(BRAND, EXPORT_ID);
    expect(within(row).getByText(/Ready/)).toBeTruthy();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.download).toBe('Story.prores_422_hq.mov');
    expect(saved[0]?.href).toContain('https://storage.test/media-masters/Story.prores_422_hq.mov');
    // Read once more for a fresh link when the user asks again.
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Download' }));
    });
    await waitFor(() => expect(saved).toHaveLength(2));
  }, 15_000);

  test('a ready answer (the dedupe hit) downloads at once, with no polling', async () => {
    requestExport.mockImplementationOnce(async () => ({ export: ready().export }));
    mount();
    await pick('prores-422-hq');

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(readExport).toHaveBeenCalledTimes(1);
    const row = screen.getByTestId(`export-row-${EXPORT_ID}`);
    expect(row.getAttribute('data-state')).toBe('ready');
    expect(within(row).getByRole('button', { name: 'Provenance' })).toBeTruthy();
  });

  test('a failed export says why and offers to try again with the same choice', async () => {
    readExport.mockImplementationOnce(async () => ({
      export: exportRow({
        state: 'failed',
        error: { code: 'EXPORT_FAILED', message: 'ffmpeg exited 1' },
      }),
      downloadUrl: null,
    }));
    mount();
    await pick('prores-422-hq');

    const row = await screen.findByTestId(`export-row-${EXPORT_ID}`);
    await waitFor(() => expect(row.getAttribute('data-state')).toBe('failed'));
    expect(within(row).getByText('Failed: ffmpeg exited 1')).toBeTruthy();
    expect(saved).toEqual([]);
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Try again' }));
    });
    expect(requestExport).toHaveBeenLastCalledWith(TARGET, { presetId: 'prores-422-hq' });
  });

  test('lists the exports already made of the output', async () => {
    listJobExports.mockImplementationOnce(async () => ({
      exports: [ready({ id: '66666666-6666-4666-8666-666666666666', presetId: 'web-h264' }).export],
    }));
    mount();
    await openMenu();
    const row = await screen.findByTestId('export-row-66666666-6666-4666-8666-666666666666');
    expect(within(row).getByText('H.264 MP4 (web)')).toBeTruthy();
    expect(readExport).not.toHaveBeenCalled();
  });
});

describe('the Custom form', () => {
  test("sends the spec it shows and puts the renderer's refusal on the field it names", async () => {
    requestExport.mockImplementationOnce(async () => {
      throw new ApiError('12 is not one of [8, 10]', 422, undefined, {
        error: 'spec_refused',
        detail: '12 is not one of [8, 10]',
        refused: 'spec:bit_depth_unsupported',
        at: 'video.bit_depth',
      });
    });
    mount();
    await openMenu();
    await act(async () => {
      fireEvent.click(screen.getByTestId('download-as-custom'));
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Custom export')).toBeTruthy();
    // MOV first: H.264 video, one AAC stereo track, no loudness target.
    expect(within(dialog).getByLabelText('Container').textContent).toContain('MOV');
    expect(within(dialog).getByLabelText('Video codec').textContent).toContain('H.264');
    expect(within(dialog).queryByLabelText('Profile')).toBeNull();
    expect(within(dialog).getByLabelText('Track 1 codec').textContent).toContain('AAC');

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }));
    });
    expect(requestExport).toHaveBeenCalledWith(TARGET, {
      spec: {
        container: 'mov',
        video: { codec: 'h264', bit_depth: 8 },
        audio: { tracks: [{ codec: 'aac', sample_rate: 48_000, layout: 'stereo' }] },
      },
    });
    const refusal = await within(dialog).findByRole('alert');
    expect(refusal.getAttribute('data-refusal-at')).toBe('video.bit_depth');
    expect(refusal.textContent).toBe('Not possible: 12 is not one of [8, 10]');
    // The dialog stays open on its refusal; nothing was made.
    expect(screen.queryByTestId(`export-row-${EXPORT_ID}`)).toBeNull();
  });

  test('closes once the export is under way', async () => {
    mount();
    await openMenu();
    await act(async () => {
      fireEvent.click(screen.getByTestId('download-as-custom'));
    });
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }));
    });
    expect(screen.getByTestId(`export-row-${EXPORT_ID}`).getAttribute('data-state')).toBe(
      'processing',
    );
    // Closing: Base UI keeps the popup for its exit animation, which happy-dom never finishes,
    // so the check is the closed state rather than the popup's removal.
    expect(dialog.hasAttribute('data-closed') || !dialog.isConnected).toBe(true);
  });
});
