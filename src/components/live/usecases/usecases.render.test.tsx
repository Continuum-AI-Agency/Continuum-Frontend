// The use-case panels as a person meets them. In "Nuevo panel" the four use cases come first: one
// the brand has opens, one it does not is made (and then opened), one it cannot have says what to
// connect, and "no data yet" is said plainly. On "Fatiga creativa", bar 2 offers "Nuevo creativo"
// only when a module flags a creative; picking it files a draft in Ejecutar and the toast leads
// there. The HTTP client, the brand role and the toast are the only stand-ins (fixture data).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND_ID = '00000000-0000-4000-8000-0000000000b2';
const PANEL_ID = '00000000-0000-4000-8000-0000000000c3';
const NEW_ID = '00000000-0000-4000-8000-0000000000c4';
const EXECUTION_ID = '00000000-0000-4000-8000-0000000000e5';

const canvas = (id: string, name: string) => ({
  id,
  brandId: BRAND_ID,
  name,
  kind: 'saved',
  locked: true,
  moduleIds: [],
  turn: 0,
  createdBy: null,
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
  boardVisibility: 'account',
});

const execution = {
  id: EXECUTION_ID,
  brandId: BRAND_ID,
  title: 'New creative for "Summer video"',
  summary: null,
  source: 'manual',
  category: 'change',
  status: 'draft',
  steps: [],
  checks: [],
  credits: {
    perStep: [],
    total: 0,
    balance: null,
    billingLive: false,
    unmetered: false,
    affordable: true,
    charged: 0,
  },
  approval: {
    rule: 'any_member',
    reasons: [],
    approvedBy: null,
    approvedAt: null,
    note: null,
    exceptionNote: null,
  },
  expectedImpact: null,
  requestedBy: { agent: 'user', userId: null },
  sessionRef: null,
  scheduledFor: null,
  measurements: [],
  readOnly: false,
  sourceRef: null,
  executedAt: null,
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
};

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
let openAnswer: 'ok' | 'empty' = 'ok';
let signals: unknown[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    if (path.startsWith('/api/live/usecases?'))
      return {
        usecases: [
          { key: 'promo', canvasId: null, archived: false, available: true, reason: null },
          { key: 'weekly', canvasId: PANEL_ID, archived: false, available: true, reason: null },
          {
            key: 'fatigue',
            canvasId: null,
            archived: false,
            available: false,
            reason: { es: 'Conecta Meta Ads.', en: 'Connect Meta Ads.' },
          },
          { key: 'cost', canvasId: PANEL_ID, archived: true, available: true, reason: null },
        ],
      };
    if (path.startsWith('/api/live/usecases/') && method === 'POST') {
      if (openAnswer === 'empty')
        throw new ApiError('empty', 409, undefined, {
          error: 'usecase_empty',
          message: 'No data yet.',
        });
      return {
        key: 'promo',
        canvas: canvas(NEW_ID, 'Launch a promo'),
        modules: [],
        created: true,
        restored: false,
      };
    }
    if (path.startsWith('/api/live/usecase-fatigue/signals')) return { signals };
    if (path === '/api/live/usecase-fatigue/propose') return { execution, forge: 'no_template' };
    if (path.startsWith('/api/live/canvases')) return { canvases: [] };
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});
let role: string | null | undefined = 'operator';
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => role }));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));
type Toast = {
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
};
const toasts: Toast[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: (toast: Toast) => toasts.push(toast) }),
}));

let SaveCanvasDialog: typeof import('../canvases/CanvasNameDialog').SaveCanvasDialog;
let FatigueAction: typeof import('./FatigueAction').FatigueAction;
let LIVE_OPEN_EXECUTE_EVENT: string;
beforeAll(async () => {
  ({ SaveCanvasDialog } = await import('../canvases/CanvasNameDialog'));
  ({ FatigueAction } = await import('./FatigueAction'));
  ({ LIVE_OPEN_EXECUTE_EVENT } = await import('../execute/events'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  openAnswer = 'ok';
  signals = [];
  role = 'operator';
});

const dashboard = (await import('../../../../messages/dashboard/en.json')).default;
const common = (await import('../../../../messages/common/en.json')).default;

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboard, common }}>
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const row = (key: string) =>
  document.querySelector(`[data-testid="live-usecase"][data-usecase="${key}"]`) as HTMLElement;

describe('the panel picker', () => {
  it('lists the four use cases with what each click does', async () => {
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    await waitFor(() => expect(row('promo').getAttribute('data-state')).toBe('new'));
    expect(row('promo').textContent).toContain(dashboard.live_usecases_promo_title);
    expect(row('promo').textContent).toContain(dashboard.live_usecases_create);
    expect(row('weekly').textContent).toContain(dashboard.live_usecases_open);
    expect(row('cost').textContent).toContain(dashboard.live_usecases_restore);
    expect(row('cost').textContent).toContain(dashboard.live_usecases_cost_title);
    expect(row('fatigue').getAttribute('data-state')).toBe('unavailable');
    expect(row('fatigue').textContent).toContain(dashboard.live_usecases_needs_meta);
    expect((row('fatigue') as HTMLButtonElement).disabled).toBe(true);
    // The plain save stays below.
    expect(screen.getByLabelText(dashboard.live_canvases_name)).toBeTruthy();
  });

  it('makes a panel, then opens it and closes the dialog', async () => {
    const opened: string[] = [];
    const closed: boolean[] = [];
    render(
      <Providers>
        <SaveCanvasDialog
          brandId={BRAND_ID}
          open
          onOpenChange={(open) => closed.push(open)}
          onSaved={(id) => opened.push(id)}
        />
      </Providers>,
    );
    await waitFor(() => expect(row('promo').getAttribute('data-state')).toBe('new'));
    await act(async () => {
      fireEvent.click(row('promo'));
    });
    await waitFor(() => expect(opened).toEqual([NEW_ID]));
    expect(closed).toEqual([false]);
    const post = sent.find((r) => r.method === 'POST');
    expect(post?.path).toBe('/api/live/usecases/promo/open');
    expect(post?.body).toEqual({ brandId: BRAND_ID });
  });

  it('says plainly when a panel has no data yet', async () => {
    openAnswer = 'empty';
    render(
      <Providers>
        <SaveCanvasDialog brandId={BRAND_ID} open onOpenChange={() => {}} onSaved={() => {}} />
      </Providers>,
    );
    await waitFor(() => expect(row('promo').getAttribute('data-state')).toBe('new'));
    await act(async () => {
      fireEvent.click(row('promo'));
    });
    await waitFor(() =>
      expect(toasts.map((t) => t.title)).toEqual([dashboard.live_usecases_empty]),
    );
  });

  it('a plain save leaves the use cases out', () => {
    render(
      <Providers>
        <SaveCanvasDialog
          brandId={BRAND_ID}
          open
          onOpenChange={() => {}}
          onSaved={() => {}}
          withUseCases={false}
        />
      </Providers>,
    );
    expect(screen.queryByTestId('live-usecases')).toBeNull();
  });
});

describe('Fatiga creativa → Nuevo creativo', () => {
  const panel = canvas(PANEL_ID, 'Creative fatigue');

  it('stays out of sight while nothing shows fatigue, and on other panels', async () => {
    const { rerender } = render(
      <Providers>
        <FatigueAction brandId={BRAND_ID} canvas={panel as never} />
      </Providers>,
    );
    await waitFor(() => expect(sent.some((r) => r.path.includes('signals'))).toBe(true));
    expect(screen.queryByTestId('live-fatigue-action')).toBeNull();
    sent.length = 0;
    rerender(
      <Providers>
        <FatigueAction brandId={BRAND_ID} canvas={canvas(NEW_ID, 'Weekly review') as never} />
      </Providers>,
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(sent.some((r) => r.path.includes('signals'))).toBe(false);
  });

  it('files a draft for the creative picked, and the toast leads to Ejecutar', async () => {
    signals = [
      {
        moduleId: 'm-1',
        type: 'paid-fatigue-watch',
        name: 'Summer video',
        entityId: '1',
        level: 'ad',
        headline: 'CTR fell 40% in a week',
        severity: 'warning',
      },
    ];
    render(
      <Providers>
        <FatigueAction brandId={BRAND_ID} canvas={panel as never} />
      </Providers>,
    );
    const chip = await screen.findByTestId('live-fatigue-action');
    expect(chip.textContent).toContain(dashboard.live_usecases_fatigue_action);
    expect(chip.textContent).toContain('1');
    await act(async () => {
      fireEvent.click(chip);
    });
    const item = await screen.findByTestId('live-fatigue-signal');
    expect(item.textContent).toContain('Summer video');
    await act(async () => {
      fireEvent.click(item);
    });
    await waitFor(() => expect(toasts.length).toBe(1));
    const propose = sent.find((r) => r.path === '/api/live/usecase-fatigue/propose');
    expect(propose?.body).toEqual({ brandId: BRAND_ID, canvasId: PANEL_ID, moduleId: 'm-1' });
    expect(toasts[0]?.title).toBe(dashboard.live_usecases_fatigue_proposed);
    expect(toasts[0]?.description).toBe(dashboard.live_usecases_fatigue_proposed_task);
    const heard: unknown[] = [];
    const listen = (event: Event) => heard.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_OPEN_EXECUTE_EVENT, listen);
    toasts[0]?.action?.onClick();
    window.removeEventListener(LIVE_OPEN_EXECUTE_EVENT, listen);
    expect(heard).toEqual([{ executionId: EXECUTION_ID }]);
  });
});

// One Live (owner 2026-12-30): every member sees the flagged creatives; filing the draft is an
// operator's or above, so a viewer and the brand's client read them disabled under one line why.
describe('FatigueAction for a role that cannot file the draft', () => {
  const panel = canvas(PANEL_ID, 'Creative fatigue');
  const flagged = {
    moduleId: 'm-1',
    type: 'paid-fatigue-watch',
    name: 'Summer video',
    entityId: '1',
    level: 'ad',
    headline: 'CTR fell 40% in a week',
    severity: 'warning',
  };

  for (const reader of ['viewer', 'client']) {
    it(`shows a ${reader} the flagged creatives disabled, with the one line why`, async () => {
      role = reader;
      signals = [flagged];
      render(
        <Providers>
          <FatigueAction brandId={BRAND_ID} canvas={panel as never} />
        </Providers>,
      );
      const chip = await screen.findByTestId('live-fatigue-action');
      expect(chip.getAttribute('data-editable')).toBe('false');
      expect(chip.getAttribute('title')).toBe(dashboard.live_usecases_fatigue_role);
      await act(async () => {
        fireEvent.click(chip);
      });
      expect((await screen.findByTestId('live-fatigue-why')).textContent).toBe(
        dashboard.live_usecases_fatigue_role,
      );
      const item = screen.getByTestId('live-fatigue-signal');
      expect(item.textContent).toContain('Summer video');
      expect(item.getAttribute('aria-disabled')).toBe('true');
      await act(async () => {
        fireEvent.click(item);
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(sent.some((r) => r.path === '/api/live/usecase-fatigue/propose')).toBe(false);
      expect(toasts.length).toBe(0);
    });
  }
});
