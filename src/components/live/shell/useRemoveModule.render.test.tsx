// Removing a module with Undo (Wave 1.6): the module leaves the canvas at once, a toast offers
// Undo, and Undo revives it by `place` with its own id and read, then moves it back to where it
// stood. A refused removal puts the module back; a failed Undo says so.
// Stand-ins: the HTTP client (answers each envelope the way the Backend does) and the toast sink.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveModule, LiveOpEnvelope } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ToastOptions } from '@/components/ui/ToastProvider';
import { liveQueryKeys } from '@/lib/live/cache';
import en from '../../../../messages/dashboard/en.json';
import es from '../../../../messages/dashboard/es.json';
import { BRAND_ID, liveModule, moduleId, nowCanvas } from './__fixtures__/canvas';
import { undoRemoveOps } from './startFresh';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const sent: LiveOpEnvelope[] = [];
const failing = { remove: false, place: false };
mock.module('@/lib/api/http', () => {
  const request = async ({ path, body }: { path: string; body?: LiveOpEnvelope }) => {
    if (path !== '/api/live/ops' || !body) throw new Error(`unexpected ${path}`);
    sent.push(body);
    if (failing.remove && body.ops[0]?.op === 'remove') throw new Error('refused');
    if (failing.place && body.ops[0]?.op === 'place') throw new Error('refused');
    const modules = body.ops.flatMap((op, index) => {
      if (op.op === 'remove')
        return [
          liveModule(Number(op.moduleId?.slice(-12)), { state: 'removed', seq: 100 + index }),
        ];
      if (op.op === 'place') return [liveModule(Number(op.module?.id?.slice(-12)), { seq: 200 })];
      return [];
    });
    return { modules };
  };
  return { request, http: { request } };
});
const toasts: ToastOptions[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: (options: ToastOptions) => toasts.push(options) }),
}));

let useRemoveModule: typeof import('./useRemoveModule').useRemoveModule;
let LiveContextProvider: typeof import('./LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ useRemoveModule } = await import('./useRemoveModule'));
  ({ LiveContextProvider } = await import('./LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  failing.remove = false;
  failing.place = false;
});

function Remove({ module }: { module: LiveModule }) {
  const remove = useRemoveModule();
  return (
    <button type="button" onClick={() => remove(module)}>
      remove
    </button>
  );
}

function setup(modules: LiveModule[], target: LiveModule, locale: 'es' | 'en' = 'es') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(liveQueryKeys.now(BRAND_ID), nowCanvas(modules));
  render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={{ dashboard: locale === 'es' ? es : en }}
      >
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <Remove module={target} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  const held = () =>
    queryClient.getQueryData<ReturnType<typeof nowCanvas>>(liveQueryKeys.now(BRAND_ID));
  return { held };
}

const click = () =>
  act(async () => {
    fireEvent.click(screen.getByText('remove'));
  });

describe('undoRemoveOps', () => {
  it('revives the module by place with its own id and read, then moves it back', () => {
    const module = liveModule(2, { title: 'CPA' });
    const ops = undoRemoveOps(module, [moduleId(1), moduleId(2), moduleId(3)]);
    expect(ops).toHaveLength(2);
    expect(ops[0]).toMatchObject({
      op: 'place',
      module: { id: moduleId(2), type: module.type, envelope: module.envelope },
    });
    expect(ops[1]).toEqual({ op: 'move', moduleId: moduleId(2), position: 1 });
  });

  it('only places when the module was not in the order', () => {
    expect(undoRemoveOps(liveModule(7), [moduleId(1)])).toHaveLength(1);
  });
});

describe('useRemoveModule', () => {
  it('takes the module off at once, then offers Undo that puts it back where it stood', async () => {
    const target = liveModule(2, { title: 'Costo por resultado' });
    const { held } = setup([liveModule(1), target, liveModule(3)], target);
    await click();
    expect(held()?.modules.find((m) => m.id === moduleId(2))?.state ?? 'removed').toBe('removed');
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(sent[0]?.ops).toEqual([{ op: 'remove', moduleId: moduleId(2) }]);
    expect(toasts[0]?.title).toBe('Quitaste «Costo por resultado»');
    expect(toasts[0]?.action?.label).toBe('Deshacer');

    await act(async () => {
      toasts[0]?.action?.onClick();
    });
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.ops.map((op) => op.op)).toEqual(['place', 'move']);
    expect(sent[1]?.ops[1]).toEqual({ op: 'move', moduleId: moduleId(2), position: 1 });
    await waitFor(() =>
      expect(held()?.modules.find((m) => m.id === moduleId(2))?.state).not.toBe('removed'),
    );
  });

  it('puts the module back when the removal is refused', async () => {
    failing.remove = true;
    const target = liveModule(2);
    const { held } = setup([liveModule(1), target], target, 'en');
    await click();
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0]?.variant).toBe('error');
    expect(held()?.modules.find((m) => m.id === moduleId(2))?.state).not.toBe('removed');
  });

  it('says so when Undo fails', async () => {
    failing.place = true;
    const target = liveModule(2);
    setup([liveModule(1), target], target, 'en');
    await click();
    await waitFor(() => expect(toasts).toHaveLength(1));
    await act(async () => {
      toasts[0]?.action?.onClick();
    });
    await waitFor(() => expect(toasts).toHaveLength(2));
    expect(toasts[1]).toMatchObject({
      title: 'Could not put the module back.',
      variant: 'error',
    });
  });
});
