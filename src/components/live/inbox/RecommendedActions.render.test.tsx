// "Recommended actions" on the canvas: the approval queue, drawn from the inbox answers a real
// live:inbox:bench run recorded (__fixtures__/recorded.json). Each row opens to what it does, where,
// why, the expected effect and what happens if it is not done; one, the selected or all can be
// approved; an approved change is listed with Undo, which files the reverse change and approves it.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type LiveActionOutcome, liveActionsListResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEs from '../../../../messages/common/es.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import { LivePauseProvider } from '../ahora/paused';
import recorded from './__fixtures__/recorded.json';
import type * as RecommendedModule from './RecommendedActions';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const pending = liveActionsListResponseSchema.parse(recorded.pendingDatasetOwner);
const history = liveActionsListResponseSchema.parse(recorded.history);
const BRAND = pending.actions[0]?.brandId ?? '';
const undoable = history.actions.find(
  (action) => action.status === 'executed' && action.receipt?.revertPayload,
);

type Call = { path: string; method: string; body: Record<string, unknown> | undefined };
const calls: Call[] = [];
/** How many proposals the sync says it changed, and whether it fails. */
let syncChanged = 0;
let syncFails = false;
const waiting = {
  total: pending.actions.length + 2,
  posts: 1,
  optimizer: pending.actions.length - 1,
  executions: 2,
  other: 0,
};
/** The reverse changes Undo filed, by id. */
const reverses = new Set<string>();
/** Whether the Backend read the platform back after running a change (QE-03). */
let readBack = true;
/** The queue with its first change writing to the platform (the recording's are all internal). */
let firstOnPlatform = false;
const served = () =>
  firstOnPlatform
    ? {
        ...pending,
        actions: pending.actions.map((action, i) =>
          i === 0 ? { ...action, writesPlatform: true } : action,
        ),
      }
    : pending;
const onPlatform = (id: string) => served().actions.find((a) => a.id === id)?.writesPlatform;

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: Record<string, unknown>;
  }) => {
    calls.push({ path, method, body });
    const [route, query = ''] = path.split('?');
    const params = new URLSearchParams(query);
    if (route === '/api/live/actions/sync') {
      if (syncFails) throw new Error('sync failed');
      return { sources: [], changed: syncChanged };
    }
    if (route === '/api/live/actions/count') return { pending: pending.actions.length, waiting };
    if (route === '/api/live/actions') return params.get('view') === 'history' ? history : served();
    if (route === '/api/live/actions/bulk') {
      const ids = (body?.ids ?? []) as string[];
      const results: LiveActionOutcome[] = ids.map((id) => ({
        id,
        ok: true,
        status: 'executed',
        ...(onPlatform(id) ? { verified: readBack } : {}),
      }));
      return { results, actions: [] };
    }
    const decide = route?.match(/^\/api\/live\/actions\/([^/]+)\/(approve|revert)$/);
    if (decide) {
      const [, id = '', verb] = decide;
      const action = [...pending.actions, ...history.actions].find((a) => a.id === id);
      if (verb === 'revert' && action) {
        const reverse = { ...action, id: crypto.randomUUID(), status: 'proposed', revertOf: id };
        reverses.add(reverse.id);
        return { action: reverse };
      }
      if (verb === 'approve' && (action || reverses.has(id)))
        return {
          outcome: {
            id,
            ok: true,
            status: 'executed',
            ...(onPlatform(id) ? { verified: readBack } : {}),
          },
          action: { ...(action ?? pending.actions[0]), id, status: 'executed' },
        };
    }
    throw new Error(`unexpected request ${method} ${path}`);
  },
}));

mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: () => () => undefined,
}));

let Recommended: typeof RecommendedModule;
beforeAll(async () => {
  Recommended = await import('./RecommendedActions');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  calls.length = 0;
  syncChanged = 0;
  syncFails = false;
  readBack = true;
  firstOnPlatform = false;
});

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="es"
        messages={{ common: commonEs, dashboard: dashboardEs }}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const drawn = () =>
  render(
    <Providers>
      <Recommended.RecommendedActions brandId={BRAND} />
    </Providers>,
  );

const posts = (suffix: string) =>
  calls.filter((call) => call.method === 'POST' && call.path.endsWith(suffix));

describe('Recommended actions', () => {
  it("while the queue is read, says so (Live's one loading state), then lists it", async () => {
    // A bare shimmer drew no word and no mark: the browser bench read it as a ready frame that
    // draws nothing (mobile-390-dark), and a screen reader heard nothing at all.
    drawn();
    const loading = screen.getByTestId('recommended-actions-loading');
    expect(loading.getAttribute('role')).toBe('status');
    expect(loading.textContent).toContain('Leyendo las propuestas…');
    expect(await screen.findAllByTestId('recommended-action')).toHaveLength(pending.actions.length);
    expect(screen.queryByTestId('recommended-actions-loading')).toBeNull();
  });

  it('lists every pending recommendation and says nothing changes until it is approved', async () => {
    drawn();
    const rows = await screen.findAllByTestId('recommended-action');
    expect(rows).toHaveLength(pending.actions.length);
    // The one total every surface says, with what it is made of.
    await waitFor(() =>
      expect(screen.getByTestId('recommended-waiting').textContent).toBe(
        `${waiting.total} acciones esperan tu aprobación`,
      ),
    );
    expect(screen.getByTestId('recommended-waiting-parts').textContent).toBe(
      `: 1 publicación, ${waiting.optimizer} del Optimizador y 2 en Ejecutar`,
    );
    expect(screen.getByTestId('recommended-actions').textContent).toContain(
      'Nada cambia en tus cuentas hasta que lo apruebas.',
    );
  });

  it('brings the queue in step once when it opens, and reads it again only if that changed it', async () => {
    const reads = () => calls.filter((call) => call.path.includes('view=pending')).length;
    drawn();
    await screen.findAllByTestId('recommended-action');
    await waitFor(() => expect(posts('/sync')).toHaveLength(1));
    expect(posts('/sync')[0]?.body).toEqual({ brandId: BRAND });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads()).toBe(1);

    cleanup();
    calls.length = 0;
    syncChanged = 3;
    drawn();
    await waitFor(() => expect(reads()).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posts('/sync')).toHaveLength(1);
    expect(reads()).toBe(2);
  });

  it('keeps the stored queue when the sync fails', async () => {
    syncFails = true;
    drawn();
    await waitFor(() => expect(posts('/sync')).toHaveLength(1));
    expect(await screen.findAllByTestId('recommended-action')).toHaveLength(pending.actions.length);
  });

  it('opens a row to what it does, where, why, the expected effect and what if not done', async () => {
    drawn();
    const [first] = await screen.findAllByTestId('recommended-action');
    const action = pending.actions[0];
    if (!first || !action) throw new Error('no row');
    expect(within(first).queryByTestId('recommended-action-detail')).toBeNull();
    fireEvent.click(within(first).getByTestId('recommended-action-toggle'));
    const detail = within(first).getByTestId('recommended-action-detail');
    expect(detail.textContent).toContain('Qué hace');
    expect(within(first).getByTestId('recommended-action-where').textContent).toContain(
      action.target.name,
    );
    if (action.projectedImpact?.text)
      expect(within(first).getByTestId('recommended-action-why').textContent).toBe(
        action.projectedImpact.text,
      );
    expect(within(first).getByTestId('recommended-action-if-not').textContent).toContain(
      'La cuenta sigue igual',
    );
  });

  it('approves one, the selected ones, or all of them, and nothing before a click', async () => {
    drawn();
    const rows = await screen.findAllByTestId('recommended-action');
    expect(posts('/approve')).toHaveLength(0);
    expect(posts('/bulk')).toHaveLength(0);

    const [first, second, third] = rows;
    if (!first || !second || !third) throw new Error('fewer rows than recorded');
    fireEvent.click(within(first).getByTestId('recommended-action-approve'));
    await waitFor(() => expect(posts('/approve')).toHaveLength(1));
    expect(posts('/approve')[0]?.path).toContain(pending.actions[0]?.id ?? '');

    fireEvent.click(within(second).getByTestId('recommended-action-select'));
    fireEvent.click(within(third).getByTestId('recommended-action-select'));
    fireEvent.click(screen.getByTestId('recommended-approve-selected'));
    await waitFor(() => expect(posts('/bulk')).toHaveLength(1));
    expect(posts('/bulk')[0]?.body).toMatchObject({
      ids: [pending.actions[1]?.id, pending.actions[2]?.id],
      decision: 'approve',
    });

    fireEvent.click(screen.getByTestId('recommended-approve-all'));
    await waitFor(() => expect(posts('/bulk')).toHaveLength(2));
    expect((posts('/bulk')[1]?.body?.ids as string[]).length).toBe(pending.actions.length);
  });

  it('counts «aplicadas» only for changes the platform read back (QE-03)', async () => {
    firstOnPlatform = true;
    readBack = false;
    drawn();
    const [first] = await screen.findAllByTestId('recommended-action');
    if (!first) throw new Error('no row');
    fireEvent.click(within(first).getByTestId('recommended-action-approve'));
    await waitFor(() => expect(screen.getByText('1 enviada sin confirmar.')).toBeTruthy());
    expect(screen.queryByText(/aplicada/)).toBeNull();
    // Read back: «aplicada». A change inside Continuum has no platform to read and counts as done.
    fireEvent.click(screen.getByTestId('recommended-approve-all'));
    await waitFor(() => expect(posts('/bulk')).toHaveLength(1));
    const total = pending.actions.length;
    await waitFor(() =>
      expect(screen.getByText(`${total - 1} aplicadas, 1 enviada sin confirmar.`)).toBeTruthy(),
    );
  });

  it('paused for non-payment (S5): every approve button says «En pausa» and approves nothing', async () => {
    render(
      <Providers>
        <LivePauseProvider value={{ since: null, paidThrough: null, payer: 'you' }}>
          <Recommended.RecommendedActions brandId={BRAND} />
        </LivePauseProvider>
      </Providers>,
    );
    const rows = await screen.findAllByTestId('recommended-action');
    expect(screen.queryByTestId('recommended-action-approve')).toBeNull();
    expect(screen.queryByTestId('recommended-approve-all')).toBeNull();
    const paused = screen.getAllByTestId('recommended-action-paused');
    expect(paused.length).toBeGreaterThan(rows.length - 1);
    for (const button of paused) {
      expect(button.textContent).toBe('En pausa');
      expect((button as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(button);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posts('/approve')).toHaveLength(0);
    expect(posts('/bulk')).toHaveLength(0);
  });

  it('lists an approved change with Undo, which files the reverse change and approves it', async () => {
    if (!undoable) throw new Error('the recording holds no undoable receipt');
    drawn();
    const applied = await screen.findAllByTestId('recommended-applied-row');
    const row = applied.find((node) => node.textContent?.includes(undoable.title));
    if (!row) throw new Error('the undoable change is not listed');
    fireEvent.click(within(row).getByTestId('recommended-applied-undo'));
    await waitFor(() => expect(posts('/approve')).toHaveLength(1));
    expect(posts('/revert')[0]?.path).toContain(undoable.id);
    expect(reverses.has(decodeURIComponent(posts('/approve')[0]?.path.split('/')[4] ?? ''))).toBe(
      true,
    );
  });
});
