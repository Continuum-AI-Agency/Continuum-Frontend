import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { useAgentPanelStore } from '@/StudioCanvas/stores/useAgentPanelStore';

// The pending spend card against a mocked canvas-run boundary: it prices the agent's nodes,
// lets the mode decide, and takes ⌘Enter / Esc. `mock.module` is process-wide, so this file
// owns the useCanvasRun mock alone.

type Quoted = {
  status: 'quoted';
  quote: Record<string, unknown>;
  node_ids: string[];
  blocked: never[];
  confirm_token?: string;
};

const quoteOf = (worstCaseMinor: number, confirmToken?: string): Quoted => ({
  status: 'quoted',
  quote: {
    currency: 'USD',
    runs: [],
    expected_minor: worstCaseMinor,
    worst_case_minor: worstCaseMinor,
    unknown: [],
    assumptions: [],
    quoted_at: '2026-12-06T12:00:00.000Z',
    expires_at: '2026-12-06T12:10:00.000Z',
  },
  node_ids: ['gen'],
  blocked: [],
  ...(confirmToken ? { confirm_token: confirmToken } : {}),
});

let nextQuote: Quoted | null = quoteOf(40);
const quoteCanvasRun = mock(async (_options: unknown) => nextQuote);
const start = mock(async (_options: unknown) => ({ status: 'queued' }));

mock.module('@/StudioCanvas/hooks/useCanvasRun', () => ({
  quoteCanvasRun,
  useCanvasRun: () => ({ start }),
}));

const { AgentRunCard } = await import('./AgentPanel');

// The quote resolves outside act, so React may paint the card before its key listener's
// effect has run; flushing once makes the keys reliably live, as they are for a person.
const pendingCard = async () => {
  await screen.findByTestId('agent-run-pending');
  await act(async () => {});
};

const renderCard = (outcome?: 'started' | 'cancelled') => {
  const onResolve = mock((_outcome: string) => undefined);
  render(
    <AgentRunCard
      request={{ nodeIds: ['gen'], ...(outcome ? { outcome } : {}) }}
      onResolve={onResolve}
    />,
  );
  return onResolve;
};

describe('AgentRunCard', () => {
  beforeEach(() => {
    quoteCanvasRun.mockClear();
    start.mockClear();
    nextQuote = quoteOf(40);
    useAgentPanelStore.setState({ mode: 'assist' });
  });
  afterEach(cleanup);

  it('Assist: holds a cheap run until ⌘Enter, then starts it', async () => {
    const onResolve = renderCard();
    await pendingCard();
    expect(start).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });

    await waitFor(() => expect(onResolve).toHaveBeenCalledWith('started'));
    expect(start).toHaveBeenCalledWith({ nodeIds: ['gen'] });
  });

  it('Esc cancels without starting anything', async () => {
    const onResolve = renderCard();
    await pendingCard();

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onResolve).toHaveBeenCalledWith('cancelled');
    expect(start).not.toHaveBeenCalled();
  });

  it('plain Enter does not approve a spend', async () => {
    const onResolve = renderCard();
    await pendingCard();

    fireEvent.keyDown(window, { key: 'Enter' });

    expect(onResolve).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('Auto: starts a run under the threshold with no card', async () => {
    useAgentPanelStore.setState({ mode: 'auto' });
    const onResolve = renderCard();

    await waitFor(() => expect(onResolve).toHaveBeenCalledWith('started'));
    expect(start).toHaveBeenCalledWith({ nodeIds: ['gen'] });
    expect(screen.queryByTestId('agent-run-pending')).toBeNull();
  });

  it('Auto: a run over the threshold still waits, and Ctrl+Enter spends its confirm token', async () => {
    useAgentPanelStore.setState({ mode: 'auto' });
    nextQuote = quoteOf(250, 'tok');
    const onResolve = renderCard();
    await pendingCard();
    expect(start).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(onResolve).toHaveBeenCalledWith('started'));
    expect(start).toHaveBeenCalledWith({ nodeIds: ['gen'], confirmToken: 'tok' });
  });

  it('a settled request is never priced or started again', async () => {
    renderCard('started');
    expect(screen.getByTestId('agent-run-settled')).toBeTruthy();
    expect(quoteCanvasRun).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(start).not.toHaveBeenCalled();
  });
});
