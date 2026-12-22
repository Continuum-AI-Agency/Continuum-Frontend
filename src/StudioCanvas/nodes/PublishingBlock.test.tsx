import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { DRAFT_INPUT_HANDLE } from '@continuum/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import type { ComponentProps } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { useStudioStore } from '../stores/useStudioStore';
import { OrganicPublishBlock } from './OrganicPublishBlock';
import { PaidPublisherBlock } from './PublishingBlock';

// Publisher nodes are terminal delivery handoffs — a canvas run never executes
// them. The node must SAY so (never look like a runnable step) and flip to a
// delivered state once the handoff completes.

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

function renderNode(node: React.ReactElement) {
  return render(
    <ToastProvider>
      <ReactFlowProvider>{node}</ReactFlowProvider>
    </ToastProvider>,
  );
}

describe('PublisherBlock delivery-handoff state', () => {
  beforeEach(() => {
    // brandId undefined ⇒ the target-search effect no-ops (no network in tests).
    useStudioStore.setState({ brandId: undefined, nodes: [], edges: [] });
  });

  // bun:test does not register testing-library's auto-cleanup, so without this
  // each render stacked in the same document and getByTestId found two nodes.
  afterEach(cleanup);

  it('declares the organic publish node never posts from a run', () => {
    const { getByTestId } = renderNode(
      <OrganicPublishBlock {...baseProps} type="organicPublish" data={{}} />,
    );
    expect(getByTestId('publisher-handoff-state').textContent).toContain(
      'A canvas run never publishes',
    );
  });

  it('refuses to publish until a saved draft is wired in', () => {
    const { getByRole, getByText } = renderNode(
      <OrganicPublishBlock {...baseProps} type="organicPublish" data={{}} />,
    );
    expect(getByText('Wire a Planner Draft into this node.')).toBeTruthy();
    expect((getByRole('button', { name: /Post now/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('reviews the future time, account and caption before scheduling the saved revision', async () => {
    const draftId = 'd4c93d67-0000-4000-8000-000000000002';
    const scheduledAt = new Date(Date.now() + 86_400_000).toISOString();
    const expectedUpdatedAt = new Date().toISOString();
    const requests: { url: string; body: unknown }[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, body: JSON.parse(String(init?.body)) });
      return Response.json(
        url.endsWith('/publish-intent')
          ? {
              scheduled_at: scheduledAt,
              expected_updated_at: expectedUpdatedAt,
              intent_hash: 'reviewed',
              caption: { present: true, length: 5, preview: 'Hello' },
              media: { count: 1, required: 1, source: 'draft' },
              publishable: true,
              blockers: [],
              warnings: [],
              format: 'POST',
              platform: 'instagram',
              account: { id: 'ig-1', handle: 'sample', source: 'draft_column' },
            }
          : { draftId, scheduledAt, status: 'scheduled' },
      );
    }) as typeof fetch;
    try {
      useStudioStore.setState({
        nodes: [
          {
            id: 'src',
            type: 'plannerDraft',
            position: { x: 0, y: 0 },
            data: { targetDraftId: draftId, targetUpdatedAt: expectedUpdatedAt },
          },
          {
            id: baseProps.id,
            type: 'organicPublish',
            position: { x: 0, y: 0 },
            data: { schedule: 'scheduled' },
          },
        ] as unknown as ReturnType<typeof useStudioStore.getState>['nodes'],
        edges: [
          { id: 'wire', source: 'src', target: baseProps.id, targetHandle: DRAFT_INPUT_HANDLE },
        ],
      });
      const view = renderNode(
        <OrganicPublishBlock
          {...baseProps}
          type="organicPublish"
          data={{ schedule: 'scheduled' }}
        />,
      );
      fireEvent.click(view.getByRole('button', { name: 'Schedule' }));
      const dialog = await view.findByRole('alertdialog');
      expect(dialog.textContent).toContain('Hello');
      expect(dialog.textContent).toContain('sample');
      expect(requests).toHaveLength(1);
      expect(requests[0]?.url).toContain('/publish-intent');
      const confirm = Array.from(dialog.querySelectorAll('button')).find(
        (el) => el.textContent?.trim() === 'Schedule',
      );
      if (!confirm) throw new Error('Missing schedule confirmation');
      fireEvent.click(confirm);
      await waitFor(() => expect(requests).toHaveLength(2));
      expect(requests[1]?.url).toContain('/schedule-confirmed');
      expect(requests[1]?.body).toEqual({
        accountId: 'ig-1',
        scheduledAt,
        expectedUpdatedAt,
        confirmationHash: 'reviewed',
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('reports the live post once it is published', () => {
    const { getByTestId } = renderNode(
      <OrganicPublishBlock
        {...baseProps}
        type="organicPublish"
        data={{ publishedAt: '2026-08-17T00:00:00.000Z', platformPostId: 'ig-42' }}
      />,
    );
    expect(getByTestId('publisher-handoff-state').textContent).toContain('Published');
    expect(getByTestId('publisher-handoff-state').textContent).toContain('ig-42');
  });

  it('flips the paid node to a delivered state after a creative replacement', () => {
    const { getByTestId } = renderNode(
      <PaidPublisherBlock
        {...baseProps}
        data={{ format: 'image', assetSlots: [], publishedAt: '2026-07-24T00:00:00.000Z' }}
      />,
    );
    expect(getByTestId('publisher-handoff-state').textContent).toContain('ad creative replaced');
  });
});
