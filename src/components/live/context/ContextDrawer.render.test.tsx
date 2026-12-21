// The context meter and "Complete your context" drawer, driven by answers recorded from the real
// context routes on a beta brand (__fixtures__/context.recorded.json, written by
// `bun run live:context:bench -- --record <path>`). The HTTP client is the only stub: it serves the
// recorded answers and records what the drawer sends.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type LiveContextQuestionsResponse,
  type LiveFactsResponse,
  liveContextQuestionsResponseSchema,
  liveFactsResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import dashboardEs from '../../../../messages/dashboard/es.json';
import recordedJson from './__fixtures__/context.recorded.json';
import type * as ContextModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recorded = recordedJson as {
  brandId: string;
  questions: LiveContextQuestionsResponse;
  questionsEn: LiveContextQuestionsResponse;
  factsToday: LiveFactsResponse;
};
const QUESTIONS = liveContextQuestionsResponseSchema.parse(recorded.questions);
const QUESTIONS_EN = liveContextQuestionsResponseSchema.parse(recorded.questionsEn);
const FACTS = liveFactsResponseSchema.parse(recorded.factsToday);
const BRAND = recorded.brandId;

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
    if (method === 'GET' && url.pathname === '/api/live/context/meter')
      return { meter: QUESTIONS.meter };
    if (method === 'GET' && url.pathname === '/api/live/context/questions') {
      return url.searchParams.get('locale') === 'en' ? QUESTIONS_EN : QUESTIONS;
    }
    if (method === 'GET' && url.pathname === '/api/live/context/facts') return FACTS;
    if (method === 'POST' && url.pathname === '/api/live/context/answers') {
      const fact = FACTS.facts[0];
      return { fact, meter: { ...QUESTIONS.meter, score: QUESTIONS.meter.score + 4 } };
    }
    if (url.pathname.startsWith('/api/live/context/facts/')) {
      const fact = FACTS.facts[0];
      return { fact: { ...fact, archived: method === 'DELETE' } };
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Context: typeof ContextModule;
beforeAll(async () => {
  Context = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

/** The one app message the drawer reads: the Sheet's close label. */
// The sheet's close label, and the dashboard catalog the shared Live states (states/) speak from.
const SHEET_MESSAGES = { common: { close_7d9eb7a: 'Close' }, dashboard: dashboardEs };

function Providers({ locale, children }: { locale: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={SHEET_MESSAGES} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const openDrawer = async () => {
  const button = await screen.findByTestId('context-meter-button');
  await waitFor(() =>
    expect(button.getAttribute('data-score')).toBe(String(QUESTIONS.meter.score)),
  );
  fireEvent.click(button);
  return screen.findByTestId('context-drawer');
};

describe('context meter + drawer on recorded beta-brand context', () => {
  it('shows the real score and asks one question at a time, citing what was found', async () => {
    render(
      <Providers locale="es">
        <Context.ContextMeterButton brandId={BRAND} />
      </Providers>,
    );
    const drawer = await openDrawer();
    expect(within(drawer).getByText('Completa tu contexto')).toBeTruthy();
    const cards = await within(drawer).findAllByTestId('context-question');
    expect(cards.length).toBe(1);
    const [first, ...rest] = QUESTIONS.questions;
    if (!first) throw new Error('the recorded context has no question');
    expect(cards[0]?.getAttribute('data-question-key')).toBe(first.key);
    expect(within(drawer).getByRole('heading', { name: first.question.es })).toBeTruthy();
    expect(within(drawer).getByText(first.foundWhileReading)).toBeTruthy();
    for (const later of rest) {
      expect(within(drawer).queryByRole('heading', { name: later.question.es })).toBeNull();
    }
    if (rest.length > 0) {
      expect(within(drawer).getByTestId('context-more').textContent).toBe(
        rest.length === 1 ? 'Queda 1 pregunta más.' : `Quedan ${rest.length} preguntas más.`,
      );
    }
    const intro = within(drawer).getByTestId('context-intro').textContent ?? '';
    expect(intro).toContain('tus anuncios de Meta');
    expect(intro).toContain('el Optimizador');
    const met = QUESTIONS.meter.criteria.filter((c) => c.met).length;
    expect(
      within(drawer).getByText(`${met} de ${QUESTIONS.meter.criteria.length} criterios cumplidos`),
    ).toBeTruthy();
  });

  it('saves a chip answer with the question key and locale, folds it and asks the next', async () => {
    render(
      <Providers locale="es">
        <Context.ContextMeterButton brandId={BRAND} />
      </Providers>,
    );
    const drawer = await openDrawer();
    const [first, next] = QUESTIONS.questions;
    if (!first || first.options.length === 0) {
      throw new Error('the recorded context does not open on a question with options');
    }
    const card = (await within(drawer).findAllByTestId('context-question')).find(
      (el) => el.getAttribute('data-question-key') === first.key,
    );
    if (!card) throw new Error(`no card for ${first.key}`);
    const option = first.options[0]?.es as string;
    fireEvent.click(within(card).getByRole('button', { name: option }));
    fireEvent.click(within(card).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(sent.some((s) => s.method === 'POST')).toBe(true));
    expect(sent.find((s) => s.method === 'POST')?.body).toEqual({
      brandId: BRAND,
      questionKey: first.key,
      answer: option,
      locale: 'es',
    });
    await within(drawer).findByText('Guardado en el conocimiento de marca');
    if (next) {
      expect(await within(drawer).findByRole('heading', { name: next.question.es })).toBeTruthy();
      expect(within(drawer).getAllByTestId('context-question').length).toBe(1);
    }
  });

  it('closes a question as "No es importante" without answering it, and asks the next', async () => {
    render(
      <Providers locale="es">
        <Context.ContextMeterButton brandId={BRAND} />
      </Providers>,
    );
    const drawer = await openDrawer();
    const [first, next] = QUESTIONS.questions;
    if (!first) throw new Error('the recorded context has no question');
    const card = await within(drawer).findByTestId('context-question');
    fireEvent.click(within(card).getByTestId('context-not-important'));
    await waitFor(() => expect(sent.some((s) => s.method === 'POST')).toBe(true));
    expect(sent.find((s) => s.method === 'POST')?.body).toEqual({
      brandId: BRAND,
      questionKey: first.key,
      answer: 'No es importante',
      locale: 'es',
      skip: true,
    });
    await within(drawer).findByText('No se vuelve a preguntar');
    if (next) {
      expect(await within(drawer).findByRole('heading', { name: next.question.es })).toBeTruthy();
    }
  });

  it('lists what was learned today and deletes a fact after confirming', async () => {
    render(
      <Providers locale="es">
        <Context.ContextMeterButton brandId={BRAND} />
      </Providers>,
    );
    const drawer = await openDrawer();
    fireEvent.click(within(drawer).getByRole('tab', { name: 'Aprendido hoy' }));
    const list = await within(drawer).findByTestId('context-facts-today');
    const fact = FACTS.facts[0];
    if (!fact) throw new Error('the recorded context has no fact');
    expect(within(list).getByText(fact.text)).toBeTruthy();
    fireEvent.click(
      within(list).getAllByRole('button', { name: 'Borrar este dato' })[0] as HTMLElement,
    );
    fireEvent.click(within(list).getByRole('button', { name: 'Borrar' }));
    await waitFor(() => expect(sent.some((s) => s.method === 'DELETE')).toBe(true));
    expect(sent.find((s) => s.method === 'DELETE')?.path).toBe(
      `/api/live/context/facts/${fact.id}?brandId=${BRAND}`,
    );
  });

  it('speaks English when the UI does', async () => {
    render(
      <Providers locale="en">
        <Context.ContextMeterButton brandId={BRAND} />
      </Providers>,
    );
    const drawer = await openDrawer();
    expect(within(drawer).getByText('Complete your context')).toBeTruthy();
    const first = QUESTIONS_EN.questions[0];
    if (!first) throw new Error('the recorded English context has no question');
    expect(await within(drawer).findByRole('heading', { name: first.question.en })).toBeTruthy();
    expect(within(drawer).getByText(first.foundWhileReading)).toBeTruthy();
    const more = QUESTIONS_EN.questions.length - 1;
    if (more > 1) {
      expect(within(drawer).getByTestId('context-more').textContent).toBe(
        `${more} more questions after this one.`,
      );
    }
  });
});
