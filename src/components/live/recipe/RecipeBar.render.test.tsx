// The Recipe bar, the undo notice, the glow and the template dialog, driven by answers recorded from
// the real Recipe routes on a beta brand (__fixtures__/recipe.recorded.json, written by
// `bun run live:recipe:bench -- --record <path>`). The HTTP client is the only stub: it serves the
// recorded answers and records what the bar sends.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_RECIPE_MAX_ALTERNATIVES,
  type LiveModule,
  liveModuleSchema,
  liveRecipeChangeResponseSchema,
  liveRecipeQuestionResponseSchema,
  liveRecipeSchema,
  liveTemplateResponseSchema,
  liveTemplateTargetsResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import recordedJson from './__fixtures__/recipe.recorded.json';
import type * as RecipeModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recorded = recordedJson as Record<string, unknown>;
const BRAND = recorded.brandId as string;
const MODULE = liveModuleSchema.parse(recorded.module);
const RECIPE = liveRecipeSchema.parse(recorded.recipe);
const CHANGE = liveRecipeChangeResponseSchema.parse(recorded.change);
const UNDO = liveRecipeChangeResponseSchema.parse(recorded.undo);
const NEEDS_AGENT = liveRecipeQuestionResponseSchema.parse(recorded.needsAgent);
const TEMPLATE = liveTemplateResponseSchema.parse(recorded.template);
const TARGETS = liveTemplateTargetsResponseSchema.parse(recorded.targets);

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    const url = new URL(path, 'http://x');
    const base = `/api/live/modules/${MODULE.id}/recipe`;
    if (method === 'GET' && url.pathname === base) return { recipe: RECIPE };
    if (method === 'POST' && url.pathname === `${base}/change`) return CHANGE;
    if (method === 'POST' && url.pathname === `${base}/undo`) return UNDO;
    if (method === 'POST' && url.pathname === `${base}/question`) return NEEDS_AGENT;
    if (method === 'GET' && url.pathname === '/api/live/template/targets') return TARGETS;
    if (method === 'POST' && url.pathname.endsWith('/template')) return TEMPLATE;
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Recipe: typeof RecipeModule;
beforeAll(async () => {
  Recipe = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

function Providers({ locale, children }: { locale: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

function renderBar(locale = 'es', onChanged?: (event: RecipeModule.RecipeBarEvent) => void) {
  return render(
    <Providers locale={locale}>
      <Recipe.RecipeBar module={MODULE} {...(onChanged ? { onChanged } : {})} />
    </Providers>,
  );
}

describe('RecipeBar (recorded beta-brand answers)', () => {
  it('shows the question in business words and one chip per ingredient', async () => {
    renderBar();
    expect(await screen.findByText(RECIPE.question.es)).toBeTruthy();
    const chips = screen.getAllByTestId('recipe-chip');
    expect(chips.map((chip) => chip.getAttribute('data-kind'))).toEqual(
      RECIPE.ingredients.map((c) => c.kind),
    );
  });

  it('no chip opens more than four alternatives', async () => {
    renderBar();
    await screen.findByText(RECIPE.question.es);
    for (const chip of screen.getAllByTestId('recipe-chip')) {
      fireEvent.click(chip);
      const options = await screen.findAllByTestId('recipe-chip-option');
      expect(options.length).toBeGreaterThan(0);
      expect(options.length).toBeLessThanOrEqual(LIVE_RECIPE_MAX_ALTERNATIVES);
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      await waitFor(() => expect(screen.queryAllByTestId('recipe-chip-option')).toHaveLength(0));
    }
  });

  it('a metric change rewrites the question, leaves a chat line and offers undo', async () => {
    const events: RecipeModule.RecipeBarEvent[] = [];
    const notes: RecipeModule.RecipeChatNote[] = [];
    const listener = (event: Event) =>
      notes.push((event as CustomEvent<RecipeModule.RecipeChatNote>).detail);
    window.addEventListener(Recipe.LIVE_RECIPE_CHAT_EVENT, listener);
    try {
      renderBar('es', (event) => events.push(event));
      await screen.findByText(RECIPE.question.es);
      const metric = screen
        .getAllByTestId('recipe-chip')
        .find((chip) => chip.getAttribute('data-kind') === 'metric');
      if (!metric) throw new Error('recorded recipe has no metric chip');
      fireEvent.click(metric);
      const picked = RECIPE.ingredients
        .find((c) => c.kind === 'metric')
        ?.alternatives.find((a) => a.type === CHANGE.module.type);
      if (!picked) throw new Error('recorded change is not one of the metric alternatives');
      fireEvent.click(await screen.findByText(picked.label.es));

      await screen.findByText(CHANGE.recipe.question.es);
      const notice = await screen.findByTestId('recipe-notice');
      expect(notice.textContent).toContain(CHANGE.changed.es);
      expect(within(notice).getByTestId('recipe-undo').textContent).toContain('Deshacer');
      const post = sent.find((s) => s.method === 'POST' && s.path.endsWith('/recipe/change'));
      expect(post?.body).toEqual({ brandId: BRAND, ingredient: 'metric', value: picked.value });
      expect(events[0]?.kind).toBe('changed');
      expect(notes[0]?.note).toEqual(CHANGE.chatNote);

      fireEvent.click(within(notice).getByTestId('recipe-undo'));
      await screen.findByText(UNDO.recipe.question.es);
      expect(sent.some((s) => s.method === 'POST' && s.path.endsWith('/recipe/undo'))).toBe(true);
      expect(events[1]?.kind).toBe('undone');
      expect(notes[1]?.note).toEqual(UNDO.chatNote);
    } finally {
      window.removeEventListener(Recipe.LIVE_RECIPE_CHAT_EVENT, listener);
    }
  });

  it('a rewrite the catalog cannot answer goes to the agent, with the module it is about', async () => {
    const asks: Array<{ selection: { moduleId: string; question?: string } }> = [];
    const listener = (event: Event) => asks.push((event as CustomEvent).detail);
    window.addEventListener('continuum:live-ask', listener);
    const events: RecipeModule.RecipeBarEvent[] = [];
    try {
      renderBar('es', (event) => events.push(event));
      fireEvent.click(await screen.findByTestId('recipe-question'));
      const input = screen.getByLabelText('Pregunta del módulo');
      fireEvent.change(input, { target: { value: NEEDS_AGENT.text } });
      fireEvent.submit(screen.getByTestId('recipe-question-form'));
      await waitFor(() => expect(events.some((e) => e.kind === 'needs_agent')).toBe(true));
      expect(asks[0]?.selection).toMatchObject({ moduleId: MODULE.id, question: NEEDS_AGENT.text });
      expect((await screen.findByTestId('recipe-notice')).textContent).toContain('agente');
    } finally {
      window.removeEventListener('continuum:live-ask', listener);
    }
  });

  it('on a locked canvas shows the recipe but changes nothing', async () => {
    render(
      <Providers locale="es">
        <Recipe.RecipeBar module={MODULE} locked />
      </Providers>,
    );
    await screen.findByText(RECIPE.question.es);
    expect(screen.getByTestId('recipe-read-only').textContent).toBe(
      'El lienzo está bloqueado: su receta no cambia.',
    );
    for (const chip of screen.getAllByTestId('recipe-chip')) {
      expect((chip as HTMLButtonElement).disabled).toBe(true);
    }
    expect(sent.every((s) => s.method === 'GET')).toBe(true);
  });

  it('speaks English on an English page', async () => {
    renderBar('en');
    expect(await screen.findByText(RECIPE.question.en)).toBeTruthy();
  });
});

describe('RecipeHighlight', () => {
  it('glows when the module’s statement changes, not on first render', async () => {
    const view = render(
      <Recipe.RecipeHighlight module={MODULE}>
        <div>module</div>
      </Recipe.RecipeHighlight>,
    );
    expect(screen.getByTestId('recipe-highlight').getAttribute('data-highlighted')).toBe('false');
    const changed: LiveModule = CHANGE.module;
    await act(async () => {
      view.rerender(
        <Recipe.RecipeHighlight module={changed}>
          <div>module</div>
        </Recipe.RecipeHighlight>,
      );
    });
    expect(screen.getByTestId('recipe-highlight').getAttribute('data-highlighted')).toBe('true');
  });
});

describe('UseAsTemplateDialog (recorded Brand B template)', () => {
  it('lists the target brands and shows what landed and what is flagged', async () => {
    render(
      <Providers locale="es">
        <Recipe.UseAsTemplateDialog
          brandId={BRAND}
          canvasId={TEMPLATE.mapping[0]?.sourceModuleId ?? MODULE.id}
          canvasName="Recipe bench template"
          open
          onOpenChange={() => undefined}
        />
      </Providers>,
    );
    const target = TARGETS.targets.find((t) => t.brandId === TEMPLATE.canvas.brandId);
    if (!target) throw new Error('recorded targets miss the template brand');
    fireEvent.click(await screen.findByText(target.name));
    fireEvent.click(screen.getByTestId('recipe-template-submit'));
    const result = await screen.findByTestId('recipe-template-result');
    const flagged = TEMPLATE.modules.find((m) => m.envelope.reasonCode === 'needs_input');
    if (!flagged?.envelope.reason) throw new Error('recorded template flags nothing');
    expect(result.textContent).toContain(flagged.envelope.reason);
    expect(within(result).getAllByText('Por resolver').length).toBeGreaterThan(0);
    const post = sent.find((s) => s.method === 'POST' && s.path.endsWith('/template'));
    expect(post?.body).toMatchObject({ brandId: BRAND, targetBrandId: target.brandId });
  });
});
