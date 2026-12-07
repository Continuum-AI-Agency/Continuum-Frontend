// The module frame, V3.1: like the demo's pieces, a card carries no always-visible filter chips.
// The Recipe's question stays on the card; its chips (metric, range, comparison) live in the
// card's "…" menu under "Adjust", and picking one there still changes the module. Driven by the
// Recipe answers recorded from a beta brand (recipe/__fixtures__/recipe.recorded.json); the HTTP
// client is the only stand-in.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  liveModuleSchema,
  liveRecipeChangeResponseSchema,
  liveRecipeSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import recordedJson from '../recipe/__fixtures__/recipe.recorded.json';
import type * as FrameModule from './LiveModuleFrame';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recorded = recordedJson as Record<string, unknown>;
const MODULE = liveModuleSchema.parse(recorded.module);
const RECIPE = liveRecipeSchema.parse(recorded.recipe);
const CHANGE = liveRecipeChangeResponseSchema.parse(recorded.change);

const sent: { path: string; method: string }[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET' }: { path: string; method?: string }) => {
    sent.push({ path, method });
    const url = new URL(path, 'http://x');
    const base = `/api/live/modules/${MODULE.id}/recipe`;
    if (method === 'GET' && url.pathname === base) return { recipe: RECIPE };
    if (method === 'POST' && url.pathname === `${base}/change`) return CHANGE;
    throw new ApiError(`${method} ${url.pathname} is not served here`, 404);
  };
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'es' }),
}));

let LiveModuleFrame: typeof FrameModule.LiveModuleFrame;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ LiveModuleFrame } = await import('./LiveModuleFrame'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/es.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={messages}>
        <LiveContextProvider
          value={{ brandId: MODULE.brandId, canvasId: null, canvasLocked: false }}
        >
          {children}
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('LiveModuleFrame — the filter chips live in the "…" menu', () => {
  it('the card keeps the question and hides the chips; the menu carries them under Adjust', async () => {
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
      </Providers>,
    );
    const body = screen.getByTestId('live-module-body');
    await within(body).findByText(RECIPE.question.es);
    // The card's Recipe hides its chips (CSS), so nothing on the card reads as a filter bar.
    const cardRecipe = within(body).getByTestId('recipe-bar');
    expect(cardRecipe.className).toContain('[&_[data-testid=recipe-chips]]:hidden');

    fireEvent.click(screen.getByTestId('live-module-menu'));
    const menu = await screen.findByTestId('live-module-menu-content');
    const adjust = within(menu).getByTestId('live-module-adjust');
    expect(adjust.textContent).toContain(messages.dashboard?.live_module_adjust ?? '');
    const menuRecipe = within(adjust).getByTestId('recipe-bar');
    // In the menu the question steps out (it is already on the card) and the chips stay.
    expect(menuRecipe.className).toContain('[&_[data-testid=recipe-question]]:hidden');
    expect(menuRecipe.className).not.toContain('[&_[data-testid=recipe-chips]]:hidden');
    const chips = within(adjust).getAllByTestId('recipe-chip');
    expect(chips.map((chip) => chip.getAttribute('data-kind'))).toEqual(
      RECIPE.ingredients.map((ingredient) => ingredient.kind),
    );
  });

  it('picking an alternative from the menu still changes the module', async () => {
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
      </Providers>,
    );
    await within(screen.getByTestId('live-module-body')).findByText(RECIPE.question.es);
    fireEvent.click(screen.getByTestId('live-module-menu'));
    const adjust = within(await screen.findByTestId('live-module-menu-content')).getByTestId(
      'live-module-adjust',
    );
    const [chip] = within(adjust).getAllByTestId('recipe-chip');
    if (!chip) throw new Error('no chip in the menu');
    fireEvent.click(chip);
    const [option] = await screen.findAllByTestId('recipe-chip-option');
    if (!option) throw new Error('no alternative offered');
    fireEvent.click(option);
    await waitFor(() =>
      expect(sent.some((call) => call.method === 'POST' && call.path.endsWith('/change'))).toBe(
        true,
      ),
    );
    // The change landed where the person made it: the notice and its undo are in the menu.
    await waitFor(() => expect(within(adjust).getByTestId('recipe-notice')).toBeTruthy());
  });
});
