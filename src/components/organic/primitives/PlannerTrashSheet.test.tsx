import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

Object.assign(globalThis, {
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
});

type RequestArgs = { path: string; method?: string; body?: { draftIds?: string[] } };
const calls: RequestArgs[] = [];
const trashed = [
  {
    id: 'd-1',
    platform: 'instagram',
    scheduled_date: '2026-12-20T15:00:00.000Z',
    status: 'draft',
    caption: 'Holiday launch teaser',
    deleted_at: '2026-12-12T10:00:00.000Z',
    deleted_by: null,
    purge_at: '2027-01-11T10:00:00.000Z',
  },
  {
    id: 'd-2',
    platform: null,
    scheduled_date: null,
    status: 'placeholder',
    caption: null,
    deleted_at: '2026-12-11T10:00:00.000Z',
    deleted_by: null,
    purge_at: '2027-01-10T10:00:00.000Z',
  },
];
const requestMock = mock(async (args: RequestArgs) => {
  calls.push(args);
  if (args.path.startsWith('/api/organic/agent/drafts/trash?')) {
    return { drafts: trashed, retentionDays: 30 };
  }
  if (args.path === '/api/organic/agent/drafts/restore') {
    return { restored: args.body?.draftIds ?? [] };
  }
  throw new Error(`unexpected ${args.path}`);
});
mock.module('@/lib/api/http', () => ({ request: requestMock }));

const { PlannerTrashSheet } = await import('./PlannerTrashSheet');

const BRAND = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  calls.length = 0;
});
afterEach(cleanup);

describe('PlannerTrashSheet', () => {
  it('lists the brand Trash with captions and the day each draft is removed for good', async () => {
    render(
      <PlannerTrashSheet brandId={BRAND} open onOpenChange={() => {}} onRestored={() => {}} />,
    );
    await waitFor(() => expect(screen.getByText('Holiday launch teaser')).toBeTruthy());
    expect(calls[0]?.path).toBe(`/api/organic/agent/drafts/trash?brandId=${BRAND}`);
    expect(screen.getByText('No caption yet')).toBeTruthy();
    expect(screen.getByText('No platform')).toBeTruthy();
    expect(screen.getAllByText(/^Removed for good on /)).toHaveLength(2);
  });

  it('restores one draft and takes it off the list', async () => {
    const onRestored = mock((_ids: string[]) => {});
    render(
      <PlannerTrashSheet brandId={BRAND} open onOpenChange={() => {}} onRestored={onRestored} />,
    );
    await waitFor(() => expect(screen.getByText('Holiday launch teaser')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Restore draft: Holiday launch teaser'));
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(['d-1']));
    expect(calls.at(-1)).toMatchObject({
      path: '/api/organic/agent/drafts/restore',
      method: 'POST',
      body: { brandId: BRAND, draftIds: ['d-1'] },
    });
    await waitFor(() => expect(screen.queryByText('Holiday launch teaser')).toBeNull());
  });

  it('restores every draft at once', async () => {
    const onRestored = mock((_ids: string[]) => {});
    render(
      <PlannerTrashSheet brandId={BRAND} open onOpenChange={() => {}} onRestored={onRestored} />,
    );
    await waitFor(() => expect(screen.getByText('Restore all 2 drafts')).toBeTruthy());
    fireEvent.click(screen.getByText('Restore all 2 drafts'));
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(['d-1', 'd-2']));
    await waitFor(() => expect(screen.getByText('Trash is empty.')).toBeTruthy());
  });
});
