// The creative canvas drawn the way a person sees it (happy-dom): the wall arriving page by page,
// tiles bordered by their verdict and greyed when fatigued, a video asking for its source on hover,
// a piece's sheet with "Preguntar sobre esto", the life bar's red-zone Action going to the inbox,
// and the locked upsell card. The Backend is replaced at creativesApi; every payload is an invented
// shape fixture (./__fixtures__/creatives.ts) parsed by its contracts schema first.

import { afterAll, afterEach, beforeAll, describe, expect, it, mock, spyOn } from 'bun:test';
import {
  type CreativePiece,
  creativeRenewalResponseSchema,
  creativeUpsellResponseSchema,
  creativeWallResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { LiveSelectionProvider } from '@/components/live/ask';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import { LiveModuleBody } from '../now/LiveModuleBody';
import { moduleBodyPartsToLoad } from '../now/moduleBodies';
import {
  lifeOf,
  moduleFor,
  pieceOf,
  SYNTHETIC_BRAND,
  upsellCard,
  wallPage,
} from './__fixtures__/creatives';
import { creativesApi } from './api';
import { CreativeWall } from './CreativeWall';
import { LifeBar } from './LifeBar';
import { hasCreativesBody } from './LiveCreativesBody';
import { packWall, spanOf } from './pack';
import { UpsellCard } from './UpsellCard';

const push = mock((_path: string) => {});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/dashboard',
  useSearchParams: () => new URLSearchParams(),
}));
afterEach(cleanup);

// happy-dom has no layout: the wall's scroll box reports the size it gets on the canvas (the
// virtualizer reads offsetWidth/offsetHeight), so it mounts the shelves a person would see. Every
// other element keeps happy-dom's 0×0.
const WALL_BOX = { offsetWidth: 720, offsetHeight: 640 } as const;
const restores: Array<() => void> = [];
beforeAll(() => {
  for (const key of ['offsetWidth', 'offsetHeight'] as const) {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key);
    Object.defineProperty(HTMLElement.prototype, key, {
      configurable: true,
      get(this: HTMLElement) {
        if (this.getAttribute('data-testid') === 'creative-wall-scroll') return WALL_BOX[key];
        return original?.get ? original.get.call(this) : 0;
      },
    });
    restores.push(() => {
      if (original) Object.defineProperty(HTMLElement.prototype, key, original);
    });
  }
});
afterAll(() => {
  for (const restore of restores) restore();
});

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: 'es' | 'en' }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ dashboard: locale === 'en' ? dashboardEn : dashboardEs }}
      timeZone="UTC"
      onError={() => {}}
    >
      <QueryClientProvider client={client}>
        <LiveSelectionProvider locale="es">{children}</LiveSelectionProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

describe('packWall', () => {
  const pieces = [1000, 600, 300, 120, 90, 60, 40, 20, 10, 5].map((spend, i) => ({
    key: `p${i}`,
    spend,
  }));

  it('sizes by spend: 3 cells from half the top, 2 from 15 %, else 1', () => {
    expect(spanOf(1000, 1000, 8)).toBe(3);
    expect(spanOf(500, 1000, 8)).toBe(3);
    expect(spanOf(200, 1000, 8)).toBe(2);
    expect(spanOf(100, 1000, 8)).toBe(1);
    expect(spanOf(1000, 1000, 2)).toBe(1);
  });

  it('places every piece once, inside its shelf, with no two tiles on one cell', () => {
    const shelves = packWall(pieces, 8);
    expect(shelves.flatMap((s) => s.tiles.map((t) => t.key)).sort()).toEqual(
      pieces.map((p) => p.key).sort(),
    );
    for (const shelf of shelves) {
      const cells = new Set<string>();
      for (const tile of shelf.tiles) {
        expect(tile.column + tile.span).toBeLessThanOrEqual(8);
        expect(tile.row + tile.span).toBeLessThanOrEqual(shelf.height);
        for (let x = tile.column; x < tile.column + tile.span; x += 1)
          for (let y = tile.row; y < tile.row + tile.span; y += 1) {
            const cell = `${x}:${y}`;
            expect(cells.has(cell)).toBe(false);
            cells.add(cell);
          }
      }
    }
  });

  it('is prefix-stable: a next page only touches the last shelf', () => {
    const before = packWall(pieces.slice(0, 6), 8);
    const after = packWall(pieces, 8);
    expect(after.slice(0, before.length - 1)).toEqual(before.slice(0, -1));
  });
});

describe('CreativeWall', () => {
  it('draws the first page at once and the next pages as they land, up to the whole wall', async () => {
    const first = Array.from({ length: 24 }, (_, i) => pieceOf(i));
    const second = Array.from({ length: 6 }, (_, i) =>
      pieceOf(24 + i, i === 0 ? { fatigued: true, life: lifeOf({ score: 20, zone: 'red' }) } : {}),
    );
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const wall = spyOn(creativesApi, 'wall').mockImplementation(async (_brand, options) => {
      if (options.cursor === 0) return creativeWallResponseSchema.parse(wallPage(first, 0, 30));
      await gate;
      return creativeWallResponseSchema.parse(wallPage(second, 24, 30));
    });
    const view = render(
      <Providers>
        <CreativeWall module={moduleFor('creative-wall')} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() => expect(view.getByTestId('creative-wall')).toBeTruthy());
    expect(view.getByTestId('creative-wall-status').textContent).toContain('24 de 30');
    expect(view.getAllByTestId('creative-tile').length).toBeGreaterThan(0);
    await act(async () => release());
    await waitFor(() =>
      expect(view.getByTestId('creative-wall-status').textContent).toContain(
        '30 de 30 piezas activas',
      ),
    );
    expect(wall).toHaveBeenCalledTimes(2);
    const tone = new Map(
      [...first, ...second].map((piece) => [piece.adId, piece.performance.tone]),
    );
    const tiles = view.getAllByTestId('creative-tile');
    expect(
      tiles.every(
        (tile) =>
          tile.getAttribute('data-tone') === tone.get(tile.getAttribute('data-ad-id') ?? ''),
      ),
    ).toBe(true);
    wall.mockRestore();
  });

  it('greys a fatigued piece, and a video asks for its source on hover and plays muted', async () => {
    const pieces = [
      pieceOf(0),
      pieceOf(1, { fatigued: true, life: lifeOf({ score: 20, zone: 'red' }) }),
    ];
    const wall = spyOn(creativesApi, 'wall').mockResolvedValue(
      creativeWallResponseSchema.parse(wallPage(pieces, 0, 2)),
    );
    const media = spyOn(creativesApi, 'media').mockResolvedValue({
      adId: '9000',
      videoId: 'v9000',
      mediaUrl: 'https://example.test/video/9000.mp4',
      posterUrl: null,
      length: 12,
    });
    const view = render(
      <Providers>
        <CreativeWall module={moduleFor('creative-wall')} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() => expect(view.getAllByTestId('creative-tile')).toHaveLength(2));
    const [videoTile, fatiguedTile] = view.getAllByTestId('creative-tile');
    expect(fatiguedTile?.hasAttribute('data-fatigued')).toBe(true);
    expect(fatiguedTile?.querySelector('img')?.className).toContain('grayscale');
    fireEvent.mouseEnter(videoTile as HTMLElement);
    await waitFor(() => expect(view.getByTestId('creative-tile-video')).toBeTruthy());
    const video = view.getByTestId('creative-tile-video') as HTMLVideoElement;
    expect(video.muted).toBe(true);
    expect(media).toHaveBeenCalledWith(SYNTHETIC_BRAND, '9000', 'es');
    wall.mockRestore();
    media.mockRestore();
  });

  it('a tap opens the sheet with its figures and "Preguntar sobre esto" points at the ad', async () => {
    const wall = spyOn(creativesApi, 'wall').mockResolvedValue(
      creativeWallResponseSchema.parse(wallPage([pieceOf(1)], 0, 1)),
    );
    const view = render(
      <Providers>
        <CreativeWall module={moduleFor('creative-wall')} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() => expect(view.getAllByTestId('creative-tile')).toHaveLength(1));
    fireEvent.click(view.getByTestId('creative-tile'));
    const ask = await waitFor(() => view.getByTestId('creative-ask'));
    expect(view.getAllByText('Costo por conversación').length).toBeGreaterThan(0);
    expect(view.getByText('Promedio del muro: Costo por conversación')).toBeTruthy();
    expect(view.getByTestId('creative-verdict').textContent).toContain('el promedio');
    const lookup = spyOn(creativesApi, 'canvasSource').mockResolvedValue({
      adId: pieceOf(1).adId,
      target: null,
      source: {
        nodeId: 'original',
        roomId: crypto.randomUUID(),
        versionId: crypto.randomUUID(),
        assetId: crypto.randomUUID(),
        kind: 'image',
      },
    });
    fireEvent.click(view.getByTestId('creative-canvas'));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(lookup).toHaveBeenCalledWith(SYNTHETIC_BRAND, pieceOf(1).adId, pieceOf(1).adAccountId);
    expect(push.mock.calls[0]?.[0]).toContain('focusNodeId=original');
    lookup.mockRestore();
    fireEvent.click(ask);
    await waitFor(() => expect(ask.getAttribute('aria-pressed')).toBe('true'));
    wall.mockRestore();
  });

  it('says the Backend’s reason when the brand has no Meta account', async () => {
    const wall = spyOn(creativesApi, 'wall').mockResolvedValue({
      status: 'missing',
      reasonCode: 'no_ad_account',
      reason: 'La marca no tiene una cuenta publicitaria de Meta conectada.',
      source: { surface: 'http', endpoint: '/api/live/creatives/wall' },
    });
    const view = render(
      <Providers>
        <CreativeWall module={moduleFor('creative-wall')} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() =>
      expect(view.getByTestId('creative-wall-missing').textContent).toContain('Meta'),
    );
    wall.mockRestore();
  });
});

describe('LifeBar', () => {
  const red = (backing: 'recommendation' | 'none'): CreativePiece =>
    pieceOf(3, {
      fatigued: true,
      life: lifeOf({
        score: 22,
        zone: 'red',
        penalties: { frequency: 38, drop: 40 },
        suggestion:
          backing === 'recommendation'
            ? {
                kind: 'creative_refresh',
                backing,
                optimizerKind: 'creative_refresh',
                recommendationId: '11111111-1111-4111-8111-111111111111',
                portfolioId: '22222222-2222-4222-8222-222222222222',
                optimizerReason: 'CTR cae y CPA sube',
              }
            : { kind: 'audience_expand', backing, reason: 'Este ad set no está en un portafolio.' },
      }),
    });

  it('in the red zone sends the Optimizer’s renewal to the inbox', async () => {
    const piece = red('recommendation');
    const renewal = spyOn(creativesApi, 'renewal').mockResolvedValue(
      creativeRenewalResponseSchema.parse({
        status: 'open_task',
        suggestion: piece.life.suggestion,
      }),
    );
    const view = render(
      <Providers>
        <LifeBar piece={piece} brandId={SYNTHETIC_BRAND} locale="es" />
      </Providers>,
    );
    expect(view.getByTestId('creative-life').getAttribute('data-zone')).toBe('red');
    expect(view.getByText('−38 por frecuencia', { exact: false })).toBeTruthy();
    fireEvent.click(view.getByText('Enviar a la bandeja'));
    await waitFor(() => expect(renewal).toHaveBeenCalledWith(SYNTHETIC_BRAND, piece.adId, 'es'));
    await waitFor(() => expect(view.getByRole('status').textContent).toContain('tarea'));
    renewal.mockRestore();
  });

  it('with nothing behind it says why, and offers no button', () => {
    const view = render(
      <Providers>
        <LifeBar piece={red('none')} brandId={SYNTHETIC_BRAND} locale="es" />
      </Providers>,
    );
    expect(view.getByTestId('creative-renewal').textContent).toContain('portafolio');
    expect(view.queryByText('Enviar a la bandeja')).toBeNull();
  });
});

describe('UpsellCard', () => {
  it('shows the real plan and price over a generic preview that carries no data', () => {
    const card = creativeUpsellResponseSchema.parse(upsellCard());
    const view = render(
      <Providers>
        <UpsellCard card={card} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    expect(view.getByTestId('upsell-activate').textContent).toContain('Trends+');
    expect(view.getByTestId('upsell-activate').textContent).toContain('9.99');
    const preview = view.getByTestId('upsell-generic-preview');
    expect(preview.textContent).toBe('');
    expect(preview.getAttribute('aria-hidden')).toBe('true');
  });

  it('out of credits offers a top-up', () => {
    const card = creativeUpsellResponseSchema.parse(
      upsellCard({
        kind: 'buy_credits',
        product: 'studio',
        planCode: null,
        planName: null,
        monthlyPriceUsd: null,
      }),
    );
    const view = render(
      <Providers locale="en">
        <UpsellCard card={card} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    expect(view.getByTestId('upsell-credits').textContent).toContain('Buy credits');
  });

  it('the client’s card (locked, nothing to buy) names no plan and offers no checkout', () => {
    const card = creativeUpsellResponseSchema.parse(
      upsellCard({
        kind: null,
        product: null,
        productName: null,
        planCode: null,
        planName: null,
        monthlyPriceUsd: null,
        current: { billingLive: false, planCode: '', products: [], creditsAvailable: null },
        creditPack: { credits: 0, priceUsd: 0 },
        message: 'Esto todavía no está activo para la marca. Tu agencia puede activarlo.',
      }),
    );
    const view = render(
      <Providers>
        <UpsellCard card={card} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    const text = view.getByTestId('upsell-card').textContent ?? '';
    expect(text).toContain('Todavía no está activo');
    expect(text).toContain('Tu agencia puede activarlo.');
    expect(text).not.toMatch(/plan|cr[eé]dit|USD|Escr[ií]benos/i);
    expect(view.queryByRole('button')).toBeNull();
    expect(view.queryByRole('link')).toBeNull();
  });
});

describe('hasCreativesBody', () => {
  it('takes the ready wall and life modules, and any module refused for want of a plan', () => {
    expect(hasCreativesBody(moduleFor('creative-wall'))).toBe(true);
    expect(hasCreativesBody(moduleFor('creative-life'))).toBe(true);
    expect(hasCreativesBody(moduleFor('creative-retention'))).toBe(false);
    expect(
      hasCreativesBody(
        moduleFor('listening-feed', {
          envelope: {
            status: 'missing',
            reasonCode: 'needs_plan',
            reason: 'plan',
            source: { surface: 'mcp', tool: 'listening_manage' },
          },
        }),
      ),
    ).toBe(true);
    expect(
      hasCreativesBody(
        moduleFor('creative-wall', {
          envelope: {
            status: 'pending',
            reasonCode: 'job_running',
            reason: 'x',
            source: { surface: 'http' },
          },
        }),
      ),
    ).toBe(false);
  });
});

// The frame's body router (now/LiveModuleBody) is what LiveModuleFrame draws on /dashboard: these
// prove the wall, the life bars and the upsell are reached through it, not only mounted directly.
describe('LiveModuleBody mounts the creative canvas', () => {
  // The creative body is a chunk of its own; the Now canvas loads it before its first draw.
  beforeAll(() =>
    Promise.all(moduleBodyPartsToLoad([moduleFor('creative-wall')]).map((part) => part.preload())),
  );
  const NEEDS_PLAN = moduleFor('listening-feed', {
    envelope: {
      status: 'missing',
      reasonCode: 'needs_plan',
      reason: 'plan',
      source: { surface: 'mcp', tool: 'listening_manage' },
    },
  });

  it('draws the whole wall for a ready creative-wall module', async () => {
    const wall = spyOn(creativesApi, 'wall').mockResolvedValue(
      creativeWallResponseSchema.parse(wallPage([pieceOf(0), pieceOf(1)], 0, 2)),
    );
    const view = render(
      <Providers>
        <LiveModuleBody module={moduleFor('creative-wall')} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() => expect(view.getByTestId('creative-wall')).toBeTruthy());
    await waitFor(() => expect(view.getAllByTestId('creative-tile')).toHaveLength(2));
    wall.mockRestore();
  });

  it('draws the life bars for a ready creative-life module', async () => {
    const wall = spyOn(creativesApi, 'wall').mockResolvedValue(
      creativeWallResponseSchema.parse(
        wallPage([pieceOf(0), pieceOf(1, { life: lifeOf({ score: 40, zone: 'yellow' }) })], 0, 2),
      ),
    );
    const view = render(
      <Providers>
        <LiveModuleBody module={moduleFor('creative-life')} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() => expect(view.getByTestId('creative-life-list')).toBeTruthy());
    const bars = view.getAllByTestId('creative-life');
    expect(bars).toHaveLength(2);
    // Least life first.
    expect(bars[0]?.getAttribute('data-zone')).toBe('yellow');
    wall.mockRestore();
  });

  it('the creative-life module reads, and finds nothing, with the shared Live states', async () => {
    let answer: (value: ReturnType<typeof creativeWallResponseSchema.parse>) => void = () => {};
    const wall = spyOn(creativesApi, 'wall').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const view = render(
      <Providers>
        <LiveModuleBody module={moduleFor('creative-life')} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() =>
      expect(view.getByTestId('creative-life-loading').getAttribute('data-live-state')).toBe(
        'loading',
      ),
    );
    expect(view.container.querySelector('[data-slot="skeleton"]:not(i)')).toBeNull();
    answer(creativeWallResponseSchema.parse(wallPage([], 0, 0)));
    await waitFor(() =>
      expect(view.getByTestId('creative-life-empty').getAttribute('data-live-state')).toBe('empty'),
    );
    wall.mockRestore();
  });

  it('draws the upsell for a module missing for want of a plan', async () => {
    const upsell = spyOn(creativesApi, 'upsell').mockResolvedValue(
      creativeUpsellResponseSchema.parse(upsellCard()),
    );
    const view = render(
      <Providers>
        <LiveModuleBody module={NEEDS_PLAN} brandId={SYNTHETIC_BRAND} />
      </Providers>,
    );
    await waitFor(() => expect(view.getByTestId('upsell-activate')).toBeTruthy());
    expect(upsell).toHaveBeenCalledWith(SYNTHETIC_BRAND, 'listening-feed', 'es');
    upsell.mockRestore();
  });
});
