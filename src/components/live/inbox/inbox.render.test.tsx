// The inbox counter, the pending inbox and the receipts, drawn from answers recorded by a real
// live:inbox:bench run on a beta brand (__fixtures__/recorded.json): the Optimizer's real pending
// recommendations on the dataset-owner brand, the organic drafts ready to publish and a chat
// proposal on the target brand, and the receipts of the bench's watch-rule cycle.
// Re-record: cd Continuum-Backend && bun --no-env-file --env-file=.env \
//   scripts/live/inbox.bench.ts --record

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type LiveActionOutcome,
  type LiveActionsListResponse,
  type LiveInboxAction,
  liveActionsListResponseSchema,
  type PrelaunchResult,
  prelaunchResultSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import recordedReviews from '../prelaunch/__fixtures__/recorded.json';
import recorded from './__fixtures__/recorded.json';
import type * as InboxModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const optimizerList = liveActionsListResponseSchema.parse(recorded.pendingDatasetOwner);
const targetList = liveActionsListResponseSchema.parse(recorded.pendingTarget);
const history = liveActionsListResponseSchema.parse(recorded.history);
const OWNER_BRAND = optimizerList.actions[0]?.brandId ?? '';
const TARGET_BRAND = targetList.actions[0]?.brandId ?? '';
const failedReceipt = history.actions.find((a) => a.status === 'failed' && a.error);

type Call = { path: string; method: string; body: Record<string, unknown> | undefined };
const calls: Call[] = [];
let readOnly = false;
/** How the actions list answers: the recorded list, a failed read, or an empty one. */
let listMode: 'recorded' | 'fail' | 'empty' = 'recorded';
let broadcast: ((row: Record<string, string>) => void) | undefined;
/** What the pre-launch review answers for the target a card sends. */
let reviewAnswer: PrelaunchResult = prelaunchResultSchema.parse(recordedReviews.paidBlockedByName);

const withAccess = (list: LiveActionsListResponse): LiveActionsListResponse =>
  readOnly
    ? { ...list, access: { role: 'viewer', canApprove: false, canApproveAdmin: false } }
    : list;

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
    if (path === '/api/live/prelaunch') return reviewAnswer;
    const [route, query = ''] = path.split('?');
    const params = new URLSearchParams(query);
    const brand = params.get('brandId') ?? String(body?.brandId ?? '');
    if (route === '/api/live/actions/sync' && method === 'POST')
      return { sources: (brand === OWNER_BRAND ? optimizerList : targetList).sources };
    if (route === '/api/live/actions/count')
      return { pending: (brand === OWNER_BRAND ? optimizerList : targetList).pending };
    if (route === '/api/live/actions') {
      if (listMode === 'fail') throw new Error('the inbox could not be read');
      if (listMode === 'empty') return { ...withAccess(targetList), actions: [], pending: 0 };
      if (params.get('view') === 'history') return withAccess(history);
      return { ...withAccess(brand === OWNER_BRAND ? optimizerList : targetList), sources: [] };
    }
    if (route === '/api/live/actions/bulk') {
      const ids = (body?.ids ?? []) as string[];
      const results: LiveActionOutcome[] = ids.map((id, i) =>
        i === ids.length - 1 && failedReceipt
          ? {
              id,
              ok: false,
              status: 'failed',
              code: 'unknown_scope',
              error: failedReceipt.error ?? '',
            }
          : { id, ok: true, status: 'executed' },
      );
      return { results, actions: [] };
    }
    const decide = route?.match(/^\/api\/live\/actions\/([^/]+)\/(approve|reject|revert)$/);
    if (decide) {
      const action = [...optimizerList.actions, ...targetList.actions, ...history.actions].find(
        (a) => a.id === decide[1],
      );
      if (!action) throw new Error(`unknown action ${decide[1]}`);
      if (decide[2] === 'revert')
        return {
          action: { ...action, id: crypto.randomUUID(), status: 'proposed', revertOf: action.id },
        };
      const status = decide[2] === 'approve' ? 'executed' : 'rejected';
      return { outcome: { id: action.id, ok: true, status }, action: { ...action, status } };
    }
    throw new Error(`unexpected request ${method} ${path}`);
  },
}));

mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: ({
    bindings,
  }: {
    bindings: { onRow: (row: Record<string, string>) => void }[];
  }) => {
    broadcast = bindings[0]?.onRow;
    return () => {
      broadcast = undefined;
    };
  },
}));

let Inbox: typeof InboxModule;
beforeAll(async () => {
  Inbox = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  calls.length = 0;
  readOnly = false;
  listMode = 'recorded';
});

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={
          locale === 'es'
            ? { common: commonEs, dashboard: dashboardEs }
            : { common: commonEn, dashboard: dashboardEn }
        }
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('InboxCounter', () => {
  it('counts the pending changes recorded from a beta brand', async () => {
    render(
      <Providers>
        <Inbox.InboxCounter brandId={OWNER_BRAND} />
      </Providers>,
    );
    const button = screen.getByTestId('inbox-counter');
    await waitFor(() =>
      expect(button.getAttribute('data-pending')).toBe(String(optimizerList.pending)),
    );
    expect(screen.getByTestId('inbox-counter-badge').textContent).toBe(
      String(optimizerList.pending),
    );
    expect(button.getAttribute('aria-label')).toContain('esperan tu aprobación');
  });
});

describe('ActionInbox — pending', () => {
  it('syncs once on open and only reads stored proposals after an update', async () => {
    render(
      <Providers>
        <Inbox.InboxCounter brandId={OWNER_BRAND} />
        <Inbox.ActionInbox brandId={OWNER_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    await screen.findAllByTestId('inbox-action');
    broadcast?.({ _table: 'live_actions', brand_id: OWNER_BRAND });
    await waitFor(() =>
      expect(calls.filter((c) => c.path.includes('view=pending'))).toHaveLength(2),
    );
    expect(calls.filter((c) => c.path.endsWith('/sync'))).toHaveLength(1);
  });

  it("lists the Optimizer's real pending recommendations with target, before → after and impact", async () => {
    render(
      <Providers>
        <Inbox.ActionInbox brandId={OWNER_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    const items = await screen.findAllByTestId('inbox-action');
    expect(items.length).toBe(optimizerList.actions.length);
    const group = screen.getByTestId('inbox-group');
    expect(group.getAttribute('data-origin')).toBe('optimizer');
    const first = optimizerList.actions[0];
    const card = items.find((el) => el.getAttribute('data-action-id') === first?.id) as HTMLElement;
    expect(within(card).getByTestId('inbox-action-target').textContent).toContain(
      first?.target.name ?? '',
    );
    const rows = within(card).getAllByTestId('inbox-diff-row');
    expect(rows.some((row) => (row.textContent ?? '').includes('pendiente'))).toBe(true);
    expect(rows.some((row) => (row.textContent ?? '').includes('aprobada'))).toBe(true);
    const impact = within(card).getByTestId('inbox-action-impact').textContent ?? '';
    if (first?.projectedImpact) expect(impact).toContain(first.projectedImpact.text.slice(0, 20));
    else expect(impact).toContain('La fuente no proyecta un impacto');
    // The sources that had nothing say so, with their reason.
    const sources = screen.getAllByTestId('inbox-source');
    expect(sources.length).toBe(optimizerList.sources.filter((s) => s.status !== 'ok').length);
  });

  it('groups the target brand by origin (chat, Live forms, organic drafts)', async () => {
    render(
      <Providers locale="en">
        <Inbox.ActionInbox brandId={TARGET_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    await screen.findAllByTestId('inbox-action');
    const origins = screen.getAllByTestId('inbox-group').map((g) => g.getAttribute('data-origin'));
    expect(new Set(origins)).toEqual(new Set(targetList.actions.map((a) => a.origin)));
    expect(screen.getByText('Organic drafts')).toBeTruthy();
  });

  it('bulk-approves each item on its own and names the one that failed', async () => {
    render(
      <Providers>
        <Inbox.ActionInbox brandId={OWNER_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    await screen.findAllByTestId('inbox-action');
    fireEvent.click(screen.getByTestId('inbox-select-all'));
    fireEvent.click(screen.getByTestId('inbox-bulk-approve'));
    const results = await screen.findByTestId('inbox-bulk-results');
    const bulk = calls.find((c) => c.path === '/api/live/actions/bulk');
    expect(bulk?.body?.decision).toBe('approve');
    expect((bulk?.body?.ids as string[]).length).toBe(optimizerList.actions.length);
    expect(results.textContent).toContain(`${optimizerList.actions.length - 1} decididas, 1 falló`);
    const failures = screen.getAllByTestId('inbox-bulk-failure');
    expect(failures.length).toBe(1);
    expect(failures[0]?.textContent).toContain(failedReceipt?.error?.slice(0, 20) ?? '');
  });

  it('rejects with a note that is sent back for the agent', async () => {
    render(
      <Providers>
        <Inbox.ActionInbox brandId={OWNER_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    const [card] = await screen.findAllByTestId('inbox-action');
    fireEvent.click(within(card as HTMLElement).getByTestId('inbox-action-reject'));
    fireEvent.change(screen.getByTestId('inbox-reject-note'), {
      target: { value: 'Mejor la semana que entra' },
    });
    fireEvent.click(screen.getByTestId('inbox-reject-confirm'));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/reject'))).toBe(true));
    expect(calls.find((c) => c.path.endsWith('/reject'))?.body?.note).toBe(
      'Mejor la semana que entra',
    );
  });

  it('rejects the selected in bulk with one note for the agent', async () => {
    render(
      <Providers>
        <Inbox.ActionInbox brandId={OWNER_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    await screen.findAllByTestId('inbox-action');
    fireEvent.click(screen.getByTestId('inbox-select-all'));
    fireEvent.click(screen.getByTestId('inbox-bulk-reject'));
    expect(calls.some((c) => c.path === '/api/live/actions/bulk')).toBe(false);
    fireEvent.change(screen.getByTestId('inbox-bulk-reject-note'), {
      target: { value: 'Esperemos al cierre de mes' },
    });
    fireEvent.click(screen.getByTestId('inbox-bulk-reject-confirm'));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/live/actions/bulk')).toBe(true));
    const bulk = calls.find((c) => c.path === '/api/live/actions/bulk');
    expect(bulk?.body?.decision).toBe('reject');
    expect(bulk?.body?.note).toBe('Esperemos al cierre de mes');
  });

  it('is read-only for a role that cannot approve', async () => {
    readOnly = true;
    render(
      <Providers>
        <Inbox.ActionInbox brandId={OWNER_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    const items = await screen.findAllByTestId('inbox-action');
    expect(items.length).toBe(optimizerList.actions.length);
    expect(screen.getByTestId('inbox-read-only')).toBeTruthy();
    expect(screen.queryByTestId('inbox-action-approve')).toBeNull();
    expect(screen.queryByTestId('inbox-bulk-bar')).toBeNull();
    expect(items.every((el) => el.getAttribute('data-decidable') === 'false')).toBe(true);
  });
});

describe('ActionInbox — the shared Live states', () => {
  const stateOf = (testId: string) => screen.getByTestId(testId).getAttribute('data-live-state');

  it('reads with the shared loading state, then says an empty inbox is empty', async () => {
    listMode = 'empty';
    render(
      <Providers>
        <Inbox.ActionInbox brandId={TARGET_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    expect(stateOf('inbox-loading')).toBe('loading');
    await waitFor(() => expect(stateOf('inbox-empty')).toBe('empty'));
    expect(screen.getByTestId('inbox-empty').textContent).toContain(
      'No hay cambios esperando aprobación.',
    );
  });

  it('says a failed read failed, with a retry that reads again', async () => {
    listMode = 'fail';
    render(
      <Providers>
        <Inbox.ActionInbox brandId={TARGET_BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    await waitFor(() => expect(stateOf('inbox-error')).toBe('error'), { timeout: 5000 });
    expect(screen.getByTestId('inbox-error').textContent).toContain('No se pudo leer la bandeja.');
    const before = calls.filter((c) => c.path.startsWith('/api/live/actions?')).length;
    listMode = 'empty';
    fireEvent.click(within(screen.getByTestId('inbox-error')).getByText('Reintentar'));
    await waitFor(() => expect(stateOf('inbox-empty')).toBe('empty'));
    expect(calls.filter((c) => c.path.startsWith('/api/live/actions?')).length).toBe(before + 1);
  });
});

describe('ActionInbox — receipts', () => {
  it('shows each receipt with who decided it, the session it came from and Revert', async () => {
    const opened: string[] = [];
    render(
      <Providers>
        <Inbox.ActionInbox
          brandId={TARGET_BRAND}
          open
          onOpenChange={() => undefined}
          initialTab="history"
          onOpenSession={(ref) => opened.push(ref.sessionId)}
        />
      </Providers>,
    );
    const receipts = await screen.findAllByTestId('inbox-receipt');
    expect(receipts.length).toBe(history.actions.length);
    const executed = history.actions.find(
      (a) => a.status === 'executed' && a.receipt?.revertPayload,
    );
    expect(executed).toBeDefined();
    const card = receipts.find(
      (el) => el.getAttribute('data-action-id') === executed?.id,
    ) as HTMLElement;
    expect(within(card).getByTestId('inbox-receipt-who').textContent).toContain(
      `Aprobado por ${executed?.decidedByName ?? ''}`,
    );
    expect(within(card).getByTestId('inbox-receipt-summary').textContent).toContain(
      executed?.receipt?.summary.slice(0, 15) ?? '',
    );
    if (executed?.sessionRef) {
      fireEvent.click(within(card).getByTestId('inbox-receipt-session'));
      expect(opened).toEqual([executed.sessionRef.sessionId]);
    }
    fireEvent.click(within(card).getByTestId('inbox-receipt-revert'));
    expect(await screen.findByTestId('inbox-notice')).toBeTruthy();
    expect(calls.some((c) => c.path === `/api/live/actions/${executed?.id}/revert`)).toBe(true);
    const failed = receipts.find((el) => el.getAttribute('data-status') === 'failed');
    if (failed) expect(within(failed).getByTestId('inbox-receipt-error')).toBeTruthy();
  });
});

describe('ActionCard — the pre-launch review a form sent along', () => {
  const NOTE = 'Nombre aprobado por el cliente para la campaña de diciembre.';
  const paidTarget = {
    kind: 'paid',
    level: 'campaign',
    intent: 'create',
    name: 'Campaña diciembre',
  } as const;
  const base = optimizerList.actions[0] as LiveInboxAction;
  const carriedAction = (exception: { note: string; redKeys: string[] } | null): LiveInboxAction =>
    ({
      ...base,
      origin: 'live_executable',
      confirm: {
        tool: 'live_execute',
        action: 'confirm',
        token: 'tok',
        args: {
          moduleId: base.id,
          prelaunch: {
            target: paidTarget,
            targetHash: 'sha256:a04ec0ae4280e',
            redKeys: exception?.redKeys ?? ['naming'],
            exception,
          },
        },
      },
    }) as LiveInboxAction;
  const access = { role: 'owner', canApprove: true, canApproveAdmin: true } as const;
  const noop = () => undefined;
  const draw = (action: LiveInboxAction, onApprove: (note?: string) => void = noop) => {
    render(
      <Providers>
        <ul>
          <Card
            action={action}
            access={access}
            selected={false}
            onSelect={noop}
            onApprove={onApprove}
            onReject={noop}
            busy={null}
          />
        </ul>
      </Providers>,
    );
  };
  let Card: typeof import('./ActionCard').ActionCard;
  beforeAll(async () => {
    Card = (await import('./ActionCard')).ActionCard;
  });

  it('shows the exception note and the reds it covers, and approves with it', async () => {
    reviewAnswer = prelaunchResultSchema.parse(recordedReviews.paidBlockedByName);
    const approved: Array<string | undefined> = [];
    draw(carriedAction({ note: NOTE, redKeys: ['naming'] }), (note) => approved.push(note));
    const carried = await screen.findByTestId('prelaunch-carried-exception');
    expect(carried.textContent).toContain(NOTE);
    expect(carried.textContent).toContain('Nombre de la cuenta');
    // The review is run again on what is being approved, and the carried note stands for its red.
    expect(calls.find((c) => c.path === '/api/live/prelaunch')?.body?.target).toEqual(paidTarget);
    expect(screen.queryByTestId('prelaunch-exception-note')).toBeNull();
    const approve = screen.getByTestId('inbox-action-approve') as HTMLButtonElement;
    await waitFor(() => expect(approve.disabled).toBe(false));
    fireEvent.click(approve);
    expect(approved).toEqual([NOTE]);
    // A card that reviews a write is approved on its own, never in bulk.
    expect(screen.queryByTestId('inbox-action-select')).toBeNull();
  });

  it('keeps Approve off for a red the carried note was not written for', async () => {
    reviewAnswer = prelaunchResultSchema.parse(recordedReviews.paidOffSchema);
    const approved: Array<string | undefined> = [];
    draw(carriedAction({ note: NOTE, redKeys: ['naming'] }), (note) => approved.push(note));
    expect(await screen.findByTestId('prelaunch-carried-new')).toBeTruthy();
    const approve = screen.getByTestId('inbox-action-approve') as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('prelaunch-exception-note'), {
      target: { value: 'Voz, nombre y ritmo revisados con el cliente.' },
    });
    await waitFor(() => expect(approve.disabled).toBe(false));
    fireEvent.click(approve);
    expect(approved).toEqual(['Voz, nombre y ritmo revisados con el cliente.']);
  });

  it('keeps Approve off for a red when the proposal came with no note', async () => {
    reviewAnswer = prelaunchResultSchema.parse(recordedReviews.paidBlockedByName);
    draw(carriedAction(null));
    await screen.findByTestId('prelaunch-checks');
    const approve = screen.getByTestId('inbox-action-approve') as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    expect(screen.queryByTestId('prelaunch-carried-exception')).toBeNull();
    fireEvent.change(screen.getByTestId('prelaunch-exception-note'), {
      target: { value: 'Aprobado por el cliente por mensaje.' },
    });
    await waitFor(() => expect(approve.disabled).toBe(false));
  });

  it('leaves an action filed without a review as it was: no checklist', () => {
    draw(base);
    expect(screen.queryByTestId('prelaunch-checklist')).toBeNull();
    expect(screen.getByTestId('inbox-action-approve')).toBeTruthy();
  });
});
