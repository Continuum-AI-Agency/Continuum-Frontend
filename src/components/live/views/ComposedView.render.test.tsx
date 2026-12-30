// The composed view drawn: every block kind on a synthetic view, the text's {{ref}} printed in its
// unit, the annotation marked on its series, and the same view drawn as a `composed-view` module
// through ArchetypeBody (the registry's type renderer), with its narrative envelope as the fallback
// when the view does not parse.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import {
  LIVE_COMPOSED_VIEW_ARG,
  LIVE_COMPOSED_VIEW_TYPE,
  type LiveModule,
  liveComposedNarrativeOf,
} from '@continuum/contracts';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType, ReactNode } from 'react';
import { moduleOf, RECORDED } from '../archetypes/__fixtures__';
import type { ArchetypeBodyProps } from '../archetypes/ArchetypeBody';
import { VIEW } from './__fixtures__/view';
import type { ComposedViewProps } from './ComposedView';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

let ComposedView: ComponentType<ComposedViewProps>;
let ArchetypeBody: ComponentType<ArchetypeBodyProps>;
beforeAll(async () => {
  ({ ComposedView } = await import('./ComposedView'));
  ({ ArchetypeBody } = await import('../archetypes/ArchetypeBody'));
  // The composed view is its own chunk; loaded, it draws at once.
  await (await import('../archetypes/registry')).preloadArchetypes();
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const en = (await import('../../../../messages/dashboard/en.json')).default;
const es = (await import('../../../../messages/dashboard/es.json')).default;

function Messages({ locale, children }: { locale: 'en' | 'es'; children: ReactNode }) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ dashboard: locale === 'en' ? en : es }}
      timeZone="UTC"
    >
      {children}
    </NextIntlClientProvider>
  );
}

const cell = (id: string) =>
  screen.getByTestId('live-composed-view').querySelector(`[data-block-id="${id}"]`) as HTMLElement;

describe('ComposedView', () => {
  it('draws the title, the question and every block but the annotation in a 2-column grid', () => {
    render(
      <Messages locale="en">
        <ComposedView view={VIEW} />
      </Messages>,
    );
    expect(screen.getByRole('heading', { name: 'Spend this week' })).toBeTruthy();
    expect(screen.getByText(VIEW.question)).toBeTruthy();
    const ids = Array.from(document.querySelectorAll('[data-block-id]')).map((el) =>
      el.getAttribute('data-block-id'),
    );
    expect(ids).toEqual(['k', 'line', 'rank', 'cmp', 'tbl', 'txt']);
    expect(document.querySelector('[data-columns]')?.getAttribute('data-columns')).toBe('2');
    expect(cell('line').className).toContain('col-span-2');
  });

  it('a KPI says its metric, its value in unit, the change and what it is against', () => {
    render(
      <Messages locale="en">
        <ComposedView view={VIEW} />
      </Messages>,
    );
    const kpi = within(cell('k'));
    expect(kpi.getByText('Spend')).toBeTruthy();
    expect(cell('k').textContent).toContain('$12,450');
    expect(cell('k').textContent).toContain('+24.5%');
    expect(cell('k').textContent).toContain('vs Spend · Dec 2 – Dec 8');
  });

  it('a text block prints each {{ref}} in its unit, with its metric as the tooltip', () => {
    render(
      <Messages locale="en">
        <ComposedView view={VIEW} />
      </Messages>,
    );
    const text = screen.getByTestId('live-view-text');
    expect(text.textContent).not.toContain('{{');
    const cited = Array.from(text.querySelectorAll('[data-figure-ref]'));
    expect(cited.map((el) => el.getAttribute('data-figure-ref'))).toEqual(['spend', 'cpr']);
    expect(cited[0]?.getAttribute('title')).toBe('Spend · Dec 2 – Dec 8');
    expect(cited[0]?.closest('strong')).toBeTruthy();
    expect(cited[1]?.textContent).toContain('$42');
  });

  it('the line is drawn by a chart form with the note marked on its point and written under it', () => {
    render(
      <Messages locale="en">
        <ComposedView view={VIEW} />
      </Messages>,
    );
    const line = cell('line');
    expect(line.querySelector('[data-live-form]')).toBeTruthy();
    const marked = line.querySelector('[data-form-anomaly="2026-12-04"]');
    expect(marked?.textContent).toBe('Budget raised on the promo');
    const notes = within(line).getByTestId('live-view-form-notes');
    expect(notes.textContent).toContain('2026-12-04');
    expect(notes.textContent).toContain('Budget raised on the promo');
    expect(cell('rank').querySelector('[data-live-form]')).toBeTruthy();
  });

  it('a comparison reads both periods and the change in the tone of the metric', () => {
    render(
      <Messages locale="es">
        <ComposedView view={VIEW} />
      </Messages>,
    );
    const compare = within(cell('cmp'));
    expect(compare.getByText('Este periodo')).toBeTruthy();
    const deltas = compare.getAllByTestId('live-view-compare-delta');
    expect(deltas[1]?.textContent).toMatch(/^−16\s?%$/);
    expect(deltas[1]?.className).toContain('text-success-ink');
    expect(deltas[0]?.className).toContain('text-muted-foreground');
  });

  it('a table prints a figure per cell under its column', () => {
    render(
      <Messages locale="en">
        <ComposedView view={VIEW} />
      </Messages>,
    );
    const table = within(cell('tbl'));
    expect(table.getByRole('columnheader', { name: 'Results' })).toBeTruthy();
    expect(table.getByRole('rowheader', { name: 'Campaign A' })).toBeTruthy();
    expect(cell('tbl').textContent).toContain('140');
  });

  it('an annotation whose target is gone still reads as a note', () => {
    const orphan = { ...VIEW, blocks: VIEW.blocks.filter((block) => block.id !== 'line') };
    render(
      <Messages locale="en">
        <ComposedView view={orphan} />
      </Messages>,
    );
    expect(screen.getByTestId('live-view-orphan-note').textContent).toContain(
      'Budget raised on the promo',
    );
  });
});

describe('a composed-view module', () => {
  const carrier = RECORDED.find(
    (entry) => entry.archetype === 'narrative' && entry.envelope.status === 'ready',
  );
  if (!carrier) throw new Error('no recorded narrative envelope');

  const moduleWith = (args: Record<string, unknown>): LiveModule =>
    moduleOf(carrier, {
      type: LIVE_COMPOSED_VIEW_TYPE,
      archetype: 'narrative',
      spec: { tool: 'compose_view', args },
      envelope: { ...carrier.envelope, data: liveComposedNarrativeOf(VIEW, 'en') },
    });

  it('draws the view it carries, without a second title', () => {
    render(
      <Messages locale="en">
        <ArchetypeBody module={moduleWith({ [LIVE_COMPOSED_VIEW_ARG]: VIEW })} />
      </Messages>,
    );
    expect(screen.getByTestId('live-composed-view')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Spend this week' })).toBeNull();
    expect(screen.getByTestId('live-view-text').textContent).toContain('$12,450');
  });

  it('falls back to its narrative envelope when the view does not parse', () => {
    render(
      <Messages locale="en">
        <ArchetypeBody module={moduleWith({ [LIVE_COMPOSED_VIEW_ARG]: { version: 2 } })} />
      </Messages>,
    );
    expect(screen.queryByTestId('live-composed-view')).toBeNull();
    expect(document.body.textContent).toContain('Spend this week');
  });
});
