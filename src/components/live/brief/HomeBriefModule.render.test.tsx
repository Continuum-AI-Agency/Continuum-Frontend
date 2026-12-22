// The "Resumen de Jaina" module ends in exactly three buttons, whatever the read gives: 0, 1, 2 or
// 3+ data questions (an older Backend without `prompts`), or the Backend's own three. A question
// goes to the shell's ask path; an action opens its approval surface through the shell and sends
// nothing to the Backend. Synthetic data only (this repo is public): invented ids and words.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type {
  LiveBriefPrompt,
  LiveModule,
  LiveSuggestedQuestion,
  LiveSuggestQuestionsResponse,
} from '@continuum/contracts';
import { liveSuggestQuestionsResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import dashboardEs from '../../../../messages/dashboard/es.json';
import type * as ContextModule from '../shell/LiveContext';
import type * as SuggestModule from '../suggest';
import type * as BriefModule from './HomeBriefModule';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '00000000-0000-4000-8000-0000000000b1';

const sent: Array<{ path: string; method: string }> = [];
let answer: LiveSuggestQuestionsResponse = { questions: [], unread: [] };

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method = 'GET' }: { path: string; method?: string }) => {
    sent.push({ path, method });
    if (path.split('?')[0] === '/api/live/suggest/questions') return answer;
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Brief: typeof BriefModule;
let Suggest: typeof SuggestModule;
let Context: typeof ContextModule;
beforeAll(async () => {
  Brief = await import('./HomeBriefModule');
  Suggest = await import('../suggest');
  Context = await import('../shell/LiveContext');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  answer = { questions: [], unread: [] };
});

const question = (n: number): LiveSuggestedQuestion => ({
  id: `example-${n}`,
  question: { es: `¿Pregunta de ejemplo ${n}?`, en: `Example question ${n}?` },
  because: { es: `Motivo de ejemplo ${n}.`, en: `Example reason ${n}.` },
  source: { kind: 'cost_move', from: 'rpc:example', ref: `ref-${n}` },
  module: { type: 'paid-results-by-kind', params: {} },
});

const reviewAction: LiveBriefPrompt = {
  kind: 'action',
  id: 'action:pending-decisions',
  text: { es: 'Revisar las decisiones pendientes', en: 'Review the pending decisions' },
  because: { es: 'Nada cambia hasta que digas que sí.', en: 'Nothing changes until you say yes.' },
  source: { kind: 'pending_decisions', from: 'rpc:example', ref: 'decisions_waiting' },
  open: { kind: 'module', type: 'paid-decisions-queue', params: {} },
};

const briefModule = {
  id: '00000000-0000-4000-8000-000000000001',
  type: 'home-brief',
  archetype: 'narrative',
} as LiveModule;

function Body() {
  return <p data-testid="brief-body">Texto del resumen</p>;
}

function renderBrief(handlers = { onAsk: mock(), onOpen: mock() }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (children: ReactNode) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" messages={{ dashboard: dashboardEs }} timeZone="UTC">
        <Context.LiveContextProvider
          value={{ brandId: BRAND, canvasId: null, canvasLocked: false }}
        >
          <Suggest.BriefPromptsProvider value={handlers}>{children}</Suggest.BriefPromptsProvider>
        </Context.LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  render(tree(<Brief.HomeBriefModule body={Body} data={{}} module={briefModule} size="L" />));
  return handlers;
}

/** The buttons once the read has answered (the loading row draws shimmers, not buttons). */
const buttons = () => screen.findAllByTestId('brief-prompt', {}, { timeout: 5000 });

describe('HomeBriefModule', () => {
  for (const count of [0, 1, 2, 3]) {
    it(`draws the brief and exactly three buttons with ${count} data question(s)`, async () => {
      answer = { questions: Array.from({ length: count }, (_, i) => question(i + 1)), unread: [] };
      expect(liveSuggestQuestionsResponseSchema.parse(answer)).toBeTruthy();
      renderBrief();
      expect(screen.getByTestId('brief-body')).toBeTruthy();
      const drawn = await buttons();
      expect(drawn).toHaveLength(3);
      // The data questions come first, in their order; the rest are the brief's standing questions.
      for (let i = 0; i < count; i++)
        expect(drawn[i]?.textContent).toContain(`Pregunta de ejemplo ${i + 1}`);
      expect(drawn.map((b) => b.textContent).join(' ')).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      if (count === 0) expect(drawn[0]?.textContent).toContain('¿Qué pasó y qué hago hoy?');
      for (const button of drawn) expect(button.tagName).toBe('BUTTON');
    });
  }

  it("draws the Backend's own three prompts when it sends them, the action first", async () => {
    const { liveBriefPromptOfQuestion } = await import('@continuum/contracts');
    answer = {
      questions: [question(1), question(2), question(3)],
      unread: [],
      prompts: [
        reviewAction,
        liveBriefPromptOfQuestion(question(1)),
        liveBriefPromptOfQuestion(question(2)),
      ],
    };
    renderBrief();
    const drawn = await buttons();
    expect(drawn).toHaveLength(3);
    expect(drawn.map((b) => b.getAttribute('data-kind'))).toEqual([
      'action',
      'question',
      'question',
    ]);
    expect(drawn[0]?.textContent).toContain('Revisar las decisiones pendientes');
  });

  it('asks a question through the shell, with its module', async () => {
    answer = { questions: [question(1)], unread: [] };
    const handlers = renderBrief();
    const [first] = await buttons();
    fireEvent.click(first as HTMLElement);
    expect(handlers.onAsk).toHaveBeenCalledTimes(1);
    const [asked] = handlers.onAsk.mock.calls[0] as [LiveBriefPrompt];
    expect(asked.kind).toBe('question');
    expect(asked.text.es).toBe('¿Pregunta de ejemplo 1?');
    expect(asked.kind === 'question' && asked.module?.type).toBe('paid-results-by-kind');
    expect(handlers.onOpen).not.toHaveBeenCalled();
  });

  it('opens the approval surface for an action and writes nothing', async () => {
    const { liveBriefPromptOfQuestion } = await import('@continuum/contracts');
    answer = {
      questions: [],
      unread: [],
      prompts: [
        reviewAction,
        liveBriefPromptOfQuestion(question(1)),
        liveBriefPromptOfQuestion(question(2)),
      ],
    };
    const handlers = renderBrief();
    const [action] = await buttons();
    const before = sent.length;
    fireEvent.click(action as HTMLElement);
    expect(handlers.onOpen).toHaveBeenCalledWith({
      kind: 'module',
      type: 'paid-decisions-queue',
      params: {},
    });
    expect(handlers.onAsk).not.toHaveBeenCalled();
    // Only the read went out; the click itself sent nothing.
    expect(sent.slice(before)).toEqual([]);
    expect(sent.every((s) => s.method === 'GET')).toBe(true);
  });

  it('draws three buttons on an open canvas: no border or filled box at rest, reachable by Tab', async () => {
    renderBrief();
    const drawn = await buttons();
    for (const button of drawn) {
      const atRest = [...button.classList].filter(
        (c) => !/^(hover|focus|focus-visible|pointer-coarse|motion-reduce):/.test(c),
      );
      expect(atRest.filter((c) => /^(border|shadow|ring(?!-))/.test(c))).toEqual([]);
      expect(atRest.filter((c) => /^bg-/.test(c) && c !== 'bg-transparent')).toEqual([]);
      expect(atRest.filter((c) => /^animate-/.test(c))).toEqual([]);
      expect(button.getAttribute('tabindex')).not.toBe('-1');
    }
  });
});
