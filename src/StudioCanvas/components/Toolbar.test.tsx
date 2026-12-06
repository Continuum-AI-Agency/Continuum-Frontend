import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

const requestMock = mock(() => Promise.resolve({ elements: [] } as unknown));

mock.module('@/lib/api/http', () => ({
  http: { request: requestMock },
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import React from 'react';
import { installPickerDomGlobals } from '@/components/automations/workspace/pickers/pickerTestHarness';
import {
  cleanup,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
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

// Base UI waits on a MutationObserver when a popup opens; happy-dom's, lifted per file.
// Installing it globally backfires — it drops other specs on an unhandled AbortError.
installPickerDomGlobals();

describe('Toolbar', () => {
  beforeEach(() => {
    requestMock.mockReset();
    requestMock.mockResolvedValue({ elements: [] } as never);
    useStudioStore.setState({ nodes: [], edges: [], brandId: 'brand-1' });
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps the run controls', () => {
    renderToolbar();

    expect(screen.getByRole('button', { name: 'Run Flow' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rerun all' })).toBeTruthy();
  });

  // Elements moved into the Add palette: the toolbar carries only the run controls now.
  it('no longer carries an Elements button', () => {
    renderToolbar();

    expect(screen.queryByRole('button', { name: 'Elements' })).toBeNull();
  });
});
