// The module frame, V3.1: like the demo's pieces, a card is its title, its chart or figures and one
// "why" chip. The Recipe is off the card: its question (still editable) and its chips (metric,
// range, comparison, under "Adjust") live in the card's "…" menu, and the question is the title's
// tooltip. A pending read shows the skeleton's friendly line, never a tool id; the header carries
// at most one state badge; what a read is over (its ranking, window or basis) is the title's
// tooltip, never a caption line. Driven by the Recipe answers recorded from a beta brand
// (recipe/__fixtures__/recipe.recorded.json) and the archetype fixtures recorded from the Live
// mappers (archetypes/__fixtures__); the HTTP client is the only stand-in.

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
import { moduleOf, pendingModuleOf, RECORDED } from '../archetypes/__fixtures__';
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

function Providers({ children, canvasTurn }: { children: ReactNode; canvasTurn?: number }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={messages}>
        <LiveContextProvider
          value={{
            brandId: MODULE.brandId,
            canvasId: null,
            canvasLocked: false,
            ...(canvasTurn === undefined ? {} : { canvasTurn }),
          }}
        >
          {children}
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('LiveModuleFrame — the Recipe lives behind "Cambiar esto"', () => {
  it('reads no Recipe on mount; reaching for the card reads it once', async () => {
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
      </Providers>,
    );
    const recipeReads = () => sent.filter((call) => call.path.includes('/recipe')).length;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(recipeReads()).toBe(0);
    expect(screen.getByTestId('live-module-title').getAttribute('title')).not.toContain(
      RECIPE.question.es,
    );
    fireEvent.pointerEnter(screen.getByTestId('live-module'));
    await waitFor(() =>
      expect(screen.getByTestId('live-module-title').getAttribute('title')).toContain(
        RECIPE.question.es,
      ),
    );
    fireEvent.pointerEnter(screen.getByTestId('live-module'));
    fireEvent.click(screen.getByTestId('live-module-change'));
    await screen.findByTestId('recipe-question');
    expect(recipeReads()).toBe(1);
  });

  it('opening "Cambiar esto" without a hover (touch) still reads the Recipe', async () => {
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
      </Providers>,
    );
    fireEvent.click(screen.getByTestId('live-module-change'));
    const adjust = await screen.findByTestId('live-module-change-content');
    expect((await within(adjust).findByTestId('recipe-question')).textContent).toContain(
      RECIPE.question.es,
    );
  });

  it('the card carries no Recipe; the question is the title tooltip and "Cambiar esto" edits it above Adjust', async () => {
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
      </Providers>,
    );
    const title = screen.getByTestId('live-module-title');
    fireEvent.pointerEnter(screen.getByTestId('live-module'));
    await waitFor(() => expect(title.getAttribute('title')).toContain(RECIPE.question.es));
    // Nothing on the card reads as a question or a filter bar.
    const body = screen.getByTestId('live-module-body');
    expect(within(body).queryByTestId('recipe-bar')).toBeNull();
    expect(body.textContent).not.toContain(RECIPE.question.es);

    fireEvent.click(screen.getByTestId('live-module-change'));
    const adjust = await screen.findByTestId('live-module-change-content');
    // The question first, still editable; then "Adjust" over the chips.
    const question = await within(adjust).findByTestId('recipe-question');
    expect(question.textContent).toContain(RECIPE.question.es);
    expect((question as HTMLButtonElement).disabled).toBe(false);
    const label = within(adjust).getByTestId('recipe-chips-label');
    expect(label.textContent).toBe(messages.dashboard?.live_module_adjust ?? '');
    const chips = within(adjust).getAllByTestId('recipe-chip');
    expect(chips.map((chip) => chip.getAttribute('data-kind'))).toEqual(
      RECIPE.ingredients.map((ingredient) => ingredient.kind),
    );
    const order = [question, label, chips[0]].map((el) =>
      Array.from(adjust.querySelectorAll('*')).indexOf(el as Element),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('picking an alternative still changes the module', async () => {
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
      </Providers>,
    );
    fireEvent.pointerEnter(screen.getByTestId('live-module'));
    await waitFor(() =>
      expect(screen.getByTestId('live-module-title').getAttribute('title')).toContain(
        RECIPE.question.es,
      ),
    );
    fireEvent.click(screen.getByTestId('live-module-change'));
    const adjust = await screen.findByTestId('live-module-change-content');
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
    // The change landed where the person made it: the notice and its undo are beside it.
    await waitFor(() => expect(within(adjust).getByTestId('recipe-notice')).toBeTruthy());
  });
});

describe('LiveModuleFrame — a card holds no prose besides its why chip', () => {
  it('a pending read shows the skeleton and its friendly line, never the tool it reads', () => {
    const pending = pendingModuleOf('ranked_list');
    const withTool = {
      ...pending,
      spec: { ...pending.spec, tool: 'analytics_query' },
      envelope: { ...pending.envelope, reason: 'analytics_query · top_ads' },
    };
    render(
      <Providers>
        <LiveModuleFrame module={withTool} state="active" />
      </Providers>,
    );
    const card = screen.getByTestId('live-module');
    expect(screen.queryByTestId('live-module-reading')).toBeNull();
    expect(card.textContent).not.toContain('analytics_query');
    expect(card.textContent).not.toContain('top_ads');
    expect(card.querySelector('[data-envelope-state="pending"]')).not.toBeNull();
    expect(card.querySelector('[data-pending-line]')?.textContent).toBe('Leyendo…');
  });

  it('the header carries at most one state badge', () => {
    const entry = RECORDED.find((candidate) => candidate.envelope.status === 'ready');
    if (!entry) throw new Error('no ready fixture');
    const morphed = moduleOf(entry, {
      turn: 3,
      spec: { tool: 'x', args: {}, morphedFrom: 'Otra pregunta' },
    });
    const { unmount } = render(
      <Providers canvasTurn={3}>
        <LiveModuleFrame module={morphed} state="aging" />
      </Providers>,
    );
    // Transformed on this turn and aging: the transformation is the one badge.
    expect(screen.getByTestId('live-module-morphed')).toBeTruthy();
    expect(screen.queryByTestId('live-module-aging')).toBeNull();
    unmount();

    const missing = RECORDED.find((candidate) => candidate.envelope.status === 'missing');
    if (!missing) throw new Error('no missing fixture');
    render(
      <Providers canvasTurn={3}>
        <LiveModuleFrame
          module={moduleOf(missing, {
            turn: 3,
            spec: { tool: 'x', args: {}, morphedFrom: 'Otra' },
          })}
          state="aging"
        />
      </Providers>,
    );
    // A read that is not ready says so, and nothing else competes with it.
    expect(screen.getByTestId('live-status-badge')).toBeTruthy();
    expect(screen.queryByTestId('live-module-morphed')).toBeNull();
    expect(screen.queryByTestId('live-module-aging')).toBeNull();
  });

  it('a read that did not land says «No se pudo leer» in the header, the calls’ red pill', () => {
    const ready = RECORDED.find((candidate) => candidate.envelope.status === 'ready');
    if (!ready) throw new Error('no ready fixture');
    const failed = moduleOf({
      ...ready,
      envelope: {
        status: 'unavailable',
        reasonCode: 'platform_error',
        reason: 'La plataforma no respondió.',
        source: ready.envelope.source,
      },
    });
    render(
      <Providers>
        <LiveModuleFrame module={failed} state="active" />
      </Providers>,
    );
    const pill = screen.getByTestId('live-not-read-pill');
    expect(pill.textContent).toBe('No se pudo leer');
    expect(pill.getAttribute('data-tone')).toBe('bad');
    expect(screen.queryByTestId('live-status-badge')).toBeNull();
  });

  it('a locked module past its time keeps its figure and says it is frozen, with its date', () => {
    const ready = RECORDED.find((candidate) => candidate.envelope.status === 'ready');
    if (ready?.envelope.status !== 'ready') throw new Error('no ready fixture');
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3_600_000).toISOString();
    const old = { ...ready, envelope: { ...ready.envelope, asOf: threeDaysAgo } };
    const { unmount } = render(
      <Providers>
        <LiveModuleFrame module={moduleOf(old, { locked: true })} state="active" />
      </Providers>,
    );
    const tag = screen.getByTestId('live-module-frozen');
    expect(tag.textContent).toContain('Congelado · cifras del');
    unmount();

    // Unlocked, the open reads it again; until it does, or when it did not, the old read says its
    // date (QE-24). Locked but just read: no tag.
    const { unmount: second } = render(
      <Providers>
        <LiveModuleFrame module={moduleOf(old)} state="active" />
      </Providers>,
    );
    expect(screen.queryByTestId('live-module-frozen')).toBeNull();
    expect(screen.getByTestId('live-module-aged').textContent).toContain('Cifras del');
    second();
    // A refresh that failed says the date over the body already: no second tag.
    const failed = {
      ...old,
      envelope: { ...old.envelope, reasonCode: 'platform_error' as const },
    };
    const { unmount: third } = render(
      <Providers>
        <LiveModuleFrame module={moduleOf(failed)} state="active" />
      </Providers>,
    );
    expect(screen.queryByTestId('live-module-aged')).toBeNull();
    third();
    const fresh = { ...ready, envelope: { ...ready.envelope, asOf: new Date().toISOString() } };
    render(
      <Providers>
        <LiveModuleFrame module={moduleOf(fresh, { locked: true })} state="active" />
      </Providers>,
    );
    expect(screen.queryByTestId('live-module-frozen')).toBeNull();
    expect(screen.queryByTestId('live-module-aged')).toBeNull();
  });

  it('what a read is over is the title tooltip, never a caption line', () => {
    const entry = RECORDED.find(
      (candidate) => candidate.archetype === 'ranked_list' && candidate.envelope.status === 'ready',
    );
    const rankedBy = (entry?.envelope.data as { rankedBy?: string } | undefined)?.rankedBy;
    if (!entry || !rankedBy) throw new Error('no ranked_list fixture with a ranking');
    render(
      <Providers>
        <LiveModuleFrame module={moduleOf(entry)} state="active" />
      </Providers>,
    );
    expect(screen.getByTestId('live-module-title').getAttribute('title')).toContain(rankedBy);
    const context = screen.getByTestId('live-module').querySelector('[data-archetype-context]');
    expect(context?.textContent).toBe(rankedBy);
    expect(context?.className).toContain('sr-only');
  });
});

describe('LiveModuleFrame — the latest question wears the violet mark', () => {
  it('marks a module an agent turn wrote on the canvas turn, and nothing else', () => {
    const agentWrote = { ...MODULE, origin: 'jaina' as const, turn: 7 };
    const { rerender } = render(
      <Providers canvasTurn={7}>
        <LiveModuleFrame module={agentWrote} state="active" />
      </Providers>,
    );
    const card = () => screen.getByTestId('live-module');
    expect(card().getAttribute('data-touched')).toBe('true');
    // The open canvas has no border: a violet dot before the title marks the latest answer.
    expect(screen.getByTestId('live-module-latest-dot')).toBeTruthy();
    expect(screen.getByTestId('live-module-reason').className).toContain('var(--live-primary)');
    expect(card().textContent).toContain('Cambió con la última consulta');

    // An older turn's module, a seed and the person's own module stay plain.
    for (const plain of [
      { ...agentWrote, turn: 6 },
      { ...agentWrote, origin: 'system' as const },
      { ...agentWrote, origin: 'user' as const },
    ]) {
      rerender(
        <Providers canvasTurn={7}>
          <LiveModuleFrame module={plain} state="active" />
        </Providers>,
      );
      expect(card().getAttribute('data-touched')).toBeNull();
      expect(screen.queryByTestId('live-module-latest-dot')).toBeNull();
    }
  });
});

describe('LiveModuleFrame — the body that overflows its cell', () => {
  it('is a focusable, named region only while its content is taller than the cell', async () => {
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    const client = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    const Observer = globalThis.ResizeObserver;
    try {
      // As a browser does, the observer reports each element once it is laid out.
      globalThis.ResizeObserver = class {
        constructor(private readonly report: ResizeObserverCallback) {}
        observe() {
          queueMicrotask(() => this.report([], this as unknown as ResizeObserver));
        }
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get: () => 900,
      });
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        get: () => 200,
      });
      render(
        <Providers>
          <LiveModuleFrame module={MODULE} state="active" />
        </Providers>,
      );
      const body = screen.getByTestId('live-module-body');
      await waitFor(() => expect(body.getAttribute('tabindex')).toBe('0'));
      expect(body.getAttribute('role')).toBe('region');
      expect(body.getAttribute('aria-label')).toContain(MODULE.title);
    } finally {
      globalThis.ResizeObserver = Observer;
      // The real getters live further up the prototype chain: restore or drop the stand-ins.
      if (height) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', height);
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
      if (client) Object.defineProperty(HTMLElement.prototype, 'clientHeight', client);
      else Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
    }
  });

  it('stays out of the tab order when it fits', () => {
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
      </Providers>,
    );
    const body = screen.getByTestId('live-module-body');
    expect(body.getAttribute('tabindex')).toBeNull();
    expect(body.getAttribute('role')).toBeNull();
  });
});

describe('LiveModuleFrame — drawn without the Live page (LiveFrameHarness)', () => {
  it('draws the real frame read-only and reads nothing on its own', async () => {
    const { LiveFrameHarness } = await import('../shell/LiveFrameHarness');
    render(
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={messages}>
        <LiveFrameHarness>
          <LiveModuleFrame module={MODULE} state="active" />
        </LiveFrameHarness>
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('live-module-title').textContent).toBe(MODULE.title);
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByTestId('live-module-menu'));
    const menu = await screen.findByTestId('live-module-menu-content');
    // The harness canvas is locked: pin and remove are not offered as writes.
    const remove = within(menu)
      .getByText(/Quitar|Eliminar|Remove/i)
      .closest('button');
    expect(remove?.hasAttribute('disabled')).toBe(true);
  });
});

describe('LiveModuleFrame — a finger-sized target on a touch screen', () => {
  it('the window chips and the size buttons carry the 44px coarse-pointer target', async () => {
    const { COARSE_TAP, COARSE_TAP_IN_ROW } = await import('./touchTarget');
    const { WindowChips } = await import('./WindowChips');
    const has = (node: Element, classes: string) =>
      classes.split(' ').every((c) => node.classList.contains(c));
    render(
      <Providers>
        <LiveModuleFrame module={MODULE} state="active" />
        <WindowChips module={{ ...MODULE, type: 'paid-top-ads', params: {} }} />
      </Providers>,
    );
    const chips = screen.getAllByTestId('live-window-chip');
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(has(chip, COARSE_TAP_IN_ROW)).toBe(true);

    fireEvent.click(screen.getByTestId('live-module-menu'));
    const menu = await screen.findByTestId('live-module-menu-content');
    const sizes = [...menu.querySelectorAll('fieldset button')];
    expect(sizes.map((button) => button.textContent)).toEqual(['S', 'M', 'L', 'XL']);
    for (const size of sizes) expect(has(size, COARSE_TAP)).toBe(true);
  });

  it('a touch card puts the window chips beside its title only when five finger-sized chips fit', () => {
    // On a phone (390 px, a 361 px card) the five chips, the origin chip, "Cambiar esto" and "…"
    // sat in the header row: 362 px of controls, the card overflowed and the title shrank to 0 px.
    // Where hovering is possible the actions float over the header and 24rem stays; on a touch
    // screen the chips join the title only from 36rem and sit under it below that.
    const has = (node: Element, classes: string) =>
      classes.split(' ').every((c) => node.classList.contains(c));
    render(
      <Providers>
        <LiveModuleFrame module={{ ...MODULE, type: 'paid-top-ads', params: {} }} state="active" />
      </Providers>,
    );
    const groups = screen.getAllByTestId('live-window-chips');
    expect(groups).toHaveLength(2);
    const [inHeader, underTitle] = groups as [HTMLElement, HTMLElement];
    expect(inHeader.closest('[data-testid="live-module-actions"]')).not.toBeNull();
    expect(
      has(
        inHeader,
        'hidden [@media(hover:hover)]:@[24rem]:inline-flex [@media(hover:none)]:@[36rem]:inline-flex',
      ),
    ).toBe(true);
    expect(inHeader.classList.contains('@[24rem]:inline-flex')).toBe(false);
    const row = underTitle.parentElement as HTMLElement;
    expect(
      has(row, 'flex [@media(hover:hover)]:@[24rem]:hidden [@media(hover:none)]:@[36rem]:hidden'),
    ).toBe(true);
    expect(row.classList.contains('@[24rem]:hidden')).toBe(false);
  });

  it('"send" on a module with no Recipe carries the 44px coarse-pointer target', async () => {
    const { COARSE_TAP } = await import('./touchTarget');
    const { ChangeThis } = await import('./ChangeThis');
    render(
      <Providers>
        <ChangeThis module={MODULE} recipe="none" />
      </Providers>,
    );
    fireEvent.click(screen.getByTestId('live-module-change'));
    const change = await screen.findByTestId('live-module-change-content');
    const send = change.querySelector('button[type="submit"]');
    expect(send).not.toBeNull();
    for (const node of [send as Element, screen.getByTestId('live-module-change-input')]) {
      expect(COARSE_TAP.split(' ').every((c) => node.classList.contains(c))).toBe(true);
    }
  });
});
