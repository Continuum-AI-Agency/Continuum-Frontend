// Jaina's brief on Ahora (the approved S1): the title on one line with its figures in violet and a
// one-word «Escuchar» beside it, at most three figures in a row (the currency small after the
// amount, the change under it) and the brief's sentences as one paragraph, its citation marks read
// as values. Drawn from the gallery's invented morning (../../__gallery__/ahora.ts). The HTTP
// client is the only stand-in (nothing is read until «Escuchar» is pressed).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type NarrativeData, narrativeDataSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ahoraSceneModules } from '../../__gallery__/ahora';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';

const sent: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = ({ path }: { path: string }) => {
    sent.push(path);
    return Promise.reject(new Error('not served here'));
  };
  return { request, http: { request } };
});

const messages = {
  dashboard: (await import('../../../../../messages/dashboard/es.json')).default,
};

let AhoraBrief: typeof import('./Brief').AhoraBrief;
beforeAll(async () => {
  ({ AhoraBrief } = await import('./Brief'));
}, COLD_IMPORT_TIMEOUT_MS);

afterEach(cleanup);

function brief(scene: 'morning' | 'afternoon' = 'morning'): NarrativeData {
  const module = ahoraSceneModules(scene, 'es').find((each) => each.type === 'home-brief');
  if (!module) throw new Error(`no brief in the ${scene}`);
  return narrativeDataSchema.parse(module.envelope.data);
}

function draw(data: NarrativeData, brandId?: string) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="es" messages={messages} timeZone="America/Mexico_City">
        <AhoraBrief brandId={brandId} data={data} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe('the brief on Ahora', () => {
  it('says the title with its figures in violet, and «Escuchar» beside it', () => {
    draw(brief(), BRAND);
    const title = screen.getByTestId('live-brief-title');
    expect(title.textContent).toBe('Las clases de prueba subieron 6%, pero cada una costó 4% más');
    expect([...title.querySelectorAll('.text-primary')].map((mark) => mark.textContent)).toEqual([
      '6%',
      '4%',
    ]);
    const listen = screen.getByTestId('live-voice-brief');
    expect(listen.textContent).toBe('Escuchar');
    expect(listen.getAttribute('aria-label')).toBe('Escuchar resumen');
    expect(sent).toEqual([]);
  });

  it('draws three figures in a row: the amount, the currency small after it, the change under it', () => {
    draw(brief(), BRAND);
    const keys = screen.getAllByTestId('live-brief-key');
    expect(keys).toHaveLength(3);
    expect(keys.map((key) => key.querySelector('span')?.textContent)).toEqual([
      'Clases de prueba',
      'Costo por clase de prueba',
      'Inversión · 7 días',
    ]);
    const cost = keys[1];
    if (!cost) throw new Error('no second figure');
    expect(within(cost).getByText('MXN').tagName).toBe('SMALL');
    expect(cost.textContent).toContain('$142MXN');
    expect(cost.textContent).toContain('+4%');
  });

  it("joins the brief's sentences in one paragraph, its citation marks read as values", () => {
    draw(brief(), BRAND);
    const headline = screen.getByTestId('live-brief-headline');
    const paragraphs = [...headline.querySelectorAll('p')].map((p) => p.textContent);
    expect(paragraphs).toEqual([
      'Las clases de prueba subieron 6%, pero cada una costó 4% más',
      'Vas en 1,312 de las 1,350 clases de la meta de diciembre: a este ritmo llegas mañana. El alza del costo, $142 MXN por clase, viene de Prospección – Video 15s; $41,300 MXN invertidos en 7 días.',
    ]);
    expect(headline.textContent).not.toContain('[1]');
  });

  it('keeps no more than three figures, and draws no «Escuchar» without a brand', () => {
    const data = brief();
    const figures = data.figures ?? [];
    const extra = figures[0];
    if (!extra) throw new Error('no figure');
    draw({ ...data, figures: [...figures, { ...extra, label: 'Cuarta cifra' }] });
    expect(screen.getAllByTestId('live-brief-key')).toHaveLength(3);
    expect(screen.queryByText('Cuarta cifra')).toBeNull();
    expect(screen.queryByTestId('live-voice-brief')).toBeNull();
  });
});
