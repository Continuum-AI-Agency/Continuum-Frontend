import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

const requestMock = mock(() => Promise.resolve({ elements: [] } as unknown));

mock.module('@/lib/api/http', () => ({
  http: { request: requestMock },
}));

import { CANVAS_RUNS_ROUTE } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, waitFor } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import React from 'react';
import { installPickerDomGlobals } from '@/components/automations/workspace/pickers/pickerTestHarness';
import { cleanup, render, screen } from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { useCanvasRunStore } from '../hooks/useCanvasRun';
import { useStudioStore } from '../stores/useStudioStore';
import { Toolbar } from './Toolbar';

const renderToolbar = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ReactFlowProvider>
          <Toolbar />
        </ReactFlowProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

/** The run requests, without the price chip's quotes (same route, `quote: true`). */
const startCalls = () =>
  requestMock.mock.calls.filter(
    (call) => (call as unknown as [{ body?: { quote?: boolean } }])[0]?.body?.quote !== true,
  );

// Base UI waits on a MutationObserver when a popup opens; happy-dom's, lifted per file.
// Installing it globally backfires — it drops other specs on an unhandled AbortError.
installPickerDomGlobals();

describe('Toolbar', () => {
  beforeEach(() => {
    requestMock.mockReset();
    requestMock.mockResolvedValue({ elements: [] } as never);
    useStudioStore.setState({ nodes: [], edges: [], brandId: 'brand-1' });
    useCanvasRunStore.setState({ runtime: null, run: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps the run controls', () => {
    renderToolbar();

    expect(screen.getByRole('button', { name: 'Run Flow' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rerun all' })).toBeTruthy();
  });

  it('does not run a stale graph after persistence refuses the save', async () => {
    const flushSaveChecked = mock(async () => false);
    useCanvasRunStore.setState({
      runtime: {
        brandProfileId: 'brand-1',
        roomId: 'room-1',
        flushSave: async () => {},
        flushSaveChecked,
      },
    });
    renderToolbar();
    fireEvent.click(screen.getByRole('button', { name: 'Run Flow' }));
    await waitFor(() => expect(flushSaveChecked).toHaveBeenCalled());
    expect(startCalls()).toHaveLength(0);
  });

  it('posts Run Flow to the server run route after saving the canvas', async () => {
    const flushSave = mock(() => Promise.resolve());
    useCanvasRunStore.setState({
      runtime: { brandProfileId: 'brand-1', roomId: 'room-1', flushSave },
      run: null,
    });
    requestMock.mockResolvedValue({
      status: 'queued',
      run_request_id: 'run-1',
      node_ids: ['a'],
      blocked: [],
    } as never);
    renderToolbar();

    fireEvent.click(screen.getByRole('button', { name: 'Run Flow' }));

    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(flushSave).toHaveBeenCalled();
    expect(startCalls()[0]).toEqual([
      expect.objectContaining({
        path: CANVAS_RUNS_ROUTE,
        method: 'POST',
        body: { brandProfileId: 'brand-1', roomId: 'room-1' },
      }),
    ] as never);
    expect(await screen.findByRole('button', { name: 'Abort' })).toBeTruthy();
  });

  it('asks the server to regenerate everything on Rerun all', async () => {
    useCanvasRunStore.setState({
      runtime: { brandProfileId: 'brand-1', roomId: 'room-1', flushSave: async () => undefined },
      run: null,
    });
    requestMock.mockResolvedValue({ status: 'nothing_to_run', blocked: [] } as never);
    renderToolbar();

    fireEvent.click(screen.getByRole('button', { name: 'Rerun all' }));

    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(startCalls()[0]).toEqual([
      expect.objectContaining({
        body: { brandProfileId: 'brand-1', roomId: 'room-1', rerun: true },
      }),
    ] as never);
  });

  it('runs the selection when nodes are selected, and says so', async () => {
    useStudioStore.setState({
      nodes: [
        { id: 'a', type: 'nanoGen', position: { x: 0, y: 0 }, data: {}, selected: true },
        { id: 'b', type: 'nanoGen', position: { x: 0, y: 0 }, data: {} },
      ] as never,
    });
    useCanvasRunStore.setState({
      runtime: { brandProfileId: 'brand-1', roomId: 'room-1', flushSave: async () => undefined },
      run: null,
    });
    requestMock.mockResolvedValue({ status: 'nothing_to_run', blocked: [] } as never);
    renderToolbar();

    fireEvent.click(screen.getByRole('button', { name: 'Run selection (1)' }));

    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(startCalls()[0]).toEqual([
      expect.objectContaining({
        body: { brandProfileId: 'brand-1', roomId: 'room-1', nodeIds: ['a'] },
      }),
    ] as never);
  });

  // Elements moved into the Add palette: the toolbar carries only the run controls now.
  it('no longer carries an Elements button', () => {
    renderToolbar();

    expect(screen.queryByRole('button', { name: 'Elements' })).toBeNull();
  });
});
