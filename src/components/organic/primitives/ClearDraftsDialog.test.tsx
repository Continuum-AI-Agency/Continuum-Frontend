import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

Object.assign(globalThis, {
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
});

type RequestArgs = { path: string; method?: string; body?: unknown };
const calls: RequestArgs[] = [];
const previewDrafts = [
  { id: 'd-1', platform: 'instagram', scheduled_date: null, status: 'draft', caption: 'First' },
  { id: 'd-2', platform: 'tiktok', scheduled_date: null, status: 'failed', caption: 'Second' },
  { id: 'd-3', platform: 'linkedin', scheduled_date: null, status: 'placeholder', caption: null },
];
const requestMock = mock(async (args: RequestArgs) => {
  calls.push(args);
  if (args.path.endsWith('/clear/preview')) return { count: 3, drafts: previewDrafts };
  if (args.path.endsWith('/clear')) {
    return {
      trashed: ['d-1', 'd-2'],
      refused: [{ id: 'd-3', reason: 'not_a_draft' }],
      retentionDays: 30,
    };
  }
  throw new Error(`unexpected ${args.path}`);
});
mock.module('@/lib/api/http', () => ({ request: requestMock }));

const { ClearDraftsDialog, buildClearFilter } = await import('./ClearDraftsDialog');

const BRAND = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  calls.length = 0;
  requestMock.mockClear();
});
afterEach(cleanup);

describe('buildClearFilter', () => {
  it('all drafts is the empty filter', () => {
    expect(buildClearFilter('all', { from: '', to: '' }, [])).toEqual({});
  });

  it('a date range needs at least one bound and an ordered pair', () => {
    expect(buildClearFilter('range', { from: '', to: '' }, [])).toBeNull();
    expect(buildClearFilter('range', { from: '2026-12-20', to: '2026-12-10' }, [])).toBeNull();
    const filter = buildClearFilter('range', { from: '2026-12-10', to: '2026-12-20' }, []);
    expect(filter?.from).toBe(new Date('2026-12-10T00:00:00').toISOString());
    expect(filter?.to).toBe(new Date('2026-12-20T23:59:59.999').toISOString());
  });

  it('platforms needs at least one platform', () => {
    expect(buildClearFilter('platforms', { from: '', to: '' }, [])).toBeNull();
    expect(buildClearFilter('platforms', { from: '', to: '' }, ['instagram', 'tiktok'])).toEqual({
      platforms: ['instagram', 'tiktok'],
    });
  });
});

describe('ClearDraftsDialog', () => {
  it('previews the count, then moves exactly the previewed drafts to Trash', async () => {
    const onCleared = mock(() => {});
    const onOpenChange = mock(() => {});
    render(
      <ClearDraftsDialog brandId={BRAND} open onOpenChange={onOpenChange} onCleared={onCleared} />,
    );

    expect(
      screen.getByText(
        'Approved, scheduled and published posts are not drafts and are never cleared.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Move \d+ drafts? to Trash/)).toBeNull();

    fireEvent.click(screen.getByText('Count drafts'));
    await waitFor(() => expect(screen.getByText('3 drafts will move to Trash.')).toBeTruthy());
    expect(calls[0]).toMatchObject({
      path: '/api/organic/agent/drafts/clear/preview',
      method: 'POST',
      body: { brandId: BRAND, filter: {} },
    });

    fireEvent.click(screen.getByText('Move 3 drafts to Trash'));
    await waitFor(() => expect(onCleared).toHaveBeenCalledTimes(1));
    expect(calls[1]).toMatchObject({
      path: '/api/organic/agent/drafts/clear',
      method: 'POST',
      body: { brandId: BRAND, filter: {}, draftIds: ['d-1', 'd-2', 'd-3'] },
    });
    expect(onCleared.mock.calls[0]?.[0]).toMatchObject({ trashed: ['d-1', 'd-2'] });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('a failed preview says so and offers nothing to confirm', async () => {
    requestMock.mockImplementationOnce(async () => {
      throw new Error('network');
    });
    render(<ClearDraftsDialog brandId={BRAND} open onOpenChange={() => {}} onCleared={() => {}} />);
    fireEvent.click(screen.getByText('Count drafts'));
    await waitFor(() =>
      expect(screen.getByText('The drafts could not be counted. Try again.')).toBeTruthy(),
    );
    expect(screen.queryByText(/Move \d+ drafts? to Trash/)).toBeNull();
  });
});
