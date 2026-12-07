// The campaign board as a person meets it: the stages with their cards and states, the two buttons
// that PROPOSE a move (approve a document in review, launch), the refusal, and the module that is
// not ready. The HTTP client is the only stub; the payload is the synthetic shape fixture (no real
// client data in this public repo).

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import {
  CARD,
  SYNTHETIC_BRAND_ID,
  SYNTHETIC_GOAL_ID,
  syntheticBoard,
  syntheticModule,
} from './__fixtures__/campaign.synthetic';
import type * as BoardModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
const toasts: Array<{ title: string; description?: string; variant?: string }> = [];

const ACTION_ID = '00000000-0000-4000-8000-0000000000c1';
const actionOf = () => ({
  id: ACTION_ID,
  brandId: SYNTHETIC_BRAND_ID,
  origin: 'live_executable',
  sourceRef: { id: 'board-approve:x' },
  kind: 'other',
  title: 'Aprobar un documento',
  target: { platform: 'continuum', level: 'goal_artifact', id: 'x', name: 'Documento' },
  before: [],
  after: [],
  projectedImpact: null,
  status: 'proposed',
  confirm: { tool: 'goals_manage', action: 'review', args: {} },
  writesPlatform: false,
  requiresAdmin: false,
  adminReasons: [],
  sessionRef: null,
  proposedBy: { agent: 'user', userId: null },
  decidedBy: null,
  decidedAt: null,
  note: null,
  error: null,
  receipt: null,
  revertOf: null,
  revertedBy: null,
  expiresAt: null,
  createdAt: '2099-01-01T00:00:00.000Z',
  updatedAt: '2099-01-01T00:00:00.000Z',
  seq: 1,
});

const answers: { move: () => unknown } = { move: () => ({ effect: 'launch', action: actionOf() }) };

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
    if (path === '/api/live/board/move') return answers.move();
    throw new Error(`unexpected ${method} ${path}`);
  },
}));
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({
    show: (options: { title: string; description?: string; variant?: string }) => {
      toasts.push(options);
    },
  }),
}));

let Board: typeof BoardModule;
beforeAll(async () => {
  Board = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
beforeEach(() => {
  sent.length = 0;
  toasts.length = 0;
  answers.move = () => ({ effect: 'launch', action: actionOf() });
});
afterEach(cleanup);

function Providers({ locale = 'es', children }: { locale?: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const drawn = (module = syntheticModule(), locale = 'es') =>
  render(
    <Providers locale={locale}>
      <Board.CampaignBoard module={module} />
    </Providers>,
  );

const card = (id: string) => document.querySelector(`[data-card="${id}"]`) as HTMLElement;
const stage = (key: string) => document.querySelector(`[data-stage="${key}"]`) as HTMLElement;

describe('CampaignBoard', () => {
  it('draws the four stages with each card in its column and its real state', () => {
    drawn();
    expect(
      [...document.querySelectorAll('[data-stage]')].map((s) => s.getAttribute('data-stage')),
    ).toEqual(['brief', 'pieces', 'approvals', 'launch']);
    expect(within(stage('brief')).getByText('Aceptado')).toBeTruthy();
    expect(within(stage('brief')).getByText('En redacción')).toBeTruthy();
    expect(within(stage('pieces')).getByText('Sin tarjetas')).toBeTruthy();
    expect(card(CARD.inReview).closest('[data-stage]')?.getAttribute('data-stage')).toBe(
      'approvals',
    );
    expect(within(card(CARD.request)).getByText('Aprobación')).toBeTruthy();
    expect(
      within(card(CARD.launch)).getByText('1 de 4 documentos centrales aceptados.'),
    ).toBeTruthy();
    expect(screen.getByTestId('campaign-board').getAttribute('data-goal')).toBe(SYNTHETIC_GOAL_ID);
  });

  it('offers Approve only on a document in review, and Launch only on the launch card', () => {
    drawn();
    expect(within(card(CARD.inReview)).getByTestId('approve-piece')).toBeTruthy();
    expect(within(card(CARD.charter)).queryByTestId('approve-piece')).toBeNull();
    expect(within(card(CARD.request)).queryByTestId('approve-piece')).toBeNull();
    expect(within(card(CARD.launch)).getByTestId('launch-campaign')).toBeTruthy();
    expect(within(card(CARD.budget)).queryByTestId('launch-campaign')).toBeNull();
  });

  it('Approve proposes the move to Launch and marks the card Proposed; nothing else is called', async () => {
    drawn();
    fireEvent.click(within(card(CARD.inReview)).getByTestId('approve-piece'));
    await waitFor(() => expect(toasts.length).toBe(1));
    expect(sent).toEqual([
      {
        path: '/api/live/board/move',
        method: 'POST',
        body: {
          brandId: SYNTHETIC_BRAND_ID,
          goalId: SYNTHETIC_GOAL_ID,
          cardId: CARD.inReview,
          to: 'launch',
        },
      },
    ]);
    expect(toasts[0]).toMatchObject({
      title: 'Propuesta enviada a la bandeja',
      variant: 'success',
    });
    expect(card(CARD.inReview).getAttribute('data-proposed')).toBe('true');
    expect(within(card(CARD.inReview)).getByText('Propuesto')).toBeTruthy();
    expect(
      (within(card(CARD.inReview)).getByTestId('approve-piece') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('Launch proposes the launch of the goal the board is about', async () => {
    drawn(syntheticModule(), 'en');
    fireEvent.click(within(card(CARD.launch)).getByTestId('launch-campaign'));
    await waitFor(() => expect(sent.length).toBe(1));
    expect(sent[0]?.body).toEqual({
      brandId: SYNTHETIC_BRAND_ID,
      goalId: SYNTHETIC_GOAL_ID,
      cardId: CARD.launch,
      to: 'launch',
    });
    await waitFor(() => expect(toasts.length).toBe(1));
    expect(toasts[0]?.description).toBe(
      'The campaign is activated when someone approves the proposal.',
    );
  });

  it('a refusal from the Backend leaves the card as it was and says why', async () => {
    answers.move = () => {
      throw new ApiError('already', 409, undefined, { error: 'already_launched' } as never);
    };
    drawn();
    fireEvent.click(within(card(CARD.launch)).getByTestId('launch-campaign'));
    await waitFor(() => expect(toasts.length).toBe(1));
    expect(toasts[0]).toMatchObject({
      title: 'No se pudo proponer',
      description: 'La campaña ya está lanzada o cerrada.',
      variant: 'error',
    });
    expect(card(CARD.launch).getAttribute('data-proposed')).toBeNull();
  });

  it('a module that is not ready is drawn by the generic body, with the reason', () => {
    const module = syntheticModule(syntheticBoard(), {
      envelope: {
        status: 'missing',
        reasonCode: 'no_data',
        reason: 'Esta marca no tiene objetivos de campaña todavía.',
        source: { surface: 'mcp', tool: 'goals_manage', action: 'get' },
      },
    });
    drawn(module);
    expect(screen.queryByTestId('campaign-board')).toBeNull();
    expect(screen.getByText(/no tiene objetivos de campaña/)).toBeTruthy();
  });
});
