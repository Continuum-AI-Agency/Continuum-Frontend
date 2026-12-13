// The suggest surfaces, drawn from answers recorded from the real routes on a beta brand
// (__fixtures__/suggest.recorded.json, written by `bun run live:suggest:bench -- --record <path>`):
// the since-last-visit strip with its source-backed lines, the three suggested questions, one
// suggestion under a module, and the connection lights with a one-click reconnect. The HTTP
// client is the only stub: it serves the recorded answers and records what the page sends.
// Re-record: cd Continuum-Backend && bun --no-env-file --env-file=.env \
//   scripts/live/suggest.bench.ts --record ../Continuum-Frontend/src/components/live/suggest/__fixtures__/suggest.recorded.json

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type LiveModuleSuggestion,
  type LiveSuggestHealthResponse,
  type LiveSuggestQuestionsResponse,
  type LiveSuggestSummaryResponse,
  liveModuleSuggestionSchema,
  liveSuggestHealthResponseSchema,
  liveSuggestQuestionsResponseSchema,
  liveSuggestSummaryResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import recordedJson from './__fixtures__/suggest.recorded.json';
import type * as SuggestModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recorded = recordedJson as {
  brandId: string;
  summary: unknown;
  summaryExpired: unknown;
  questions: unknown;
  suggestions: Array<{ module: { id: string; type: string; title: string }; suggestion: unknown }>;
  health: unknown;
  healthExpired: unknown;
};
const BRAND = recorded.brandId;
const SUMMARY = liveSuggestSummaryResponseSchema.parse({ summary: recorded.summary });
const SUMMARY_EXPIRED = liveSuggestSummaryResponseSchema.parse({
  summary: recorded.summaryExpired,
});
const QUESTIONS = liveSuggestQuestionsResponseSchema.parse(recorded.questions);
const HEALTH = liveSuggestHealthResponseSchema.parse(recorded.health);
const HEALTH_EXPIRED = liveSuggestHealthResponseSchema.parse(recorded.healthExpired);
const SUGGESTIONS = recorded.suggestions.map((entry) => ({
  module: entry.module,
  suggestion: liveModuleSuggestionSchema.parse(entry.suggestion),
}));

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
/** What the next read answers; each test sets what it needs. */
const answers: {
  summary: LiveSuggestSummaryResponse | 'fail';
  questions: LiveSuggestQuestionsResponse;
  modules: { suggestions: LiveModuleSuggestion[] };
  health: LiveSuggestHealthResponse;
} = {
  summary: SUMMARY,
  questions: QUESTIONS,
  modules: { suggestions: SUGGESTIONS.map((s) => s.suggestion) },
  health: HEALTH,
};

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
    const route = path.split('?')[0];
    if (route === '/api/live/suggest/summary') {
      if (answers.summary === 'fail') throw new Error('boom');
      return answers.summary;
    }
    if (route === '/api/live/suggest/questions') return answers.questions;
    if (route === '/api/live/suggest/modules') return answers.modules;
    if (route === '/api/live/suggest/health') return answers.health;
    if (route === '/api/live/suggest/visit' && method === 'POST') {
      return { visit: { since: new Date().toISOString(), lastSeenAt: new Date().toISOString() } };
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Suggest: typeof SuggestModule;
beforeAll(async () => {
  Suggest = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  answers.summary = SUMMARY;
  answers.questions = QUESTIONS;
  answers.modules = { suggestions: SUGGESTIONS.map((s) => s.suggestion) };
  answers.health = HEALTH;
});

/** The classes a node paints at rest: no hover, focus or coarse-pointer variant. */
const atRest = (node: Element) =>
  [...node.classList].filter((c) => !/^(hover|focus|focus-visible|pointer-coarse):/.test(c));
/** A border or a filled background at rest: the box the open canvas has no place for. */
const boxed = (node: Element) =>
  atRest(node).filter(
    (c) =>
      /^(border|divide|shadow|ring(?!-))/.test(c) || (/^bg-/.test(c) && c !== 'bg-transparent'),
  );

function Providers({ locale = 'es', children }: { locale?: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={{ dashboard: locale === 'en' ? dashboardEn : dashboardEs }}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('SinceLastVisit', () => {
  it('draws one row per recorded line, each in Spanish, and stamps the visit', async () => {
    render(
      <Providers>
        <Suggest.SinceLastVisit brandId={BRAND} onOpen={() => undefined} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('since-last-visit-line');
    expect(rows).toHaveLength(SUMMARY.summary.lines.length);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.length).toBeLessThanOrEqual(5);
    SUMMARY.summary.lines.forEach((line, index) => {
      expect(rows[index]?.getAttribute('data-kind')).toBe(line.kind);
      expect(rows[index]?.textContent).toContain(line.text.es);
    });
    await waitFor(() =>
      expect(sent.some((s) => s.method === 'POST' && s.path === '/api/live/suggest/visit')).toBe(
        true,
      ),
    );
    const visit = sent.find((s) => s.path === '/api/live/suggest/visit');
    expect(visit?.body).toEqual({ brandId: BRAND });
  });

  it('writes the lines in English when the locale is English', async () => {
    render(
      <Providers locale="en">
        <Suggest.SinceLastVisit brandId={BRAND} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('since-last-visit-line');
    expect(rows[0]?.textContent).toContain(SUMMARY.summary.lines[0]?.text.en);
    expect(screen.getByText('Since your last visit')).toBeTruthy();
  });

  it('opens the module or action a line speaks about', async () => {
    const opened: Array<{ type?: string; params: Record<string, string> }> = [];
    render(
      <Providers>
        <Suggest.SinceLastVisit brandId={BRAND} onOpen={(target) => opened.push(target)} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('since-last-visit-line');
    const pending = rows.find((row) => row.getAttribute('data-kind') === 'pending');
    expect(pending).toBeDefined();
    fireEvent.click(within(pending as HTMLElement).getByRole('button'));
    expect(opened).toEqual([{ kind: 'module', type: 'paid-decisions-queue', params: {} }]);
  });

  it('says "no changes" in one line and names a source it could not read', async () => {
    answers.summary = liveSuggestSummaryResponseSchema.parse({
      summary: {
        brandId: BRAND,
        since: '2026-12-03T11:00:00.000Z',
        until: '2026-12-03T12:00:00.000Z',
        firstVisit: false,
        lines: [
          {
            id: 'no_change',
            kind: 'no_change',
            text: {
              es: 'Sin cambios desde tu última visita.',
              en: 'No changes since your last visit.',
            },
            count: null,
            source: {
              kind: 'no_changes',
              from: 'table:public.live_visits',
              ref: '2026-12-03T11:00:00.000Z',
            },
            open: null,
          },
        ],
        unread: ['watchman_alerts'],
      },
    });
    render(
      <Providers>
        <Suggest.SinceLastVisit brandId={BRAND} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('since-last-visit-line');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toBe('Sin cambios desde tu última visita.');
    expect(screen.getByTestId('since-last-visit-unread').textContent).toContain(
      'las alertas de Watchman',
    );
  });

  it('shows an expired token as its own line that opens the connection health', async () => {
    answers.summary = SUMMARY_EXPIRED;
    const opened: string[] = [];
    render(
      <Providers>
        <Suggest.SinceLastVisit
          brandId={BRAND}
          onOpen={(target) => opened.push(target.type ?? '')}
        />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('since-last-visit-line');
    const connection = rows.find((row) => row.getAttribute('data-kind') === 'connection');
    expect(connection?.textContent).toContain('Meta Ads');
    fireEvent.click(within(connection as HTMLElement).getByRole('button'));
    expect(opened).toEqual(['integration-health']);
  });

  it('sits on the canvas with no border or box, its lines lit only on hover and focus', async () => {
    render(
      <Providers>
        <Suggest.SinceLastVisit brandId={BRAND} onOpen={() => undefined} />
      </Providers>,
    );
    const strip = await screen.findByTestId('since-last-visit');
    await waitFor(() => expect(strip.getAttribute('data-state')).toBe('ready'));
    for (const node of [strip, ...strip.querySelectorAll('*')]) expect(boxed(node)).toEqual([]);
    const buttons = strip.querySelectorAll('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button.classList.contains('hover:bg-[var(--live-surface)]')).toBe(true);
    }
  });

  it('reads with the shared Live loading state, not a skeleton of its own', async () => {
    render(
      <Providers>
        <Suggest.SinceLastVisit brandId={BRAND} />
      </Providers>,
    );
    const strip = screen.getByTestId('since-last-visit');
    expect(strip.getAttribute('data-state')).toBe('loading');
    expect(strip.querySelector('[data-live-state="loading"]')).not.toBeNull();
  });

  it('offers a retry when the summary cannot be read', async () => {
    answers.summary = 'fail';
    render(
      <Providers>
        <Suggest.SinceLastVisit brandId={BRAND} />
      </Providers>,
    );
    // the hook retries once before it gives up
    await waitFor(
      () => expect(screen.getByTestId('since-last-visit').getAttribute('data-state')).toBe('error'),
      {
        timeout: 5000,
      },
    );
    expect(within(screen.getByTestId('since-last-visit')).getByText('Reintentar')).toBeTruthy();
    // The shared error state, not a box of the strip's own.
    expect(
      screen.getByTestId('since-last-visit').querySelector('[data-live-state="error"]'),
    ).not.toBeNull();
  });
});

describe('SuggestedQuestions', () => {
  it('draws the three recorded questions with the figure each stands on', async () => {
    render(
      <Providers>
        <Suggest.SuggestedQuestions brandId={BRAND} onAsk={() => undefined} />
      </Providers>,
    );
    const cards = await screen.findAllByTestId('suggested-question');
    expect(cards).toHaveLength(3);
    QUESTIONS.questions.forEach((question, index) => {
      expect(cards[index]?.textContent).toContain(question.question.es);
      expect(cards[index]?.textContent).toContain(question.because.es);
    });
  });

  it('draws each question as an open line: no border or box at rest, the soft surface on hover and focus', async () => {
    render(
      <Providers>
        <Suggest.SuggestedQuestions brandId={BRAND} onAsk={() => undefined} />
      </Providers>,
    );
    const lines = await screen.findAllByTestId('suggested-question');
    for (const line of lines) {
      let node: Element | null = line;
      while (node && node.getAttribute('data-testid') !== 'suggested-questions') {
        expect(boxed(node)).toEqual([]);
        node = node.parentElement;
      }
      expect(line.classList.contains('hover:bg-[var(--live-surface)]')).toBe(true);
      expect(line.classList.contains('focus-visible:bg-[var(--live-surface)]')).toBe(true);
      expect(line.classList.contains('pointer-coarse:min-h-[44px]')).toBe(true);
      // Icon, question, and one line of why.
      expect(line.querySelector('svg')).not.toBeNull();
      expect(line.lastElementChild?.classList.contains('truncate')).toBe(true);
    }
  });

  it('asks the question it was tapped on, with the module it arms', async () => {
    const asked: Array<{ id: string; module: { type: string } | null }> = [];
    render(
      <Providers locale="en">
        <Suggest.SuggestedQuestions brandId={BRAND} onAsk={(question) => asked.push(question)} />
      </Providers>,
    );
    const cards = await screen.findAllByTestId('suggested-question');
    expect(cards[1]?.textContent).toContain(QUESTIONS.questions[1]?.question.en);
    fireEvent.click(cards[1] as HTMLElement);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.id).toBe(QUESTIONS.questions[1]?.id);
    expect(asked[0]?.module?.type).toBe(QUESTIONS.questions[1]?.module?.type);
  });

  it('takes no space when there is nothing real to ask', async () => {
    answers.questions = { questions: [], unread: [] };
    const { container } = render(
      <Providers>
        <Suggest.SuggestedQuestions brandId={BRAND} onAsk={() => undefined} />
      </Providers>,
    );
    await waitFor(() =>
      expect(sent.some((s) => s.path.startsWith('/api/live/suggest/questions'))).toBe(true),
    );
    await waitFor(() =>
      expect(container.querySelector('[data-testid="suggested-questions"]') === null).toBe(true),
    );
  });
});

describe('ModuleSuggestion', () => {
  const target = SUGGESTIONS[0];

  it('shows the one suggestion for its module as one line and applies it', async () => {
    const applied: LiveModuleSuggestion[] = [];
    render(
      <Providers>
        <Suggest.ModuleSuggestion
          brandId={BRAND}
          module={{ id: target?.module.id ?? '' }}
          onApply={(suggestion) => applied.push(suggestion)}
        />
      </Providers>,
    );
    const box = await screen.findByTestId('module-suggestion');
    expect(box.getAttribute('data-case')).toBe(target?.suggestion.case);
    // One line on the card: the reason, clipped; the question it would ask is the tooltip.
    const line = screen.getByTestId('module-suggestion-line');
    expect(line.textContent).toBe(target?.suggestion.reason.es);
    expect(line.className).toContain('truncate');
    expect(box.textContent).not.toContain(target?.suggestion.apply.question.es);
    expect(box.getAttribute('title')).toContain(target?.suggestion.reason.es);
    expect(box.getAttribute('title')).toContain(target?.suggestion.apply.question.es);
    expect(box.querySelectorAll('p')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('module-suggestion-apply'));
    expect(applied).toEqual([target?.suggestion]);
  });

  it('shows nothing under a module no rule fired for', async () => {
    const { container } = render(
      <Providers>
        <Suggest.ModuleSuggestion
          brandId={BRAND}
          module={{ id: 'no-rule-fired' }}
          onApply={() => undefined}
        />
      </Providers>,
    );
    await waitFor(() =>
      expect(sent.some((s) => s.path.startsWith('/api/live/suggest/modules'))).toBe(true),
    );
    expect(container.querySelector('[data-testid="module-suggestion"]')).toBeNull();
  });

  it('can be dismissed', async () => {
    render(
      <Providers>
        <Suggest.ModuleSuggestion
          brandId={BRAND}
          module={{ id: target?.module.id ?? '' }}
          onApply={() => undefined}
        />
      </Providers>,
    );
    await screen.findByTestId('module-suggestion');
    fireEvent.click(screen.getByTestId('module-suggestion-dismiss'));
    expect(screen.queryByTestId('module-suggestion')).toBeNull();
  });
});

/** The lights' trigger once the health has landed (the loading button is replaced, not updated). */
async function readyTrigger(): Promise<HTMLElement> {
  await waitFor(() =>
    expect(screen.getByTestId('connection-lights').getAttribute('data-state')).toBe('ready'),
  );
  return screen.getByTestId('connection-lights');
}

describe('ConnectionLights', () => {
  it('summarises the recorded health on the trigger: worst colour and how many are connected', async () => {
    render(
      <Providers>
        <Suggest.ConnectionLights brandId={BRAND} />
      </Providers>,
    );
    const trigger = await readyTrigger();
    const attention = HEALTH.lights.filter((light) => light.color !== 'green').length;
    expect(trigger.getAttribute('data-worst')).toBe(attention > 0 ? 'red' : 'green');
    expect(trigger.textContent).toContain(
      `${HEALTH.lights.length - attention}/${HEALTH.lights.length}`,
    );
  });

  it('lists every platform with its colour and offers a reconnect where it is not green', async () => {
    const reconnected: string[] = [];
    render(
      <Providers>
        <Suggest.ConnectionLights
          brandId={BRAND}
          onReconnect={(light) => reconnected.push(light.platform)}
        />
      </Providers>,
    );
    fireEvent.click(await readyTrigger());
    const rows = await screen.findAllByTestId('connection-light');
    expect(rows).toHaveLength(HEALTH.lights.length);
    for (const light of HEALTH.lights) {
      const row = rows.find((r) => r.getAttribute('data-platform') === light.platform);
      expect(row?.getAttribute('data-color')).toBe(light.color);
      expect(row?.getAttribute('data-status')).toBe(light.status);
      expect(within(row as HTMLElement).queryByTestId('connection-reconnect') !== null).toBe(
        light.reconnect !== null,
      );
    }
    const red = rows.find((r) => r.getAttribute('data-color') === 'red');
    fireEvent.click(within(red as HTMLElement).getByTestId('connection-reconnect'));
    expect(reconnected).toEqual([red?.getAttribute('data-platform')]);
  });

  it('shows an expired token in yellow with "Reconectar"', async () => {
    answers.health = HEALTH_EXPIRED;
    render(
      <Providers>
        <Suggest.ConnectionLights brandId={BRAND} onReconnect={() => undefined} />
      </Providers>,
    );
    fireEvent.click(await readyTrigger());
    const rows = await screen.findAllByTestId('connection-light');
    const meta = rows.find((r) => r.getAttribute('data-platform') === 'meta_ads');
    expect(meta?.getAttribute('data-color')).toBe('yellow');
    expect(meta?.textContent).toContain('Token vencido');
    expect(within(meta as HTMLElement).getByTestId('connection-reconnect').textContent).toBe(
      'Reconectar',
    );
  });
});

describe('ModuleConnectionNotice', () => {
  it('marks the modules that read from the expired source, and only those', async () => {
    answers.health = HEALTH_EXPIRED;
    const dependent = HEALTH_EXPIRED.affectedModules[0];
    expect(dependent).toBeDefined();
    const { container } = render(
      <Providers>
        <Suggest.ModuleConnectionNotice
          brandId={BRAND}
          module={{ id: dependent?.moduleId ?? '' }}
          onReconnect={() => undefined}
        />
        <Suggest.ModuleConnectionNotice
          brandId={BRAND}
          module={{ id: 'a-module-on-another-source' }}
          onReconnect={() => undefined}
        />
      </Providers>,
    );
    const notice = await screen.findByTestId('module-connection-notice');
    expect(notice.getAttribute('data-platform')).toBe('meta_ads');
    // One short line and its action on the card; the full sentence is the tooltip.
    expect(notice.textContent).toContain('conexión vencida');
    expect(notice.textContent).toContain('Reconectar');
    expect(notice.getAttribute('title')).toContain('venció');
    expect(container.querySelectorAll('[data-testid="module-connection-notice"]')).toHaveLength(1);
  });
});
