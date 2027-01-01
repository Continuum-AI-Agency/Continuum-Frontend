import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

const requestMock = mock(() => Promise.resolve({} as unknown));

mock.module('@/lib/api/http', () => ({
  http: { request: requestMock },
}));

import type { PipelineQuote } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, waitFor } from '@testing-library/react';
import { installPickerDomGlobals } from '@/components/automations/workspace/pickers/pickerTestHarness';
import { cleanup, render, screen } from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { useCanvasRunStore } from '../hooks/useCanvasRun';
import { useStudioStore } from '../stores/useStudioStore';
import { RunPriceChip } from './RunPriceChip';

installPickerDomGlobals();

const quote = (overrides: Partial<PipelineQuote> = {}): PipelineQuote => ({
  currency: 'USD',
  runs: [
    {
      lines: [
        {
          node_id: 'gen',
          kind: 'image',
          model: 'nano-banana',
          quantity: 1,
          unit: 'image',
          amount_minor: 20,
        },
      ],
      expected_minor: 20,
      worst_case_minor: 20,
      attempts_max: 1,
    },
  ],
  expected_minor: 20,
  worst_case_minor: 20,
  unknown: [],
  assumptions: ['Prices are list rates.'],
  quoted_at: '2026-12-06T10:00:00.000Z',
  expires_at: '2026-12-06T10:05:00.000Z',
  ...overrides,
});

const quoted = (body: PipelineQuote, confirmToken?: string) => ({
  status: 'quoted',
  quote: body,
  node_ids: ['gen'],
  blocked: [],
  ...(confirmToken ? { confirm_token: confirmToken, expires_at: '2026-12-06T10:05:00.000Z' } : {}),
});

const renderChip = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <RunPriceChip options={{}} />
      </ToastProvider>
    </QueryClientProvider>,
  );

const bodies = () =>
  requestMock.mock.calls.map(
    (call) => (call as unknown as [{ body: Record<string, unknown> }])[0].body,
  );

beforeEach(() => {
  requestMock.mockReset();
  useStudioStore.setState({
    nodes: [
      { id: 'gen', type: 'nanoGen', position: { x: 0, y: 0 }, data: { label: 'Hero still' } },
    ] as never,
    edges: [],
  });
  useCanvasRunStore.setState({
    runtime: { brandProfileId: 'brand-1', roomId: 'room-1', flushSave: async () => undefined },
    run: null,
    confirmation: null,
  });
});

afterEach(() => {
  cleanup();
});

describe('RunPriceChip', () => {
  it('prices the next run before it starts, queueing nothing', async () => {
    requestMock.mockResolvedValue(quoted(quote()) as never);
    renderChip();

    const chip = await screen.findByTestId('run-price-chip');
    await waitFor(() => expect(chip.textContent).toContain('$0.20 USD'));
    expect(bodies()).toEqual([{ brandProfileId: 'brand-1', roomId: 'room-1', quote: true }]);

    fireEvent.click(chip);
    expect(await screen.findByText('Hero still')).toBeDefined();
    expect(screen.getByText('nano-banana')).toBeDefined();
  });

  it('flags a cost nobody can state up front', async () => {
    requestMock.mockResolvedValue(
      quoted(
        quote({ unknown: [{ node_id: 'gen', reason: 'No list price for this model.' }] }),
        'token-1',
      ) as never,
    );
    renderChip();

    const chip = await screen.findByTestId('run-price-chip');
    await waitFor(() => expect(chip.textContent).toContain('$0.20 USD + ?'));

    fireEvent.click(chip);
    expect(await screen.findByText(/No list price for this model\./)).toBeDefined();
    expect(screen.getByText(/Run asks you to confirm first/)).toBeDefined();
  });

  it('hides itself when there is nothing to price', async () => {
    requestMock.mockResolvedValue({ status: 'nothing_to_run', blocked: [] } as never);
    renderChip();

    await waitFor(() => expect(requestMock).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId('run-price-chip')).toBeNull());
  });

  it('takes the confirm a held run asks for and starts it with the token', async () => {
    requestMock.mockResolvedValue(quoted(quote()) as never);
    const dear = quote({ expected_minor: 400, worst_case_minor: 800 });
    useCanvasRunStore.setState({
      confirmation: {
        response: {
          status: 'confirmation_required',
          quote: dear,
          node_ids: ['gen'],
          blocked: [],
          confirm_token: 'token-9',
          expires_at: '2026-12-06T10:05:00.000Z',
        },
        options: { nodeIds: ['gen'] },
      },
    });
    renderChip();

    const approve = await screen.findByRole('button', { name: 'Run, up to $8.00 USD' });
    requestMock.mockResolvedValue({
      status: 'queued',
      run_request_id: 'run-1',
      node_ids: ['gen'],
      blocked: [],
    } as never);
    fireEvent.click(approve);

    await waitFor(() =>
      expect(bodies()).toContainEqual({
        brandProfileId: 'brand-1',
        roomId: 'room-1',
        nodeIds: ['gen'],
        confirmToken: 'token-9',
      }),
    );
    await waitFor(() => expect(useCanvasRunStore.getState().confirmation).toBeNull());
  });

  it('drops the held run when the confirm is turned down', async () => {
    requestMock.mockResolvedValue(quoted(quote()) as never);
    useCanvasRunStore.setState({
      confirmation: {
        response: {
          status: 'confirmation_required',
          quote: quote({ worst_case_minor: 800 }),
          node_ids: ['gen'],
          blocked: [],
          confirm_token: 'token-9',
          expires_at: '2026-12-06T10:05:00.000Z',
        },
        options: {},
      },
    });
    renderChip();

    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));

    await waitFor(() => expect(useCanvasRunStore.getState().confirmation).toBeNull());
    expect(bodies().some((body) => 'confirmToken' in body)).toBe(false);
  });
});
