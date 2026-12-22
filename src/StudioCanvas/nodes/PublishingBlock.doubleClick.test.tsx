import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { PUBLISH_IMAGE_INPUT_HANDLE } from '@continuum/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import type { ComponentProps } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { PaidPublisherBlock } from './PublishingBlock';
import { publishingApi } from './publish/publishingApi';

// The paid node previews and confirms from the same button, so a double-click used to
// mint the preview token on click one and swap the live Meta creative on click two.

const baseProps: Omit<ComponentProps<typeof PaidPublisherBlock>, 'data'> = {
  id: 'pub1',
  selected: false,
  type: 'paidPublisher',
  zIndex: 0,
  isConnectable: true,
  positionAbsoluteX: 0,
  positionAbsoluteY: 0,
  dragging: false,
  dragHandle: undefined,
};

const publisherData = {
  format: 'image' as const,
  assetSlots: [],
  adAccountId: 'act_1',
  campaignId: 'cmp_1',
  adsetId: 'as_1',
  targetAdId: 'ad_1',
  expectedCreativeId: 'cr_1',
};

function LivePublisher() {
  const node = useStudioStore((state) => state.nodes.find((candidate) => candidate.id === 'pub1'));
  return <PaidPublisherBlock {...baseProps} data={(node?.data ?? publisherData) as never} />;
}

const original = { ...publishingApi };
const replacePaid = mock(async (input: { mode: 'preview' | 'confirm' }) =>
  input.mode === 'preview'
    ? {
        mode: 'preview' as const,
        confirmToken: 'tok-1',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        requiresApproval: true,
      }
    : {
        mode: 'confirm' as const,
        replacementId: 'rep-1',
        adId: 'ad_1',
        previousCreativeId: 'cr_1',
        creativeId: 'cr_2',
        appliedAt: '2026-11-10T00:00:00.000Z',
      },
);

describe('PaidPublisherBlock confirm', () => {
  beforeEach(() => {
    replacePaid.mockClear();
    publishingApi.replacePaid = replacePaid as never;
    publishingApi.searchPaid = (async () => ({ adAccountId: 'act_1', items: [] })) as never;
    useStudioStore.setState({
      brandId: 'brand-1',
      nodes: [
        { id: 'img1', type: 'image', position: { x: 0, y: 0 }, data: { assetId: 'asset-1' } },
        { id: 'pub1', type: 'paidPublisher', position: { x: 0, y: 0 }, data: publisherData },
      ] as unknown as StudioNode[],
      edges: [
        { id: 'e1', source: 'img1', target: 'pub1', targetHandle: PUBLISH_IMAGE_INPUT_HANDLE },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    Object.assign(publishingApi, original);
  });

  it('treats a double-click as one preview, and confirms only on a separate click', async () => {
    render(
      <ToastProvider>
        <ReactFlowProvider>
          <LivePublisher />
        </ReactFlowProvider>
      </ToastProvider>,
    );

    const button = () => screen.getByRole('button', { name: /replacement/ });
    fireEvent.click(button(), { detail: 1 });
    await waitFor(() => expect(button().textContent).toContain('Confirm replacement'));
    fireEvent.click(button(), { detail: 2 });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(replacePaid.mock.calls.map(([input]) => input.mode)).toEqual(['preview']);

    fireEvent.click(button(), { detail: 1 });
    await waitFor(() => expect(replacePaid).toHaveBeenCalledTimes(2));
    expect(replacePaid.mock.calls[1]?.[0].mode).toBe('confirm');
  });

  it('preserves the pending approval across a premature confirmation', async () => {
    render(
      <ToastProvider>
        <ReactFlowProvider>
          <LivePublisher />
        </ReactFlowProvider>
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Preview replacement/ }));
    const confirm = await screen.findByRole('button', { name: /Confirm replacement/ });
    replacePaid.mockRejectedValueOnce(new Error('APPROVAL_REQUIRED'));
    fireEvent.click(confirm);
    await waitFor(() => expect(confirm.textContent).not.toContain('Working'));
    expect(confirm.textContent).toContain('Confirm replacement');
    fireEvent.click(confirm);
    await waitFor(() => expect(replacePaid).toHaveBeenCalledTimes(3));
    expect(replacePaid.mock.calls[2]?.[0]).toMatchObject({
      mode: 'confirm',
      confirmToken: 'tok-1',
    });
    expect(JSON.stringify(useStudioStore.getState().nodes)).not.toContain('tok-1');
  });

  it('re-previews edited copy and confirms only the chosen version as PAUSED', async () => {
    const create = mock(async (input: { mode: 'preview' | 'confirm' }) =>
      input.mode === 'preview'
        ? {
            mode: 'preview',
            versionId: 'version-1',
            confirmToken: 'review',
            pageId: 'page-1',
            instagramId: null,
            destination: 'WEBSITE',
            requiresApproval: false,
          }
        : {
            mode: 'confirm',
            adId: 'paused-1',
            creativeId: 'creative-1',
            operationId: 'op-1',
            appliedAt: '2026-12-16T00:00:00.000Z',
            status: 'PAUSED',
          },
    );
    publishingApi.createPausedAd = create as never;
    render(
      <ToastProvider>
        <ReactFlowProvider>
          <LivePublisher />
        </ReactFlowProvider>
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'New paused ad' }));
    fireEvent.change(await screen.findByLabelText('Ad name'), { target: { value: 'Product' } });
    fireEvent.change(screen.getByLabelText('Primary text'), { target: { value: 'First copy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview paused ad' }));
    await screen.findByRole('button', { name: 'Create paused ad' });
    expect(JSON.stringify(useStudioStore.getState().nodes)).not.toContain('confirmToken');
    fireEvent.change(screen.getByLabelText('Primary text'), { target: { value: 'Edited copy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview paused ad' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create paused ad' }));
    await waitFor(() =>
      expect(screen.getByTestId('publisher-handoff-state').textContent).toContain('paused-1'),
    );
    expect(create.mock.calls.map(([call]) => call.mode)).toEqual(['preview', 'preview', 'confirm']);
    expect(create.mock.calls[2]?.[0]).toMatchObject({
      adsetId: 'as_1',
      primaryText: 'Edited copy',
      asset: { assetId: 'asset-1', versionId: 'version-1' },
      confirmToken: 'review',
    });
    expect(replacePaid).not.toHaveBeenCalled();
  });
});
