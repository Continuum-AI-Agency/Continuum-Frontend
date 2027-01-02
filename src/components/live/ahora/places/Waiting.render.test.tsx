// «Lo que espera de ti» drawn as the approved S1/S5: one row per thing waiting, five shown and the
// rest summed up; «Aplicar en Meta» says «Aplicado» only when the Backend's answer carries the
// executed receipt; «Preguntar por qué» asks Jaina; «Revisar y aprobar» opens the queue; while the
// brand waits to pay the paid buttons say «En pausa» and reconnecting stays. The modules and the
// queue are the gallery's invented morning (../../__gallery__/ahora.ts); the HTTP client is the
// only stand-in: it answers the approve route and the queue's re-read as the Backend does.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type {
  LiveAction,
  LiveActionDecisionResponse,
  LiveInboxAction,
  LiveModule,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import { ahoraSceneHistory, ahoraSceneInbox, ahoraScenePlan } from '../../__gallery__/ahora';

const BRAND_ID = '00000000-0000-4000-8000-00000000a110';
const COLD_IMPORT_TIMEOUT_MS = 30_000;

let answer: (action: LiveInboxAction) => LiveActionDecisionResponse;
let scene: 'morning' | 'afternoon' | 'paused' = 'morning';
const approved: string[] = [];
/** «Deshacer»: the reverse Action the Backend files, and how approving it answers. */
const reverses = new Map<string, LiveInboxAction>();
let undoAnswer: (reverse: LiveInboxAction) => LiveActionDecisionResponse;
const REVERSE_ID = '00000000-0000-4000-8000-0000000000e1';

mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET' }: { path: string; method?: string }) => {
    const revert = /^\/api\/live\/actions\/([^/]+)\/revert$/.exec(path);
    if (revert && method === 'POST') {
      const id = decodeURIComponent(revert[1] ?? '');
      const action = ahoraSceneInbox('morning', 'es').actions.find((one) => one.id === id);
      if (!action) throw new ApiError('not found', 404);
      const reverse = { ...action, id: REVERSE_ID, title: `Deshacer: ${action.title}` };
      reverses.set(REVERSE_ID, reverse);
      return { action: reverse };
    }
    const approve = /^\/api\/live\/actions\/([^/]+)\/approve$/.exec(path);
    if (approve && method === 'POST') {
      const id = decodeURIComponent(approve[1] ?? '');
      approved.push(id);
      const reverse = reverses.get(id);
      if (reverse) return undoAnswer(reverse);
      const action = ahoraSceneInbox('morning', 'es').actions.find((one) => one.id === id);
      if (!action) throw new ApiError('not found', 404);
      return answer(action);
    }
    // The queue read again after a decision: what was decided has left it.
    if (path.startsWith('/api/live/actions?') && path.includes('view=history')) {
      return ahoraSceneHistory(scene, 'es');
    }
    if (path.startsWith('/api/live/actions?') && method === 'GET') {
      const queue = ahoraSceneInbox(scene, 'es');
      return { ...queue, actions: queue.actions.filter((one) => !approved.includes(one.id)) };
    }
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'es' }),
}));

let AhoraWaiting: typeof import('./Waiting').AhoraWaiting;
let LiveContextProvider: typeof import('../../shell/LiveContext').LiveContextProvider;
let LivePauseProvider: typeof import('../paused').LivePauseProvider;
let ArchetypeActionsProvider: typeof import('../../archetypes/actions').ArchetypeActionsProvider;
let inboxQueryKeys: typeof import('../../inbox/keys').inboxQueryKeys;
beforeAll(async () => {
  ({ AhoraWaiting } = await import('./Waiting'));
  ({ LiveContextProvider } = await import('../../shell/LiveContext'));
  ({ LivePauseProvider } = await import('../paused'));
  ({ ArchetypeActionsProvider } = await import('../../archetypes/actions'));
  ({ inboxQueryKeys } = await import('../../inbox/keys'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  approved.length = 0;
  reverses.clear();
});

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../../messages/${ns}/es.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

/** The source ran it; `verified` = the Backend read the platform back and it held (QE-03). */
const executedAs =
  (verified: boolean, undoable = false) =>
  (action: LiveInboxAction): LiveActionDecisionResponse => ({
    outcome: { id: action.id, ok: true, status: 'executed', verified },
    action: {
      ...action,
      status: 'executed',
      receipt: {
        before: action.before,
        after: action.after,
        executedAt: '2026-12-30T15:00:00.000Z',
        summary: 'Leído de vuelta en Meta: en pausa',
        revertPayload: undoable
          ? {
              tool: 'paid_manage',
              action: 'update_entity',
              args: { status: 'ACTIVE' },
              label: 'Vuelve a activarla',
            }
          : null,
        platformRef: 'op-1',
        verified,
      },
    },
  });
const executed = executedAs(true);

function draw({
  at = 'morning',
  paused = false,
  onAction = () => {},
}: {
  at?: 'morning' | 'afternoon' | 'paused';
  paused?: boolean;
  onAction?: (module: LiveModule, action: LiveAction) => void;
} = {}) {
  scene = at;
  const { modules, plan } = ahoraScenePlan(at, 'es');
  const members = (plan.slots.waiting?.modules ?? []).flatMap(
    (id) => modules.find((module) => module.id === id) ?? [],
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData(inboxQueryKeys.list(BRAND_ID, 'pending'), ahoraSceneInbox(at, 'es'));
  client.setQueryData(inboxQueryKeys.sync(BRAND_ID), { changed: 0 });
  const pause = paused
    ? {
        since: '2026-12-20T15:00:00.000Z',
        paidThrough: '2026-12-26T06:00:00.000Z',
        payer: 'you' as const,
      }
    : null;
  const wrap = (children: ReactNode) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" messages={messages} timeZone="UTC">
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <ArchetypeActionsProvider value={{ onAction }}>
            <LivePauseProvider value={pause}>{children}</LivePauseProvider>
          </ArchetypeActionsProvider>
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  render(
    wrap(
      <AhoraWaiting
        locale="es"
        members={members}
        timeZone="America/Mexico_City"
        title="Lo que espera de ti"
        today="2026-12-30"
      />,
    ),
  );
  return { members };
}

const rows = () => screen.queryAllByTestId('live-ahora-waiting-row');
const rowOf = (text: string) => {
  const row = rows().find((one) => one.textContent?.includes(text));
  if (!row) throw new Error(`no row says ${text}`);
  return row;
};

describe('«Lo que espera de ti» on Ahora', () => {
  it('lists the first five rows in S1 order and sums up the rest', () => {
    draw();
    expect(screen.getByTestId('live-ahora-count').textContent).toBe('8');
    expect(rows().map((row) => row.querySelector('p')?.textContent)).toEqual([
      '«Reto 15 min: día 1» no salió',
      '3 publicaciones de LinkedIn no salieron',
      'El costo por clase pasó tu regla',
      'Pausar «Prospección – Video 15s»',
      'Subir «Carrusel – Clase gratis»',
    ]);
    expect(screen.getByTestId('live-ahora-waiting-more').textContent).toContain(
      '3 más: Facebook sin confirmar, 2 borradores para el jueves y 1 aprobación de tu conversación con Claude',
    );
    fireEvent.click(screen.getByText('Ver las 8'));
    expect(rows()).toHaveLength(8);
    expect(screen.queryByTestId('live-ahora-waiting-more')).toBeNull();
  });

  it('keeps a signed impact on one line and spells a budget change with its currency', () => {
    draw();
    const [pause, raise] = [rows()[3], rows()[4]];
    const impact = within(pause as HTMLElement).getByTestId('live-ahora-impact');
    // «−» (U+2212) and «$» are both prefix marks, so a line may break between them: nowrap holds
    // «−$11.00 MXN» together instead of stranding the sign at the end of a line.
    expect(impact.textContent).toBe('\u2212$11.00 MXN');
    expect(impact.className).toContain('whitespace-nowrap');
    expect(within(raise as HTMLElement).getByTestId('live-ahora-change').textContent).toBe(
      '$1,200 MXN→$1,440 MXN',
    );
    expect(raise?.textContent).toContain('$1,440 MXN diarios');
  });

  it('says «Aplicado en Meta» only when the answer carries the executed receipt', async () => {
    answer = executed;
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() =>
      expect(within(row).getByTestId('live-ahora-applied').textContent).toBe('Aplicado en Meta'),
    );
    expect(approved).toEqual([ahoraSceneInbox('morning', 'es').actions[0]?.id]);
  });

  it('sent and not read back says «Enviado · sin confirmar», never «Aplicado» (QE-03)', async () => {
    answer = executedAs(false);
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() =>
      expect(within(row).getByTestId('live-ahora-sent').textContent).toBe(
        'Enviado · sin confirmar',
      ),
    );
    expect(within(row).queryByTestId('live-ahora-applied')).toBeNull();
    expect(row.textContent).not.toContain('Aplicado');
  });

  it('a change that only scheduled a draft says «Programado», never «Aplicado» (RR2)', async () => {
    answer = (action) => {
      const sent = executedAs(false)(action);
      const scheduledFor = '2027-01-08T19:00:00+00:00';
      return {
        outcome: { ...sent.outcome, scheduledFor },
        action: {
          ...sent.action,
          receipt: sent.action.receipt ? { ...sent.action.receipt, scheduledFor } : undefined,
        },
      };
    };
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() =>
      expect(within(row).getByTestId('live-ahora-scheduled').textContent).toBe('Programado'),
    );
    expect(within(row).queryByTestId('live-ahora-applied')).toBeNull();
    expect(within(row).queryByTestId('live-ahora-sent')).toBeNull();
    expect(row.textContent).not.toContain('Aplicado');
  });

  it('«Deshacer» after «Aplicado» files the reverse, approves it and says «Deshecho» once read back (QE-26)', async () => {
    answer = executedAs(true, true);
    undoAnswer = executedAs(true);
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() =>
      expect(within(row).getByTestId('live-ahora-undo').textContent).toBe('Deshacer'),
    );
    fireEvent.click(within(row).getByTestId('live-ahora-undo'));
    await waitFor(() =>
      expect(within(row).getByTestId('live-ahora-undone').textContent).toBe('Deshecho'),
    );
    expect(approved).toEqual([ahoraSceneInbox('morning', 'es').actions[0]?.id, REVERSE_ID]);
    expect(within(row).queryByTestId('live-ahora-undo')).toBeNull();
  });

  it('«Deshacer» of a change only sent, and an undo not read back, say so (QE-26)', async () => {
    answer = executedAs(false, true);
    undoAnswer = executedAs(false);
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() => expect(within(row).getByTestId('live-ahora-sent')).toBeTruthy());
    fireEvent.click(within(row).getByTestId('live-ahora-undo'));
    await waitFor(() =>
      expect(within(row).getByTestId('live-ahora-undone').textContent).toBe(
        'Deshacer enviado · sin confirmar',
      ),
    );
    // Told like «Enviado · sin confirmar» (the warning tone), not like a quiet «Deshecho».
    expect(within(row).getByTestId('live-ahora-undone').getAttribute('data-state')).toBe(
      'undo_sent',
    );
  });

  it('an undo the platform refused keeps «Deshacer» and says why (QE-26)', async () => {
    answer = executedAs(true, true);
    undoAnswer = (reverse) => ({
      outcome: {
        id: reverse.id,
        ok: false,
        code: 'upstream_error',
        error: 'Meta no tomó el cambio.',
      },
      action: reverse,
    });
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() => expect(within(row).getByTestId('live-ahora-undo')).toBeTruthy());
    fireEvent.click(within(row).getByTestId('live-ahora-undo'));
    await waitFor(() =>
      expect(within(row).getByRole('alert').textContent).toBe('Meta no tomó el cambio.'),
    );
    expect(within(row).getByTestId('live-ahora-applied').textContent).toBe('Aplicado en Meta');
    expect(within(row).getByTestId('live-ahora-undo')).toBeTruthy();
  });

  it('offers no «Deshacer» when the change has no way back', async () => {
    answer = executed;
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() => expect(within(row).getByTestId('live-ahora-applied')).toBeTruthy());
    expect(within(row).queryByTestId('live-ahora-undo')).toBeNull();
  });

  it('says it was approved, not applied, when the source has not run it yet', async () => {
    answer = (action) => ({
      outcome: { id: action.id, ok: true, status: 'approved' },
      action: { ...action, status: 'approved' },
    });
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() =>
      expect(within(row).getByRole('status').textContent).toBe(
        'Aprobado · se aplica en un momento',
      ),
    );
    expect(within(row).queryByTestId('live-ahora-applied')).toBeNull();
  });

  it('keeps the button and says why when the source refuses', async () => {
    answer = (action) => ({
      outcome: { id: action.id, ok: false, status: 'failed', error: 'Meta no respondió' },
      action: { ...action, status: 'failed' },
    });
    draw();
    const row = rowOf('Pausar «Prospección');
    fireEvent.click(within(row).getByTestId('live-ahora-apply'));
    await waitFor(() =>
      expect(within(row).getByRole('alert').textContent).toBe('Meta no respondió'),
    );
    expect(within(row).getByTestId('live-ahora-apply').textContent).toBe('Aplicar en Meta');
  });

  it('asks Jaina why, about the Scout alert', () => {
    const asked: LiveAction[] = [];
    draw({ onAction: (_module, action) => asked.push(action) });
    fireEvent.click(within(rowOf('El costo por clase')).getByText('Preguntar por qué'));
    expect(asked).toEqual([
      {
        label: 'Preguntar por qué',
        kind: 'ask',
        value: '¿Por qué el costo por clase pasó tu regla?',
      },
    ]);
  });

  it('opens the approval queue for the drafts', () => {
    draw();
    fireEvent.click(screen.getByText('Ver las 8'));
    let opened = 0;
    const count = () => {
      opened += 1;
    };
    window.addEventListener('live:open-inbox', count);
    fireEvent.click(within(rowOf('borradores salen mañana')).getByText('Revisar y aprobar'));
    window.removeEventListener('live:open-inbox', count);
    expect(opened).toBe(1);
  });

  it('with nothing beyond the first five, says how much of today is done and where it is', async () => {
    draw({ at: 'afternoon' });
    expect(rows().map((row) => row.querySelector('p')?.textContent)).toEqual([
      '2 borradores salen mañana',
    ]);
    await waitFor(() =>
      expect(screen.getByTestId('live-ahora-waiting-done').textContent).toBe(
        'Hiciste 7 de 8 hoy · lo hecho está en Ejecutar › Hecho',
      ),
    );
  });

  it('while the brand waits to pay, the paid buttons say «En pausa» and reconnecting stays', () => {
    draw({ at: 'paused', paused: true });
    expect(screen.getByText('quedan aquí · se aplican cuando se pague')).toBeTruthy();
    // Scout reads nothing while paused (no figures): its row is not there.
    expect(rows().some((row) => row.textContent?.includes('El costo por clase'))).toBe(false);
    const pausedButtons = screen
      .getAllByTestId('live-ahora-paused-button')
      .map((b) => b.textContent);
    expect(pausedButtons).toEqual([
      'ReprogramarEn pausa',
      'Aplicar en MetaEn pausa',
      'Aplicar en MetaEn pausa',
    ]);
    expect(screen.queryByTestId('live-ahora-apply')).toBeNull();
    expect(
      within(rowOf('LinkedIn')).getByText('Reconectar LinkedIn').closest('button, a'),
    ).not.toBeNull();
  });
});
