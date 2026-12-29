// A phone photo on the image node: accepted without a MIME type, drawn only from its converted
// still, with a waiting state, a failed state and a Retry that needs no second pick.

import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { ReactFlowProvider } from '@xyflow/react';
import { useState } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { useStudioStore } from '../stores/useStudioStore';
import type { ImageNodeData } from '../types';
import * as actual from '../utils/uploadReferenceFile';

type Upload = typeof actual.uploadReferenceFile;
const realUpload = actual.uploadReferenceFile;
let upload: Upload = realUpload;
mock.module('../utils/uploadReferenceFile', () => ({
  ...actual,
  uploadReferenceFile: (...args: Parameters<Upload>) => upload(...args),
}));

const { ImageNode } = await import('./ImageNode');

const STILL = 'https://signed.example/still.webp';
const initial = useStudioStore.getState();
let applyPatch: (patch: Partial<ImageNodeData>) => void = () => {};
let written: Partial<ImageNodeData>[] = [];

function Harness({ start = {} }: { start?: Partial<ImageNodeData> }) {
  const [data, setData] = useState<ImageNodeData>(start as ImageNodeData);
  applyPatch = (patch) => setData((current) => ({ ...current, ...patch }));
  const props = { id: 'photo-node', data, type: 'image', selected: false } as never;
  return <ImageNode {...(props as Parameters<typeof ImageNode>[0])} />;
}

const mount = (start?: Partial<ImageNodeData>) =>
  render(
    <ToastProvider>
      <ReactFlowProvider>
        <Harness start={start} />
      </ReactFlowProvider>
    </ToastProvider>,
  );

const photo = (name = 'IMG_1.HEIC') =>
  new (window as unknown as { File: typeof File }).File([new Uint8Array([1, 2, 3])], name);

const drop = (container: HTMLElement, file: File) =>
  fireEvent.drop(container.querySelector('div.relative.group') as HTMLElement, {
    dataTransfer: { files: [file], getData: () => '', types: ['Files'], dropEffect: 'copy' },
  });

/** An upload the test settles itself. */
function controlledUpload() {
  const files: File[] = [];
  let settle: (stillUrl: string | null) => void = () => {};
  upload = async ({ nodeId, file }, deps) => {
    files.push(file);
    deps.updateNodeData(nodeId, { referenceStatus: 'processing', referenceError: undefined });
    const url = await new Promise<string | null>((resolve) => {
      settle = resolve;
    });
    if (!url) {
      deps.updateNodeData(nodeId, { referenceStatus: 'error', referenceError: 'no still' });
      return null;
    }
    deps.updateNodeData(nodeId, { image: url, assetId: 'photo-1', referenceStatus: 'ready' });
    return { assetId: 'photo-1' } as Awaited<ReturnType<Upload>>;
  };
  return { files, settle: (url: string | null) => act(async () => settle(url)) };
}

describe('ImageNode with a phone photo', () => {
  beforeEach(() => {
    written = [];
    useStudioStore.setState({
      brandId: 'brand-1',
      triggerSave: mock(),
      updateNodeData: ((_id: string, patch: Partial<ImageNodeData>) => {
        written.push(patch);
        applyPatch(patch);
      }) as typeof initial.updateNodeData,
    });
  });

  afterEach(() => {
    cleanup();
    upload = realUpload;
    useStudioStore.setState({
      brandId: initial.brandId,
      triggerSave: initial.triggerSave,
      updateNodeData: initial.updateNodeData,
    });
  });

  it('takes a dropped photo with no MIME type, waits, then shows its converted still', async () => {
    const pending = controlledUpload();
    const { container } = mount();

    drop(container, photo());

    await waitFor(() => expect(screen.getByText('Converting your photo…')).toBeTruthy());
    expect(screen.queryByAltText('Preview')).toBeNull();
    await pending.settle(STILL);
    expect(screen.getByAltText('Preview').getAttribute('src')).toBe(STILL);
    expect(screen.queryByText('Converting your photo…')).toBeNull();
    expect(JSON.stringify(written)).not.toContain('data:');
  });

  it('does the same for a picked .heif, and the picker offers both extensions', async () => {
    const pending = controlledUpload();
    const { container } = mount();
    const input = container.querySelector('#file-photo-node') as HTMLInputElement;
    expect(input.accept).toContain('.heic,.heif');

    fireEvent.change(input, { target: { files: [photo('IMG_2.heif')] } });

    await waitFor(() => expect(pending.files).toHaveLength(1));
    await pending.settle(STILL);
    expect(screen.getByAltText('Preview').getAttribute('src')).toBe(STILL);
  });

  it('says when the photo cannot be shown, and Retry sends the same file again', async () => {
    const pending = controlledUpload();
    const { container } = mount();
    const file = photo();
    drop(container, file);
    await waitFor(() => expect(pending.files).toHaveLength(1));
    await pending.settle(null);
    expect(screen.getByText("Couldn't show this photo")).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));

    await waitFor(() => expect(pending.files).toEqual([file, file]));
    await pending.settle(STILL);
    expect(screen.getByAltText('Preview').getAttribute('src')).toBe(STILL);
  });

  it('a later photo wins over one still converting', async () => {
    const first = controlledUpload();
    const { container } = mount();
    drop(container, photo('one.heic'));
    await waitFor(() => expect(first.files).toHaveLength(1));
    const second = controlledUpload();
    drop(container, photo('two.heic'));
    await waitFor(() => expect(second.files).toHaveLength(1));
    await second.settle(STILL);
    await first.settle('https://signed.example/first.webp');
    expect(screen.getByAltText('Preview').getAttribute('src')).toBe(STILL);
  });

  it('a photo left converting when the canvas closed reads as failed, not as waiting', () => {
    mount({ fileName: 'left.heic', referenceStatus: 'processing' });
    expect(screen.getByText("Couldn't show this photo")).toBeTruthy();
  });

  it('still refuses a file that is no image', async () => {
    const pending = controlledUpload();
    const { container } = mount();
    drop(container, photo('brief.pdf'));
    await act(async () => {});
    expect(pending.files).toEqual([]);
    expect(written).toEqual([]);
  });
});
