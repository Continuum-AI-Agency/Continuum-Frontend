// A board filter saved with the canvas (stage 6.3): Now reads through a filter, the person saves
// it as a named canvas ("Guardar este lienzo") and the saved copy opens with the same chips, read
// from the Backend's kept filter for that canvas. Opening Now again shows Now's own. Stand-in: the
// HTTP client, answering the save and the per-canvas active filter from the test's own table.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_FILTER_HTTP_PATHS,
  type LiveCanvasFilter,
  liveCanvasFilter,
  liveHttpPath,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { BRAND_ID, CANVAS_ID as NOW_ID } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const SAVED_ID = '00000000-0000-4000-8000-0000000000c2';
const META_LAST_MONTH = liveCanvasFilter({ window: 'last_month', platforms: ['meta'] });

/** What the Backend keeps per canvas: Now's filter, and once saved, the copy's. */
const kept = new Map<string, LiveCanvasFilter>([[NOW_ID, META_LAST_MONTH]]);
const savedBodies: unknown[] = [];

mock.module('@/lib/api/http', () => {
  const request = async (options: { path: string; method?: string; body?: unknown }) => {
    const [path, query = ''] = options.path.split('?');
    if (path === LIVE_FILTER_HTTP_PATHS.active) {
      const canvasId = new URLSearchParams(query).get('canvasId') ?? '';
      return { filter: kept.get(canvasId) ?? null, undoToken: null, appliedAt: null };
    }
    if (path === liveHttpPath('canvases') && options.method === 'POST') {
      savedBodies.push(options.body);
      const filter = kept.get(NOW_ID);
      if (filter) kept.set(SAVED_ID, filter);
      return {
        canvas: {
          id: SAVED_ID,
          brandId: BRAND_ID,
          name: 'Meta, last month',
          kind: 'saved',
          locked: false,
          moduleIds: [],
          turn: 0,
          createdBy: null,
          createdAt: '2026-12-13T00:00:00.000Z',
          updatedAt: '2026-12-13T00:00:00.000Z',
        },
      };
    }
    // Anything else the page reads (the canvases list) stays open: it is not under test.
    return new Promise(() => {});
  };
  return { request, http: { request } };
});
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));

const messages = {
  dashboard: (await import('../../../../messages/dashboard/en.json')).default,
  common: (await import('../../../../messages/common/en.json')).default,
};

let LiveFilterBar: typeof import('../filters/LiveFilterBar').LiveFilterBar;
let SaveCanvasDialog: typeof import('./CanvasNameDialog').SaveCanvasDialog;
beforeAll(async () => {
  ({ LiveFilterBar } = await import('../filters/LiveFilterBar'));
  ({ SaveCanvasDialog } = await import('./CanvasNameDialog'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

/** The shell's part under test: the canvas shown, its filter line, and the save dialog. */
function Page() {
  const [canvasId, setCanvasId] = useState(NOW_ID);
  const [open, setOpen] = useState(false);
  return (
    <>
      <p data-testid="shown">{canvasId}</p>
      <button type="button" onClick={() => setOpen(true)}>
        save-canvas
      </button>
      <button type="button" onClick={() => setCanvasId(NOW_ID)}>
        open-now
      </button>
      <LiveFilterBar brandId={BRAND_ID} canvasId={canvasId} />
      <SaveCanvasDialog
        brandId={BRAND_ID}
        open={open}
        onOpenChange={setOpen}
        onSaved={setCanvasId}
      />
    </>
  );
}

const appliedChips = async () =>
  within(await screen.findByTestId('live-filter-applied-chips'))
    .getAllByTestId('live-filter-chip')
    .map((chip) => chip.dataset.chip);

describe('a filter saved with the canvas', () => {
  it('opening the saved canvas restores its chips', async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <Page />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(await appliedChips()).toEqual(['window', 'platform:meta']);

    fireEvent.click(screen.getByText('save-canvas'));
    fireEvent.change(await screen.findByLabelText(messages.dashboard.live_canvases_name), {
      target: { value: 'Meta, last month' },
    });
    fireEvent.click(screen.getByRole('button', { name: messages.dashboard.live_canvases_save }));

    await waitFor(() => expect(screen.getByTestId('shown').textContent).toBe(SAVED_ID));
    expect(savedBodies).toEqual([
      { brandId: BRAND_ID, name: 'Meta, last month', locked: false, boardVisibility: 'private' },
    ]);
    expect(await appliedChips()).toEqual(['window', 'platform:meta']);
    expect(screen.getByText('Last month')).toBeTruthy();
  });

  it('a saved canvas without a kept filter opens with no chips', async () => {
    kept.clear();
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <LiveFilterBar brandId={BRAND_ID} canvasId={SAVED_ID} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    await screen.findByTestId('live-filter-input');
    await waitFor(() => expect(screen.queryByTestId('live-filter-applied-chips')).toBeNull());
  });
});
