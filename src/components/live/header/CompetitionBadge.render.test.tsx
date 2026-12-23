// The competition badge reads one count (GET /api/live/competition/fresh-count), never the wall;
// the wall loads only once its sheet opens. Stand-in: the HTTP client, answering by route.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { LIVE_COMPETITION_HTTP_PATHS } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';
const FRESH = '/api/live/competition/fresh-count';

const sent: string[] = [];
let fresh = { count: 3, since: '2026-12-06T00:00:00.000Z' };
mock.module('@/lib/api/http', () => {
  const request = ({ path }: { path: string }) => {
    sent.push(path);
    return path.startsWith(FRESH) ? Promise.resolve(fresh) : new Promise(() => {});
  };
  return { request, http: { request } };
});

const NAMESPACES = ['common', 'dashboard', 'competitor'] as const;
const messages = Object.fromEntries(
  await Promise.all(
    NAMESPACES.map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
);

let CompetitionBadge: typeof import('./CompetitionBadge').CompetitionBadge;
beforeAll(async () => {
  ({ CompetitionBadge } = await import('./CompetitionBadge'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  fresh = { count: 3, since: '2026-12-06T00:00:00.000Z' };
});

function Page() {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <CompetitionBadge brandId={BRAND} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('CompetitionBadge', () => {
  it('shows the fresh count from the count route, without reading the wall', async () => {
    render(<Page />);
    const button = screen.getByTestId('competition-button');
    await waitFor(() => expect(button.dataset.fresh).toBe('3'));
    expect(button.textContent).toContain('3');
    expect(sent).toEqual([`${FRESH}?brandId=${BRAND}`]);
  });

  it('a quiet week draws no count', async () => {
    fresh = { count: 0, since: '2026-12-06T00:00:00.000Z' };
    render(<Page />);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(screen.getByTestId('competition-button').dataset.fresh).toBe('0');
  });

  it('opening the sheet is what loads the wall', async () => {
    render(<Page />);
    await waitFor(() => expect(sent).toHaveLength(1));
    fireEvent.click(screen.getByTestId('competition-button'));
    await waitFor(() =>
      expect(sent.some((path) => path.startsWith(LIVE_COMPETITION_HTTP_PATHS.wall))).toBe(true),
    );
  });
});
