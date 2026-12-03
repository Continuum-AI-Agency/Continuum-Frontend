import { afterAll, afterEach, describe, expect, it, mock } from 'bun:test';
import { ReactFlowProvider } from '@xyflow/react';
import type { ComponentProps } from 'react';
import { cleanup, render } from '@/components/library/__tests__/renderWithCreativeI18n';

mock.module('@/app/[locale]/(post-auth)/settings/actions', () => ({
  switchActiveBrandAction: mock(async () => undefined),
}));
mock.module('../utils/splice/webcodecsSupport', () => ({
  checkSpliceSupport: async () => ({ ok: true }),
}));

afterAll(() => mock.restore());

import { ToastProvider } from '@/components/ui/ToastProvider';
import { StudioRenderProvider } from '@/lib/studio-render/StudioRenderProvider';
import { useStudioStore } from '../stores/useStudioStore';
import type { TimelineEditorNodeData } from '../types';
import { TimelineEditorBlock } from './TimelineEditorBlock';

// A failed browser render names its step on the node; the node must also offer the way out,
// not leave the person to find the toolbar's Play button (voice-over export stuck at 28%).

const NODE_ID = 'timeline-retry';
const STEP_ERROR = 'Rendering stopped in this browser. No response after one automatic retry.';

const props: Omit<ComponentProps<typeof TimelineEditorBlock>, 'data'> = {
  id: NODE_ID,
  selected: false,
  type: 'timelineEditor',
  zIndex: 0,
  isConnectable: true,
  positionAbsoluteX: 0,
  positionAbsoluteY: 0,
  dragging: false,
  dragHandle: undefined,
};

const renderNode = (data: TimelineEditorNodeData) => {
  useStudioStore.setState({
    brandId: undefined,
    edges: [],
    nodes: [{ id: NODE_ID, type: 'timelineEditor', position: { x: 0, y: 0 }, data }],
  });
  return render(
    <ToastProvider>
      <StudioRenderProvider>
        <ReactFlowProvider>
          <TimelineEditorBlock {...props} data={data} />
        </ReactFlowProvider>
      </StudioRenderProvider>
    </ToastProvider>,
  );
};

const items = [
  { id: 'item-1', order: 0, sourceNodeId: 'video-1', durationSec: 4 },
] as unknown as TimelineEditorNodeData['items'];

describe('TimelineEditorBlock failed render', () => {
  afterEach(cleanup);

  it('shows the named step error with a Retry button', async () => {
    const { getByTestId, findByRole } = renderNode({ items, error: STEP_ERROR });

    expect(getByTestId('studio-timeline-render-error').textContent).toContain(STEP_ERROR);
    expect(await findByRole('button', { name: /Retry/ })).toBeTruthy();
  });

  it('offers no Retry while a render is running', () => {
    const { queryByRole } = renderNode({ items, error: STEP_ERROR, isExecuting: true });

    expect(queryByRole('button', { name: /Retry/ })).toBeNull();
  });
});
