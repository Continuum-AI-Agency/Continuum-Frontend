// "Empezar de cero" on the canvas: one click takes every live, unpinned, unlocked module off the
// canvas being viewed through the op API (`remove`, batched ≤20 per envelope), shows a toast with
// Undo, and Undo places the modules back. A locked canvas is not touched and the toast says so.
// Stand-ins: the HTTP client (answers each envelope the way the Backend does) and the toast sink.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveModule, LiveOpEnvelope } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type { ToastOptions } from '@/components/ui/ToastProvider';
import { liveQueryKeys } from '@/lib/live/cache';
import { BRAND_ID, CANVAS_ID, liveModule, moduleId, nowCanvas } from './__fixtures__/canvas';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const sent: LiveOpEnvelope[] = [];
const failing = { ops: false };
mock.module('@/lib/api/http', () => {
  const request = async ({ path, body }: { path: string; body?: LiveOpEnvelope }) => {
    if (path !== '/api/live/ops' || !body) throw new Error(`unexpected ${path}`);
    sent.push(body);
    if (failing.ops) throw new Error('refused');
    const modules = body.ops.map((op, index) => {
      if (op.op === 'remove')
        return liveModule(Number(op.moduleId?.slice(-12)), { state: 'removed', seq: 100 + index });
      const n = Number(op.module?.id?.slice(-12));
      return liveModule(n, { seq: 200 + index });
    });
    return { modules };
  };
  return { request, http: { request } };
});
const toasts: ToastOptions[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: (options: ToastOptions) => toasts.push(options) }),
}));

let useStartFresh: typeof import('./useStartFresh').useStartFresh;
let LiveContextProvider: typeof import('./LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ useStartFresh } = await import('./useStartFresh'));
  ({ LiveContextProvider } = await import('./LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  failing.ops = false;
});

function Button() {
  const startFresh = useStartFresh();
  return (
    <button type="button" onClick={startFresh}>
      fresh
    </button>
  );
}

function setup(modules: LiveModule[], options: { locked?: boolean; locale?: string } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(liveQueryKeys.now(BRAND_ID), nowCanvas(modules));
  const wrap = (children: ReactNode) => (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={options.locale ?? 'es'} timeZone="UTC" messages={{}}>
        <LiveContextProvider
          value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: options.locked ?? false }}
        >
          {children}
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  render(wrap(<Button />));
  const held = () =>
    queryClient.getQueryData<ReturnType<typeof nowCanvas>>(liveQueryKeys.now(BRAND_ID));
  return { held };
}

const click = () =>
  act(async () => {
    fireEvent.click(screen.getByText('fresh'));
  });

/** The headline: the first live module of the canvas order, which "Empezar de cero" keeps. */
const HEADLINE = 99;
const headline = () => liveModule(HEADLINE);

describe('useStartFresh', () => {
  it('takes the unpinned, unlocked live modules off the canvas, keeps the headline, offers Undo', async () => {
    const { held } = setup([
      headline(),
      liveModule(1),
      liveModule(2, { state: 'aging' }),
      liveModule(3, { pinned: true }),
      liveModule(4, { locked: true }),
      liveModule(5, { state: 'shelved', zone: 'shelf' }),
    ]);
    await click();
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      version: '1',
      brandId: BRAND_ID,
      ops: [
        { op: 'remove', moduleId: moduleId(1) },
        { op: 'remove', moduleId: moduleId(2) },
        { op: 'remove', moduleId: moduleId(5) },
      ],
      origin: 'user',
    });
    expect(held()?.modules.map((m) => m.id)).toEqual([HEADLINE, 3, 4].map(moduleId));
    expect(toasts[0]?.title).toBe('Empezaste de cero: 3 módulos salieron del lienzo');
    expect(toasts[0]?.action?.label).toBe('Deshacer');

    await act(async () => {
      toasts[0]?.action?.onClick();
    });
    await waitFor(() => expect(sent).toHaveLength(2));
    // Under the headline and the pinned and locked modules that stayed, all land in reverse order.
    expect(sent[1]?.ops.map((op) => [op.op, op.module?.id])).toEqual([
      ['place', moduleId(5)],
      ['place', moduleId(2)],
      ['place', moduleId(1)],
    ]);
    await waitFor(() =>
      expect(
        held()
          ?.modules.map((m) => m.id)
          .sort(),
      ).toEqual([1, 2, 3, 4, 5, HEADLINE].map(moduleId)),
    );
  });

  it('sends a crowded canvas in envelopes of at most 20 ops', async () => {
    setup([headline(), ...Array.from({ length: 23 }, (_, i) => liveModule(i + 1))]);
    await click();
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(sent.map((envelope) => envelope.ops.length)).toEqual([20, 3]);
  });

  it('leaves a locked canvas as it is and says so', async () => {
    const { held } = setup([liveModule(1), liveModule(2)], { locked: true });
    await click();
    expect(sent).toHaveLength(0);
    expect(held()?.modules).toHaveLength(2);
    expect(toasts[0]?.title).toBe(
      'Este lienzo está bloqueado: la conversación empieza de cero y los módulos se quedan.',
    );
  });

  it('puts the canvas back and says so when the Backend refuses', async () => {
    failing.ops = true;
    const { held } = setup([headline(), liveModule(1)], { locale: 'en' });
    await click();
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0]).toMatchObject({
      title: 'The canvas could not be cleared. Try again.',
      variant: 'error',
    });
    expect(held()?.modules.map((m) => m.id)).toEqual([HEADLINE, 1].map(moduleId));
  });

  it('on a saved canvas, sends the canvas id', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      liveQueryKeys.canvas(BRAND_ID, CANVAS_ID),
      nowCanvas([headline(), liveModule(1)], { kind: 'saved', name: 'Weekly' }),
    );
    render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="es" timeZone="UTC" messages={{}}>
          <LiveContextProvider
            value={{ brandId: BRAND_ID, canvasId: CANVAS_ID, canvasLocked: false }}
          >
            <Button />
          </LiveContextProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    await click();
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.canvasId).toBe(CANVAS_ID);
  });
});
