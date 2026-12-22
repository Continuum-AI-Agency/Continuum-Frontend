// The canvas's lede and the frame's stage-6 lines, drawn from the gallery's invented canvas in the
// offline harness (no Backend: the HTTP client records any call and refuses it). The lede shows
// the applied filter as chips and Jaina's first open suggestion on one line with "+1 more" that
// unfolds the other; a frame names its suggestion and why the filter skipped it; nothing is read.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveModule } from '@continuum/contracts';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const requested: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET' }: { path: string; method?: string }) => {
    requested.push(`${method} ${path}`);
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));

let CanvasLede: typeof import('./CanvasLede').CanvasLede;
let LiveModuleFrame: typeof import('./LiveModuleFrame').LiveModuleFrame;
let harness: typeof import('../shell/LiveFrameHarness');
let gallery: typeof import('../__gallery__/canvas');
let filterKeys: typeof import('@/lib/live/filters').liveFilterQueryKeys;
let suggestionKeys: typeof import('@/lib/live/suggestions').liveSuggestionsQueryKeys;
beforeAll(async () => {
  MotionGlobalConfig.skipAnimations = true;
  ({ CanvasLede } = await import('./CanvasLede'));
  ({ LiveModuleFrame } = await import('./LiveModuleFrame'));
  harness = await import('../shell/LiveFrameHarness');
  gallery = await import('../__gallery__/canvas');
  ({ liveFilterQueryKeys: filterKeys } = await import('@/lib/live/filters'));
  ({ liveSuggestionsQueryKeys: suggestionKeys } = await import('@/lib/live/suggestions'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  requested.length = 0;
});

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

function draw(children: ReactNode, seeded = true) {
  const client = harness.createHarnessQueryClient();
  const { modules } = gallery.galleryCanvas('en');
  const canvasId = gallery.galleryCanvasId('en');
  const brandId = harness.LIVE_HARNESS_BRAND_ID;
  if (seeded) {
    const lede = gallery.galleryLede('en', modules);
    const updatedAt = Date.now() + 60 * 60_000;
    client.setQueryData(filterKeys.state(brandId, canvasId), lede.filter, { updatedAt });
    client.setQueryData(suggestionKeys.list(brandId, 'en'), lede.suggestions, { updatedAt });
  }
  return render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <harness.LiveFrameHarness client={client} shownCanvasId={canvasId}>
        {children}
      </harness.LiveFrameHarness>
    </NextIntlClientProvider>,
  );
}

const moduleOfType = (type: string): LiveModule => {
  const found = gallery.galleryCanvas('en').modules.find((module) => module.type === type);
  if (!found) throw new Error(`the gallery canvas has no ${type}`);
  return found;
};

describe('CanvasLede', () => {
  it('draws the applied filter and one suggestion line, then unfolds the rest', () => {
    const view = draw(<CanvasLede />);
    const chips = within(view.getByTestId('live-filter-applied-chips')).getAllByTestId(
      'live-filter-chip',
    );
    expect(chips.map((chip) => chip.textContent)).toEqual(['Meta', 'Last 30 days']);
    expect(view.getByTestId('live-filter-toggle').getAttribute('aria-expanded')).toBe('false');

    expect(view.getAllByTestId('live-suggestion')).toHaveLength(1);
    const more = view.getByTestId('live-suggestions-more');
    expect(more.textContent).toBe('+1 more');
    fireEvent.click(more);
    expect(view.getAllByTestId('live-suggestion')).toHaveLength(2);
    expect(view.getByTestId('live-suggestions-more').textContent).toBe('Show less');
    expect(requested).toEqual([]);
  });

  it('offline with nothing seeded draws nothing and reads nothing', () => {
    const view = draw(<CanvasLede />, false);
    expect(view.queryByTestId('live-filter')).toBeNull();
    expect(view.queryByTestId('live-suggestions')).toBeNull();
    expect(requested).toEqual([]);
  });
});

describe('LiveModuleFrame stage-6 lines', () => {
  const body = () => null;

  it('names the suggestion that targets the module', () => {
    const view = draw(
      <LiveModuleFrame module={moduleOfType('funnel-to-sale')} renderBody={body} state="active" />,
    );
    expect(view.getByTestId('live-suggestion-marker').textContent).toContain(
      'Leads to sale dropped 18%',
    );
    expect(view.queryByTestId('live-filter-skip')).toBeNull();
    expect(requested).toEqual([]);
  });

  it('says why the canvas filter did not reach the module', () => {
    const view = draw(
      <LiveModuleFrame
        module={moduleOfType('competitor-moves')}
        renderBody={body}
        state="active"
      />,
    );
    expect(view.getByTestId('live-filter-skip').textContent).toContain(
      'cannot be filtered by platform',
    );
    expect(view.queryByTestId('live-suggestion-marker')).toBeNull();
  });

  it('draws neither line on a module nothing points at', () => {
    const view = draw(
      <LiveModuleFrame module={moduleOfType('home-goal')} renderBody={body} state="active" />,
    );
    expect(view.queryByTestId('live-suggestion-marker')).toBeNull();
    expect(view.queryByTestId('live-filter-skip')).toBeNull();
  });
});
