import { afterEach, describe, expect, it } from 'bun:test';
import type { CanvasRunHistoryEntry } from '@continuum/contracts';
import { cleanup, render, screen } from '@/components/library/__tests__/renderWithCreativeI18n';
import { formatDuration, RunHistoryList, runDurationMs } from './RunHistoryDrawer';

const run = (overrides: Partial<CanvasRunHistoryEntry> = {}): CanvasRunHistoryEntry => ({
  id: 'run-1',
  status: 'done',
  origin: 'canvas',
  created_at: '2026-12-06T10:00:00.000Z',
  started_at: '2026-12-06T10:00:01.000Z',
  finished_at: '2026-12-06T10:01:06.000Z',
  error: null,
  node_events: [
    {
      node_id: 'img-1',
      node_type: 'nanoGen',
      status: 'completed',
      started_at: '2026-12-06T10:00:01.000Z',
      finished_at: '2026-12-06T10:00:13.000Z',
      duration_ms: 12_000,
    },
    {
      node_id: 'vid-1',
      node_type: 'videoGen',
      status: 'failed',
      started_at: '2026-12-06T10:00:13.000Z',
      finished_at: '2026-12-06T10:01:06.000Z',
      duration_ms: 53_000,
      error: 'provider refused the prompt',
    },
  ],
  ...overrides,
});

describe('RunHistoryList', () => {
  afterEach(() => cleanup());

  it('lists each run with its status, duration and every node outcome', () => {
    render(<RunHistoryList runs={[run()]} />);
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.getByText('Done · 12s')).toBeTruthy();
    expect(screen.getByText(/1m 5s/)).toBeTruthy();
    expect(screen.getByText('nanoGen')).toBeTruthy();
    expect(screen.getByText(/Failed · 53s/).getAttribute('title')).toBe(
      'provider refused the prompt',
    );
  });

  it('says a cancelled run was cancelled, not that it failed', () => {
    render(
      <RunHistoryList
        runs={[run({ status: 'error', error: 'Cancelled from the canvas.', node_events: [] })]}
      />,
    );
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.queryByText('Cancelled from the canvas.')).toBeNull();
  });

  it('shows a failed run with its reason', () => {
    render(<RunHistoryList runs={[run({ status: 'error', error: 'every node failed' })]} />);
    expect(screen.getAllByText('Failed').length).toBeGreaterThan(0);
    expect(screen.getByText('every node failed')).toBeTruthy();
  });

  it('says so when the room has never run', () => {
    render(<RunHistoryList runs={[]} />);
    expect(screen.getByText('Nothing to show')).toBeTruthy();
  });
});

describe('runDurationMs', () => {
  it('is null until the run has both ends', () => {
    expect(runDurationMs(run({ finished_at: null }))).toBeNull();
    expect(runDurationMs(run())).toBe(65_000);
    expect(formatDuration(65_000)).toBe('1m 5s');
    expect(formatDuration(4_400)).toBe('4s');
  });
});
