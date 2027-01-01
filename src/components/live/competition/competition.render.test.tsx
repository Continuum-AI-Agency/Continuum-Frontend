// The competitor wall, drawn from shape fixtures (invented data: the Frontend repo is public): ads
// in the Backend's order with the probable winners flagged, the brand's own beside them, the new
// launches banner, the honest empty states with their button to track a competitor, the filter
// controls, the header button's dot and the sheet's one-time launch record.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import { EMPTY_WALL, SYNTHETIC_BRAND_ID, SYNTHETIC_WALL } from './__fixtures__/wall';
import type * as CompetitionModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const requests: Array<{ path: string; method?: string }> = [];
let wallAnswer: unknown = SYNTHETIC_WALL;

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method }: { path: string; method?: string }) => {
    requests.push({ path, method });
    if (path.startsWith('/api/live/competition/alerts')) {
      return { windowDays: 7, launches: [], recorded: 0 };
    }
    if (path.startsWith('/api/live/competition/wall')) return wallAnswer;
    throw new Error(`unexpected request ${path}`);
  },
}));

let Competition: typeof CompetitionModule;
beforeAll(async () => {
  Competition = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  requests.length = 0;
  wallAnswer = SYNTHETIC_WALL;
});

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={
          locale === 'es'
            ? { common: commonEs, dashboard: dashboardEs }
            : { common: commonEn, dashboard: dashboardEn }
        }
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('CompetitionWallView', () => {
  it('draws the ads in the answer’s order, flags probable winners and new launches', () => {
    render(
      <Providers>
        <Competition.CompetitionWallView
          filters={{}}
          onFilters={() => undefined}
          wall={SYNTHETIC_WALL}
        />
      </Providers>,
    );
    const cards = screen.getAllByTestId('competition-ad');
    expect(cards.map((card) => card.getAttribute('data-days'))).toEqual(['120', '31', '12', '2']);
    expect(cards.map((card) => card.getAttribute('data-winner'))).toEqual([
      'true',
      'true',
      'false',
      'false',
    ]);
    expect(cards.map((card) => card.getAttribute('data-new'))).toEqual([
      'false',
      'false',
      'false',
      'true',
    ]);
    expect(within(cards[0] as HTMLElement).getByText('Probable ganador')).toBeTruthy();
    expect(within(cards[0] as HTMLElement).getByText('120 días')).toBeTruthy();
    expect(
      within(cards[0] as HTMLElement)
        .getByRole('link')
        .getAttribute('href'),
    ).toContain('ads/library');
  });

  it('puts the brand’s own ads beside them', () => {
    render(
      <Providers>
        <Competition.CompetitionWallView
          filters={{}}
          onFilters={() => undefined}
          wall={SYNTHETIC_WALL}
        />
      </Providers>,
    );
    const own = screen.getByTestId('competition-own-ads');
    expect(within(own).getByText('Anuncio propio uno')).toBeTruthy();
    expect(within(own).getByText(/Gasto 30 días/)).toBeTruthy();
  });

  // Money on the wall reads as every Live figure does (symbol, ISO code, Mexico's marks in
  // Spanish), never in the browser's own locale ("MX$1,500", "1.500 $").
  it('spells the own ads’ spend with the shared Live money form', async () => {
    render(
      <Providers>
        <Competition.CompetitionWallView
          filters={{}}
          onFilters={() => undefined}
          wall={SYNTHETIC_WALL}
        />
      </Providers>,
    );
    const own = screen.getByTestId('competition-own-ads');
    expect(within(own).getByText('Gasto 30 días: $1,500 MXN')).toBeTruthy();
    const { ownAdReference } = await import('./CompetitionWall');
    const reference = ownAdReference(
      SYNTHETIC_BRAND_ID,
      SYNTHETIC_WALL.own[0] as (typeof SYNTHETIC_WALL.own)[number],
      'en',
    );
    expect(reference.figure).toBe('Gasto 30 días: $1,500 MXN');
  });

  it('announces the new launches, by competitor', () => {
    render(
      <Providers>
        <Competition.CompetitionWallView
          filters={{}}
          onFilters={() => undefined}
          wall={SYNTHETIC_WALL}
        />
      </Providers>,
    );
    const banner = screen.getByTestId('competition-new-banner');
    expect(banner.getAttribute('data-count')).toBe('3');
    expect(within(banner).getByText(/3 anuncios nuevos de 2 competidores/)).toBeTruthy();
    expect(within(banner).getByText('Beta Fit · 2')).toBeTruthy();
  });

  it('says a quiet week when nothing launched', () => {
    render(
      <Providers locale="en">
        <Competition.CompetitionWallView
          filters={{}}
          onFilters={() => undefined}
          wall={{ ...SYNTHETIC_WALL, fresh: { windowDays: 7, count: 0, byCompetitor: [] } }}
        />
      </Providers>,
    );
    expect(screen.getByTestId('competition-quiet').textContent).toContain(
      'No competitor launched ads',
    );
  });

  it('offers a filter for competitor, format and angle, and clears them', () => {
    const changes: unknown[] = [];
    render(
      <Providers>
        <Competition.CompetitionWallView
          filters={{ competitorId: 'competitor-beta-fit' }}
          onFilters={(next) => changes.push(next)}
          wall={SYNTHETIC_WALL}
        />
      </Providers>,
    );
    expect(screen.getByTestId('competition-filter-competitor')).toBeTruthy();
    expect(screen.getByTestId('competition-filter-format')).toBeTruthy();
    expect(screen.getByTestId('competition-filter-angle')).toBeTruthy();
    fireEvent.click(screen.getByText('Quitar filtros'));
    expect(changes).toEqual([{}]);
  });

  it('with no tracked competitor, says so and links to Brand Spy', () => {
    render(
      <Providers>
        <Competition.CompetitionWallView
          filters={{}}
          onFilters={() => undefined}
          wall={EMPTY_WALL}
        />
      </Providers>,
    );
    expect(screen.getByTestId('competition-empty').textContent).toContain(
      'Todavía no sigues a ningún competidor',
    );
    expect(screen.getByTestId('competition-track').getAttribute('href')).toContain(
      '/competitor-spy',
    );
    expect(screen.queryByTestId('competition-ads')).toBeNull();
  });

  it('with competitors but no active ads, does not offer to track another', () => {
    render(
      <Providers>
        <Competition.CompetitionWallView
          filters={{}}
          onFilters={() => undefined}
          wall={{ ...EMPTY_WALL, trackedCompetitors: 2 }}
        />
      </Providers>,
    );
    expect(screen.getByTestId('competition-empty').textContent).toContain('Sin anuncios activos');
    expect(screen.queryByTestId('competition-track')).toBeNull();
  });

  it('a filter that matches nothing says so and keeps the filters', () => {
    render(
      <Providers locale="en">
        <Competition.CompetitionWallView
          filters={{ format: 'carousel' }}
          onFilters={() => undefined}
          wall={{ ...SYNTHETIC_WALL, ads: [], matching: 0, own: [] }}
        />
      </Providers>,
    );
    expect(screen.getByTestId('competition-empty').textContent).toContain(
      'No ad matches the filter',
    );
    expect(screen.getByTestId('competition-filter-format')).toBeTruthy();
  });
});

describe('CompetitionWall', () => {
  it('reads the wall for the brand and draws it', async () => {
    render(
      <Providers>
        <Competition.CompetitionWall brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getAllByTestId('competition-ad')).toHaveLength(4));
    expect(requests[0]?.path).toContain(`brandId=${SYNTHETIC_BRAND_ID}`);
    expect(requests[0]?.path).toContain('locale=es');
  });
});

describe('CompetitionButton', () => {
  it('shows a dot and the count when a competitor launched ads', async () => {
    render(
      <Providers>
        <Competition.CompetitionButton brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    const button = screen.getByTestId('competition-button');
    await waitFor(() => expect(button.getAttribute('data-fresh')).toBe('3'));
    expect(button.getAttribute('aria-label')).toContain('3 anuncios nuevos');
  });

  it('shows no count in a quiet week, and opening the sheet records the launches once', async () => {
    wallAnswer = { ...SYNTHETIC_WALL, fresh: { windowDays: 7, count: 0, byCompetitor: [] } };
    render(
      <Providers>
        <Competition.CompetitionButton brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    const button = screen.getByTestId('competition-button');
    await waitFor(() => expect(requests.length).toBeGreaterThan(0));
    expect(button.getAttribute('data-fresh')).toBe('0');
    expect(requests.some((r) => r.method === 'POST')).toBe(false);
    fireEvent.click(button);
    await waitFor(() =>
      expect(
        requests.filter((r) => r.path === '/api/live/competition/alerts' && r.method === 'POST'),
      ).toHaveLength(1),
    );
  });
});

describe('a wall ad handed to the Live chat', () => {
  it('"Preguntar a Jaina" sends the ad as a typed reference, and the card drags the same reference', async () => {
    const { LIVE_REFERENCE_EVENT } = await import('../composer/references');
    const { LIVE_REFERENCE_MIME, parseLiveReference } = await import('@continuum/contracts');
    const sent: unknown[] = [];
    const listen = (event: Event) => sent.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_REFERENCE_EVENT, listen);
    try {
      render(
        <Providers>
          <Competition.CompetitionWallView
            filters={{}}
            onFilters={() => undefined}
            wall={SYNTHETIC_WALL}
          />
        </Providers>,
      );
      const card = screen.getAllByTestId('competition-ad')[0] as HTMLElement;
      fireEvent.click(within(card).getByTestId('competition-ask-jaina'));
      const reference = parseLiveReference(sent[0]);
      expect(reference).toMatchObject({
        kind: 'competitor_ad',
        brandId: SYNTHETIC_WALL.brandId,
        id: SYNTHETIC_WALL.ads[0]?.id,
        daysActive: 120,
        probableWinner: true,
      });

      expect(card.getAttribute('draggable')).toBe('true');
      const carried: Record<string, string> = {};
      fireEvent.dragStart(card, {
        dataTransfer: {
          setData: (type: string, value: string) => {
            carried[type] = value;
          },
          effectAllowed: 'none',
        },
      });
      expect(parseLiveReference(carried[LIVE_REFERENCE_MIME])).toEqual(reference);
      // No link rides on the drag: a link dropped on the canvas would start a remake.
      expect(Object.keys(carried)).toEqual([LIVE_REFERENCE_MIME]);

      const own = screen.getAllByTestId('competition-own-ad')[0] as HTMLElement;
      fireEvent.click(within(own).getByTestId('competition-ask-jaina'));
      expect(parseLiveReference(sent[1])).toMatchObject({ kind: 'own_ad' });
    } finally {
      window.removeEventListener(LIVE_REFERENCE_EVENT, listen);
    }
  });
});

// A competitor's video showed a blank frame until it loaded: the wall had only the video file. The
// Backend now keeps the still Meta shows before the video plays (`posterUrl`).
describe('a competitor video', () => {
  const [first, ...rest] = SYNTHETIC_WALL.ads;
  const VIDEO_WALL = {
    ...SYNTHETIC_WALL,
    ads: [
      {
        ...(first as (typeof SYNTHETIC_WALL.ads)[number]),
        creativeUrl: 'https://example.com/ad-1.mp4',
        posterUrl: 'https://example.com/ad-1.poster',
      },
      ...rest,
    ],
  };

  it('shows its poster frame before it plays', () => {
    render(
      <Providers>
        <Competition.CompetitionWallView filters={{}} onFilters={() => undefined} wall={VIDEO_WALL} />
      </Providers>,
    );
    const card = screen.getAllByTestId('competition-ad')[0] as HTMLElement;
    const video = card.querySelector('video');
    expect(video?.getAttribute('src')).toBe('https://example.com/ad-1.mp4');
    expect(video?.getAttribute('poster')).toBe('https://example.com/ad-1.poster');
  });

  it('hands the chat its poster as the picture, never the video file', async () => {
    const { LIVE_REFERENCE_EVENT } = await import('../composer/references');
    const { parseLiveReference } = await import('@continuum/contracts');
    const sent: unknown[] = [];
    const listen = (event: Event) => sent.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_REFERENCE_EVENT, listen);
    try {
      render(
        <Providers>
          <Competition.CompetitionWallView
            filters={{}}
            onFilters={() => undefined}
            wall={VIDEO_WALL}
          />
        </Providers>,
      );
      const card = screen.getAllByTestId('competition-ad')[0] as HTMLElement;
      fireEvent.click(within(card).getByTestId('competition-ask-jaina'));
      expect(parseLiveReference(sent[0])).toMatchObject({
        kind: 'competitor_ad',
        thumbnailUrl: 'https://example.com/ad-1.poster',
      });
    } finally {
      window.removeEventListener(LIVE_REFERENCE_EVENT, listen);
    }
  });
});
