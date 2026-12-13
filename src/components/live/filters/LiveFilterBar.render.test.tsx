// The board filter bar, end to end through its client: the applied filter restored on load, a
// sentence read into preview chips (or a question), Apply, Undo, removing a chip re-applying the
// rest, and a module frame's marker saying why the filter skipped it. Stand-in: the HTTP client,
// which answers each filter route from the test's own table and records what was sent.

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_FILTER_HTTP_PATHS,
  type LiveCanvasFilter,
  liveCanvasFilter,
  liveFilterWithoutChip,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import { BRAND_ID, CANVAS_ID } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method?: string; body?: Record<string, unknown> };
const sent: Sent[] = [];
let routes: Record<string, (body: Record<string, unknown> | undefined) => unknown> = {};

mock.module('@/lib/api/http', () => {
  const request = async (options: Sent) => {
    sent.push(options);
    const route = routes[options.path.split('?')[0] ?? options.path];
    if (!route) throw new Error(`unrouted ${options.path}`);
    return route(options.body);
  };
  return { request, http: { request } };
});
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));

const messages = {
  dashboard: (await import('../../../../messages/dashboard/en.json')).default,
};

let LiveFilterBar: typeof import('./LiveFilterBar').LiveFilterBar;
let FilterSkipMarker: typeof import('./FilterSkipMarker').FilterSkipMarker;
beforeAll(async () => {
  ({ LiveFilterBar } = await import('./LiveFilterBar'));
  ({ FilterSkipMarker } = await import('./FilterSkipMarker'));
}, COLD_IMPORT_TIMEOUT_MS);

const META_LAST_MONTH = liveCanvasFilter({ window: 'last_month', platforms: ['meta'] });
const SKIPPED_MODULE = '00000000-0000-4000-8000-0000000000d1';

const none = () => ({ filter: null, undoToken: null, appliedAt: null });
const applied = (body: Record<string, unknown> | undefined) => ({
  filter: body?.filter as LiveCanvasFilter,
  applied: ['00000000-0000-4000-8000-0000000000d2'],
  skipped: [
    {
      moduleId: SKIPPED_MODULE,
      type: 'organic-reach',
      reason: 'This module cannot be filtered by campaign.',
      partial: false,
    },
  ],
  undoToken: 'undo-1',
  modules: [],
});

beforeEach(() => {
  routes = {
    [LIVE_FILTER_HTTP_PATHS.active]: none,
    [LIVE_FILTER_HTTP_PATHS.parse]: () => ({ filter: META_LAST_MONTH, parsedBy: 'rules' }),
    [LIVE_FILTER_HTTP_PATHS.apply]: applied,
    [LIVE_FILTER_HTTP_PATHS.undo]: () => ({ undone: [], modules: [] }),
  };
});
afterEach(() => {
  cleanup();
  sent.length = 0;
});

function Page({ readOnly = false }: { readOnly?: boolean }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveFilterBar brandId={BRAND_ID} canvasId={CANVAS_ID} readOnly={readOnly} />
        <FilterSkipMarker brandId={BRAND_ID} canvasId={CANVAS_ID} moduleId={SKIPPED_MODULE} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const sentTo = (path: string) => sent.filter((call) => call.path.split('?')[0] === path);
const chipIds = (list: HTMLElement) =>
  within(list)
    .getAllByTestId('live-filter-chip')
    .map((chip) => chip.dataset.chip);

async function readSentence(text: string) {
  fireEvent.change(screen.getByTestId('live-filter-input'), { target: { value: text } });
  fireEvent.submit(screen.getByTestId('live-filter-input').closest('form') as HTMLFormElement);
}

describe('LiveFilterBar', () => {
  it('draws nothing without a canvas', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <LiveFilterBar brandId={BRAND_ID} canvasId={null} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(container.innerHTML).toBe('');
    expect(sent).toEqual([]);
  });

  it('restores the filter already applied to the canvas', async () => {
    routes[LIVE_FILTER_HTTP_PATHS.active] = () => ({
      filter: META_LAST_MONTH,
      undoToken: 'undo-0',
      appliedAt: '2026-12-01T00:00:00Z',
    });
    render(<Page />);
    const list = await screen.findByTestId('live-filter-applied-chips');
    expect(chipIds(list)).toEqual(['window', 'platform:meta']);
    expect(screen.getByText('Last month')).toBeTruthy();
    expect(screen.getByTestId('live-filter-undo')).toBeTruthy();
    expect(sentTo(LIVE_FILTER_HTTP_PATHS.active)[0]?.path).toContain(`canvasId=${CANVAS_ID}`);
  });

  it('reads a sentence into preview chips, and applies them only on Apply', async () => {
    render(<Page />);
    await readSentence('only Meta last month');
    const preview = await screen.findByTestId('live-filter-draft-chips');
    expect(chipIds(preview)).toEqual(['window', 'platform:meta']);
    expect(sentTo(LIVE_FILTER_HTTP_PATHS.parse)[0]?.body).toMatchObject({
      brandId: BRAND_ID,
      canvasId: CANVAS_ID,
      text: 'only Meta last month',
      locale: 'en',
    });
    expect(sentTo(LIVE_FILTER_HTTP_PATHS.apply)).toEqual([]);

    fireEvent.click(screen.getByTestId('live-filter-apply'));
    const list = await screen.findByTestId('live-filter-applied-chips');
    expect(chipIds(list)).toEqual(['window', 'platform:meta']);
    expect(sentTo(LIVE_FILTER_HTTP_PATHS.apply)[0]?.body?.filter).toEqual(META_LAST_MONTH);
    expect(screen.queryByTestId('live-filter-draft')).toBeNull();
    expect((screen.getByTestId('live-filter-input') as HTMLInputElement).value).toBe('');
    expect(screen.getByTestId('live-filter-skipped').textContent).toBe(
      '1 module could not be filtered',
    );
  });

  it('a module the filter skipped says why', async () => {
    render(<Page />);
    expect(screen.queryByTestId('live-filter-skip')).toBeNull();
    await readSentence('Meta');
    fireEvent.click(await screen.findByTestId('live-filter-apply'));
    const marker = await screen.findByTestId('live-filter-skip');
    expect(marker.textContent).toContain('This module cannot be filtered by campaign.');
    expect(marker.dataset.partial).toBe('false');
  });

  it('a preview chip removed before Apply leaves the applied filter without it', async () => {
    render(<Page />);
    await readSentence('Meta last month');
    const preview = await screen.findByTestId('live-filter-draft-chips');
    fireEvent.click(within(preview).getAllByTestId('live-filter-chip-remove')[0] as HTMLElement);
    await waitFor(() => expect(chipIds(preview)).toEqual(['platform:meta']));
    fireEvent.click(screen.getByTestId('live-filter-apply'));
    await screen.findByTestId('live-filter-applied-chips');
    expect(sentTo(LIVE_FILTER_HTTP_PATHS.apply)[0]?.body?.filter).toEqual(
      liveFilterWithoutChip(META_LAST_MONTH, 'window'),
    );
  });

  it('removing an applied chip re-applies the filter without it', async () => {
    routes[LIVE_FILTER_HTTP_PATHS.active] = () => ({
      filter: META_LAST_MONTH,
      undoToken: null,
      appliedAt: '2026-12-01T00:00:00Z',
    });
    render(<Page />);
    const list = await screen.findByTestId('live-filter-applied-chips');
    const meta = within(list)
      .getAllByTestId('live-filter-chip')
      .find((chip) => chip.dataset.chip === 'platform:meta') as HTMLElement;
    fireEvent.click(within(meta).getByTestId('live-filter-chip-remove'));
    await waitFor(() => expect(sentTo(LIVE_FILTER_HTTP_PATHS.apply)).toHaveLength(1));
    expect(sentTo(LIVE_FILTER_HTTP_PATHS.apply)[0]?.body?.filter).toEqual(
      liveCanvasFilter({ window: 'last_month' }),
    );
    await waitFor(() =>
      expect(chipIds(screen.getByTestId('live-filter-applied-chips'))).toEqual(['window']),
    );
  });

  it('Undo posts the token and the chips go', async () => {
    render(<Page />);
    await readSentence('Meta');
    fireEvent.click(await screen.findByTestId('live-filter-apply'));
    const undo = (await screen.findByTestId('live-filter-undo')) as HTMLButtonElement;
    await waitFor(() => expect(undo.disabled).toBe(false));
    fireEvent.click(undo);
    // Let the undo's answer land before polling (a waitFor started mid-request never settles here).
    await new Promise((resolve) => setTimeout(resolve, 0));
    await waitFor(() => expect(screen.queryByTestId('live-filter-applied-chips')).toBeNull());
    expect(sentTo(LIVE_FILTER_HTTP_PATHS.undo)[0]?.body).toMatchObject({
      brandId: BRAND_ID,
      canvasId: CANVAS_ID,
      undoToken: 'undo-1',
    });
    expect(screen.queryByTestId('live-filter-skip')).toBeNull();
  });

  it('shows the question the parser asks, inline, with nothing to apply', async () => {
    routes[LIVE_FILTER_HTTP_PATHS.parse] = () => ({
      filter: liveCanvasFilter({}),
      question: 'Which campaign do you mean?',
      parsedBy: 'model',
    });
    render(<Page />);
    await readSentence('the good one');
    expect((await screen.findByTestId('live-filter-question')).textContent).toBe(
      'Which campaign do you mean?',
    );
    expect(screen.queryByTestId('live-filter-apply')).toBeNull();
  });

  it('says the Backend refusal in its own words', async () => {
    routes[LIVE_FILTER_HTTP_PATHS.apply] = () => {
      throw new ApiError('denied', 403, undefined, {
        error: 'live_role_required',
        message: 'Only operators can change this canvas.',
      });
    };
    render(<Page />);
    await readSentence('Meta');
    fireEvent.click(await screen.findByTestId('live-filter-apply'));
    expect((await screen.findByTestId('live-filter-error')).textContent).toBe(
      'Only operators can change this canvas.',
    );
  });

  it('read-only shows the applied chips with no input and no remove', async () => {
    routes[LIVE_FILTER_HTTP_PATHS.active] = () => ({
      filter: META_LAST_MONTH,
      undoToken: 'undo-0',
      appliedAt: '2026-12-01T00:00:00Z',
    });
    render(<Page readOnly />);
    await screen.findByTestId('live-filter-applied-chips');
    expect(screen.queryByTestId('live-filter-input')).toBeNull();
    expect(screen.queryByTestId('live-filter-chip-remove')).toBeNull();
    expect(screen.queryByTestId('live-filter-undo')).toBeNull();
  });
});
