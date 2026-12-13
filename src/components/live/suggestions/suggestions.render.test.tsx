// Jaina's suggestions, drawn over a stubbed HTTP client (the only stand-in) that serves synthetic
// suggestions and records what the page sends: the strip lists the open ones with reason and
// evidence, an accept leaves at once and folds its modules, a refused dismiss comes back with an
// error toast, and the module marker shows only on the module a suggestion targets.

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  type LiveCanvasSuggestion,
  liveCanvasSuggestionSchema,
  liveCanvasSuggestionsResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType, ReactNode } from 'react';
import type * as SuggestionsModule from './index';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '00000000-0000-4000-8000-0000000000c1';
const CANVAS = '00000000-0000-4000-8000-0000000000c2';

const suggestion = (n: number, over: Partial<LiveCanvasSuggestion> = {}): LiveCanvasSuggestion =>
  liveCanvasSuggestionSchema.parse({
    id: `00000000-0000-4000-8000-00000000000${n}`,
    canvasId: CANVAS,
    kind: 'change_window',
    status: 'suggested',
    signal: 'anomaly',
    moduleId: `module-${n}`,
    type: 'paid-cost-per-result',
    reason: `Cost per result rose on group ${n}`,
    range: 'last_14d',
    evidence: [
      {
        moduleId: `module-${n}`,
        type: 'paid-cost-per-result',
        figure: 'CPA',
        t: '2026-12-04',
        value: 61.25,
        against: 40,
      },
    ],
    createdAt: '2026-12-09T08:00:00.000Z',
    decidedAt: null,
    ...over,
  });

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
let list: LiveCanvasSuggestion[] = [];
let refuse = false;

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
    if (method === 'GET') return liveCanvasSuggestionsResponseSchema.parse({ suggestions: list });
    if (refuse) throw new Error('refused');
    const id = decodeURIComponent(path.split('/')[4] ?? '');
    const decided = list.find((s) => s.id === id) as LiveCanvasSuggestion;
    const status = path.endsWith('/accept') ? 'accepted' : 'dismissed';
    const answer = { ...decided, status, decidedAt: '2026-12-09T09:00:00.000Z' };
    return path.endsWith('/accept') ? { suggestion: answer, modules: [] } : { suggestion: answer };
  };
  return { request, http: { request } };
});

let ToastProvider: ComponentType<{ children: ReactNode }>;
let Strip: typeof SuggestionsModule.SuggestionsStrip;
let Marker: typeof SuggestionsModule.ModuleSuggestionMarker;
let evidenceValue: typeof SuggestionsModule.evidenceValue;
beforeAll(async () => {
  // Exit animations finish at once, so a row that leaves is gone from the DOM when asserted.
  MotionGlobalConfig.skipAnimations = true;
  ({ ToastProvider } = await import('@/components/ui/ToastProvider'));
  ({
    SuggestionsStrip: Strip,
    ModuleSuggestionMarker: Marker,
    evidenceValue,
  } = await import('./index'));
}, COLD_IMPORT_TIMEOUT_MS);
beforeEach(() => {
  sent.length = 0;
  refuse = false;
  list = [suggestion(1), suggestion(2, { kind: 'annotate', signal: 'level_shift', note: 'Note' })];
});
afterEach(cleanup);

const en = (await import('../../../../messages/dashboard/en.json')).default;
const es = (await import('../../../../messages/dashboard/es.json')).default;
const common = {
  en: (await import('../../../../messages/common/en.json')).default,
  es: (await import('../../../../messages/common/es.json')).default,
};

/** Polls on real time: a leaving row is removed when its exit animation's frames have run. */
async function gone(find: () => Element | null, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (find() && Date.now() - start < timeoutMs) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 25)));
  }
  expect(find()).toBeNull();
}

function Providers({ locale = 'en', children }: { locale?: 'en' | 'es'; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={{ dashboard: locale === 'en' ? en : es, common: common[locale] }}
        timeZone="UTC"
      >
        <ToastProvider>{children}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('SuggestionsStrip', () => {
  it('reads the brand open suggestions in the page language and lists reason, signal and evidence', async () => {
    render(
      <Providers>
        <Strip brandId={BRAND} />
      </Providers>,
    );
    await screen.findByText('Cost per result rose on group 1');
    expect(sent[0]).toEqual({
      path: `/api/live/suggestions?brandId=${BRAND}&locale=en`,
      method: 'GET',
      body: undefined,
    });
    expect(screen.getAllByTestId('live-suggestion')).toHaveLength(2);
    expect(screen.getByText('Out of the usual · Change the window')).toBeTruthy();
    expect(screen.getByText('Sustained move · Add a note')).toBeTruthy();
    const evidence = screen.getAllByTestId('live-suggestion-evidence')[0] as HTMLElement;
    expect(evidence.textContent).toContain('CPA');
    expect(evidence.textContent).toContain('61.25');
    expect(evidence.textContent).toContain('Dec 4');
    expect(evidence.textContent).toContain('vs 40');
  });

  it('draws nothing when no suggestion is open', async () => {
    list = [suggestion(1, { status: 'dismissed' })];
    const { container } = render(
      <Providers>
        <Strip brandId={BRAND} />
      </Providers>,
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(container.textContent).toBe('');
  });

  it('an accept leaves the list at once and posts the brand', async () => {
    const decided: string[] = [];
    render(
      <Providers>
        <Strip brandId={BRAND} onDecided={(s, decision) => decided.push(`${s.id}:${decision}`)} />
      </Providers>,
    );
    await screen.findByText('Cost per result rose on group 1');
    await act(async () => {
      fireEvent.click(screen.getAllByTestId('live-suggestion-accept')[0] as HTMLElement);
    });
    await gone(() => screen.queryByText('Cost per result rose on group 1'));
    expect(sent[1]).toEqual({
      path: '/api/live/suggestions/00000000-0000-4000-8000-000000000001/accept',
      method: 'POST',
      body: { brandId: BRAND },
    });
    await waitFor(() => expect(decided).toEqual(['00000000-0000-4000-8000-000000000001:accept']));
    expect(screen.queryByText("Couldn't apply the suggestion. Try again.")).toBeNull();
  });

  it('a refused dismiss comes back, with an error toast', async () => {
    refuse = true;
    render(
      <Providers locale="es">
        <Strip brandId={BRAND} />
      </Providers>,
    );
    await screen.findByText('Cost per result rose on group 2');
    await act(async () => {
      fireEvent.click(screen.getAllByTestId('live-suggestion-dismiss')[1] as HTMLElement);
    });
    await screen.findByText('No se pudo descartar la sugerencia. Inténtalo de nuevo.');
    await screen.findByText('Cost per result rose on group 2');
    expect(sent[1]?.path.endsWith('/dismiss')).toBe(true);
  });
});

describe('ModuleSuggestionMarker', () => {
  it('marks only the module a suggestion targets', async () => {
    render(
      <Providers locale="es">
        <div data-testid="m2">
          <Marker brandId={BRAND} moduleId="module-2" />
        </div>
        <div data-testid="m9">
          <Marker brandId={BRAND} moduleId="module-9" />
        </div>
      </Providers>,
    );
    const marker = await screen.findByTestId('live-suggestion-marker');
    expect(marker.textContent).toBe('Sugerido: Cost per result rose on group 2');
    expect(screen.getByTestId('m9').textContent).toBe('');
  });
});

describe('evidenceValue', () => {
  it('keeps two decimals under 100 and none above', () => {
    expect(evidenceValue(61.254, 'en')).toBe('61.25');
    expect(evidenceValue(1234.5, 'es')).toBe('1,235');
  });
});
