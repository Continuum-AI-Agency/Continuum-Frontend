// The knowledge map against invented shape answers (no client data). The HTTP client is the only
// stub: it serves the map and records what the cards send.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  liveKnowledgeEditResponseSchema,
  liveKnowledgeMapResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import {
  editAnswer,
  KNOWLEDGE_BRAND_ID,
  KNOWLEDGE_MAP,
  MARGIN_STALE,
} from './__fixtures__/knowledge';
import type * as KnowledgeModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
/** What the Backend holds: an edit changes what the next GET answers, as it does for real. */
let held = KNOWLEDGE_MAP;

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
    const url = new URL(path, 'http://x');
    if (method === 'GET' && url.pathname === '/api/live/knowledge') return held;
    if (method === 'POST' && url.pathname === '/api/live/knowledge/edit') {
      const answer = editAnswer((body as { value: string }).value, ['mod-a', 'mod-b']);
      held = {
        map: {
          ...held.map,
          cards: held.map.cards.map((c) => ({
            ...c,
            items: c.items.map((i) => (i.key === answer.item.key ? answer.item : i)),
          })),
        },
      };
      return answer;
    }
    if (method === 'POST' && url.pathname === '/api/live/knowledge/confirm') {
      return editAnswer(MARGIN_STALE.value ?? '', []);
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Knowledge: typeof KnowledgeModule;
beforeAll(async () => {
  Knowledge = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  held = KNOWLEDGE_MAP;
});

function Providers({ locale, children }: { locale: string; children: ReactNode }) {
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

describe('KnowledgeMap', () => {
  it('the fixtures are contract answers', () => {
    expect(liveKnowledgeMapResponseSchema.safeParse(KNOWLEDGE_MAP).success).toBe(true);
    expect(liveKnowledgeEditResponseSchema.safeParse(editAnswer('100', ['m'])).success).toBe(true);
  });

  it('draws every card, each item with its source and date', async () => {
    render(
      <Providers locale="es">
        <Knowledge.KnowledgeMap brandId={KNOWLEDGE_BRAND_ID} />
      </Providers>,
    );
    const cards = await screen.findAllByTestId('knowledge-card');
    expect(cards.map((c) => c.getAttribute('data-card-key'))).toEqual(
      KNOWLEDGE_MAP.map.cards.map((c) => c.key),
    );
    const tone = (await screen.findAllByTestId('knowledge-item')).find(
      (i) => i.getAttribute('data-item-key') === 'voice.tone',
    );
    expect(tone && within(tone).getByTestId('knowledge-provenance').textContent).toContain(
      'Perfil de la marca',
    );
    expect(tone && within(tone).getByTestId('knowledge-provenance').textContent).toContain('2026');
    // An automatic read cannot be edited.
    const age = screen
      .getAllByTestId('knowledge-item')
      .find((i) => i.getAttribute('data-item-key') === 'auto_analysis.age');
    expect(age && within(age).queryByRole('button', { name: /Editar/ })).toBeNull();
    expect(age && within(age).getByTestId('knowledge-provenance').textContent).toContain(
      'Se lee solo',
    );
  });

  it('a stale margin asks "¿El margen sigue en 35%?" and confirming sends the key', async () => {
    render(
      <Providers locale="es">
        <Knowledge.KnowledgeMap brandId={KNOWLEDGE_BRAND_ID} />
      </Providers>,
    );
    const prompt = await screen.findByTestId('expiring-fact-prompt');
    expect(prompt.textContent).toContain('¿El margen sigue en 35%?');
    fireEvent.click(within(prompt).getByRole('button', { name: 'Sí, sigue así' }));
    await waitFor(() =>
      expect(sent.some((s) => s.path === '/api/live/knowledge/confirm')).toBe(true),
    );
    expect(sent.find((s) => s.path === '/api/live/knowledge/confirm')?.body).toEqual({
      brandId: KNOWLEDGE_BRAND_ID,
      key: 'margin.sale_margin',
      locale: 'es',
    });
  });

  it('"no es 35%, es 100": the inline edit saves, says what recomputed, and lights those modules', async () => {
    const lit: string[][] = [];
    const listen = (event: Event) =>
      lit.push((event as CustomEvent<{ moduleIds: string[] }>).detail.moduleIds);
    window.addEventListener(Knowledge.LIVE_KNOWLEDGE_RECOMPUTED_EVENT, listen);
    try {
      render(
        <Providers locale="es">
          <Knowledge.KnowledgeMap brandId={KNOWLEDGE_BRAND_ID} />
        </Providers>,
      );
      const prompt = await screen.findByTestId('expiring-fact-prompt');
      fireEvent.click(within(prompt).getByRole('button', { name: 'Cambió' }));
      const field = await screen.findByLabelText('Editar Margen por venta');
      fireEvent.change(field, { target: { value: '100' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      const saved = await screen.findByTestId('knowledge-saved');
      expect(saved.textContent).toBe('Guardado. 2 módulos se recalcularon.');
      expect(sent.find((s) => s.path === '/api/live/knowledge/edit')?.body).toEqual({
        brandId: KNOWLEDGE_BRAND_ID,
        key: 'margin.sale_margin',
        value: '100',
        locale: 'es',
      });
      expect(lit).toEqual([['mod-a', 'mod-b']]);
      const margin = screen
        .getAllByTestId('knowledge-item')
        .find((i) => i.getAttribute('data-item-key') === 'margin.sale_margin');
      expect(margin && within(margin).getByTestId('knowledge-value').textContent).toBe('100');
    } finally {
      window.removeEventListener(Knowledge.LIVE_KNOWLEDGE_RECOMPUTED_EVENT, listen);
    }
  });

  it('speaks English', async () => {
    render(
      <Providers locale="en">
        <Knowledge.KnowledgeMap brandId={KNOWLEDGE_BRAND_ID} />
      </Providers>,
    );
    expect(await screen.findByText('What Continuum knows')).toBeTruthy();
    expect((await screen.findByTestId('expiring-fact-prompt')).textContent).toContain(
      'Is the margin still 35%?',
    );
  });

  it('opens with a wait, names the sources still reading, and drops the note once they land', async () => {
    held = { map: { ...KNOWLEDGE_MAP.map, reading: ['sales sources', 'audiences'] } };
    expect(liveKnowledgeMapResponseSchema.safeParse(held).success).toBe(true);
    render(
      <Providers locale="es">
        <Knowledge.KnowledgeMap brandId={KNOWLEDGE_BRAND_ID} />
      </Providers>,
    );
    const note = await screen.findByTestId('knowledge-reading');
    expect(note.textContent).toBe('Todavía leyendo: sales sources, audiences…');
    // The cards already paint with what is in.
    expect((await screen.findAllByTestId('knowledge-card')).length).toBe(
      KNOWLEDGE_MAP.map.cards.length,
    );
    expect(new URL(sent[0]?.path ?? '', 'http://x').searchParams.get('wait')).toBe('1500');
    // The Backend finishes the slow reads; the next poll answers without `reading`.
    held = KNOWLEDGE_MAP;
    await waitFor(() => expect(screen.queryByTestId('knowledge-reading') === null).toBe(true), {
      timeout: 6000,
    });
    expect(sent.filter((s) => s.method === 'GET').length).toBeGreaterThan(1);
  }, 12_000);

  it('says in English which sources are still reading', async () => {
    held = { map: { ...KNOWLEDGE_MAP.map, reading: ['audiences'] } };
    render(
      <Providers locale="en">
        <Knowledge.KnowledgeMap brandId={KNOWLEDGE_BRAND_ID} />
      </Providers>,
    );
    expect((await screen.findByTestId('knowledge-reading')).textContent).toBe(
      'Still reading: audiences…',
    );
  });
});
