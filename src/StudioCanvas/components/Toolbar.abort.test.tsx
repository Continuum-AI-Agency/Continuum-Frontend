import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

// Abort stops the SERVER run: the canvas posts the cancel route for the room's live run, and
// the controls come back once the run's row settles (its broadcast clears the live run).

const requestMock = mock((_options: unknown) => Promise.resolve({ cancelled: true } as unknown));
mock.module('@/lib/api/http', () => ({ http: { request: requestMock } }));

const { cleanup, fireEvent, screen, waitFor } = await import('@testing-library/react');
const { render } = await import('@/i18n/__tests__/render');
const { ToastProvider } = await import('@/components/ui/ToastProvider');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { ReactFlowProvider } = await import('@xyflow/react');
const { installPickerDomGlobals } = await import(
  '@/components/automations/workspace/pickers/pickerTestHarness'
);
const { useCanvasRunStore } = await import('../hooks/useWorkflowExecution');
const { Toolbar } = await import('./Toolbar');

installPickerDomGlobals();

const renderToolbar = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToastProvider>
        <ReactFlowProvider>
          <Toolbar />
        </ReactFlowProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );

const liveRun = {
  runRequestId: 'run-7',
  roomId: 'room-1',
  live: true,
  error: null,
  done: 1,
  total: 4,
  nodes: {},
};

describe('Toolbar abort', () => {
  beforeEach(() => {
    requestMock.mockClear();
    useCanvasRunStore.setState({
      runtime: { brandProfileId: 'brand-1', roomId: 'room-1', flushSave: async () => undefined },
      run: liveRun,
    });
  });

  afterEach(() => {
    cleanup();
    useCanvasRunStore.setState({ runtime: null, run: null });
  });

  it('cancels the live server run of the room', async () => {
    renderToolbar();

    fireEvent.click(screen.getByRole('button', { name: 'Abort' }));

    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(1));
    expect(requestMock.mock.calls[0]?.[0]).toMatchObject({
      path: '/ai-studio/canvas/runs/run-7/cancel',
      method: 'POST',
      body: { brandProfileId: 'brand-1' },
    });
  });

  it('gives Run back once the settled row clears the live run', async () => {
    renderToolbar();
    expect(screen.queryByRole('button', { name: 'Run Flow' })).toBeNull();

    useCanvasRunStore.setState({ run: null });

    expect(await screen.findByRole('button', { name: 'Run Flow' })).toBeTruthy();
  });
});
