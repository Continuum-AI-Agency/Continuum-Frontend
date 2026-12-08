// What a person can do with an archetype: sort a table, open the rest of a narrative, press an
// alert's action or an envelope's fix, answer a question, flip the gallery between sizes and
// states. Driven by envelopes recorded from real beta-brand reads (__fixtures__/recorded.json); the
// one exception is the questionnaire's wording, which carries no figure.

import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { LIVE_ARCHETYPES_LIST, type LiveModule } from '@continuum/contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType, ReactNode } from 'react';
import { moduleOf, pendingModuleOf, RECORDED, type RecordedEntry } from './__fixtures__';
import { measureChartContainers } from './__fixtures__/measuredChart';
import type * as ArchetypesModule from './index';

mock.module('../executable', () => ({
  ExecutableForm: ({ module }: { module: LiveModule }) => (
    <div data-module-id={module.id} data-testid="executable-form-stub" />
  ),
}));

let Archetypes: typeof ArchetypesModule;
let restoreMeasure: (() => void) | null = null;
beforeAll(async () => {
  restoreMeasure = measureChartContainers();
  Archetypes = await import('./index');
});
afterEach(cleanup);
afterAll(() => restoreMeasure?.());

function Provider({ locale = 'en', children }: { locale?: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

function recorded(type: string, status = 'ready'): RecordedEntry {
  const entry = RECORDED.find(
    (candidate) => candidate.type === type && candidate.envelope.status === status,
  );
  if (!entry) throw new Error(`no recorded ${status} envelope for ${type}; re-record the fixtures`);
  return entry;
}

function drawBody(
  module: LiveModule,
  size: 'S' | 'M' | 'L' | 'XL',
  locale = 'en',
  onAction?: (m: LiveModule, a: unknown) => void,
) {
  const { ArchetypeBody, ArchetypeActionsProvider } = Archetypes;
  const body = <ArchetypeBody view="data" module={module} size={size} />;
  return render(
    <Provider locale={locale}>
      {onAction ? (
        <ArchetypeActionsProvider value={{ onAction }}>{body}</ArchetypeActionsProvider>
      ) : (
        body
      )}
    </Provider>,
  );
}

describe('table', () => {
  it('sorts a figure column by value, both ways, and opens every row', () => {
    const entry = recorded('model-price-sheet');
    const data = entry.envelope.data as {
      columns: { key: string; kind: string; label: string }[];
      rows: unknown[];
    };
    const column = data.columns.find((candidate) => candidate.kind === 'figure');
    if (!column) throw new Error('model-price-sheet has no figure column');
    const { container } = drawBody(moduleOf(entry), 'L');
    const values = () =>
      [
        ...container.querySelectorAll(
          `tbody tr td:nth-child(${data.columns.indexOf(column) + 1}) [data-live-figure]`,
        ),
      ]
        .map((node) => node.getAttribute('data-figure-raw'))
        .filter((raw): raw is string => Boolean(raw))
        .map(Number);
    expect(container.querySelectorAll('tbody tr').length).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: `Sort by ${column.label}` }));
    const descending = values();
    expect(descending).toEqual([...descending].sort((a, b) => b - a));
    const header = screen.getByRole('button', { name: `Sort by ${column.label}` }).closest('th');
    expect(header?.getAttribute('aria-sort')).toBe('descending');

    fireEvent.click(screen.getByRole('button', { name: `Sort by ${column.label}` }));
    const ascending = values();
    expect(ascending).toEqual([...ascending].sort((a, b) => a - b));

    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(container.querySelectorAll('tbody tr').length).toBe(data.rows.length);
  });

  it('says sort in Spanish under an es locale', () => {
    const entry = recorded('model-price-sheet');
    drawBody(moduleOf(entry), 'M', 'es');
    expect(screen.getAllByRole('button', { name: /^Ordenar por / }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Ver todo' })).toBeTruthy();
  });

  it('hands a row action to the shell', () => {
    const entry = recorded('connect-a-platform');
    const calls: unknown[] = [];
    const module = moduleOf(entry);
    const { container } = drawBody(module, 'L', 'en', (m, action) =>
      calls.push({ id: m.id, action }),
    );
    const button = container.querySelector('tbody [data-action-kind]');
    if (!button) throw new Error('connect-a-platform drew no row action');
    fireEvent.click(button);
    expect(calls).toHaveLength(1);
    expect((calls[0] as { id: string }).id).toBe(module.id);
  });
});

describe('narrative', () => {
  it('shows the first paragraph in a small module and the rest on request', () => {
    const entry = recorded('brand-dna-card');
    const paragraphs = (entry.envelope.data as { paragraphs: string[] }).paragraphs;
    expect(paragraphs.length).toBeGreaterThan(1);
    const { container } = drawBody(moduleOf(entry), 'S');
    const drawnParagraphs = () =>
      container.querySelectorAll('[data-archetype="narrative"] > div > p').length;
    expect(drawnParagraphs()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Read more' }));
    expect(drawnParagraphs()).toBe(paragraphs.length);
  });
});

describe('alert', () => {
  it('names its severity in words and hands its action to the shell', () => {
    const entry = RECORDED.find(
      (candidate) =>
        candidate.archetype === 'alert' &&
        candidate.envelope.status === 'ready' &&
        ((candidate.envelope.data as { actions?: unknown[] }).actions?.length ?? 0) > 0,
    );
    if (!entry) throw new Error('no recorded alert with an action');
    const calls: unknown[] = [];
    const { container } = drawBody(moduleOf(entry), 'M', 'en', (_, action) => calls.push(action));
    const severity = (entry.envelope.data as { severity: 'info' | 'warning' | 'critical' })
      .severity;
    expect(container.querySelector(`[data-severity="${severity}"]`)?.textContent).toContain(
      { info: 'Info', warning: 'Warning', critical: 'Critical' }[severity],
    );
    const action = container.querySelector('[data-action-kind]');
    if (!action) throw new Error('the alert drew no action');
    fireEvent.click(action);
    expect(calls).toEqual([(entry.envelope.data as { actions: unknown[] }).actions[0]]);
  });
});

describe('envelope fix', () => {
  it('navigates a route fix without a shell, and hands it to the shell when there is one', () => {
    const carrier = recorded('home-opportunities');
    const module = moduleOf({
      ...carrier,
      envelope: {
        status: 'missing',
        reasonCode: 'no_ad_account',
        reason: '',
        fix: { label: 'Connect an ad account', action: '/settings/integrations' },
        source: carrier.envelope.source,
      },
    });
    const first = drawBody(module, 'M');
    const link = first.container.querySelector('a[data-action-kind="href"]');
    expect(link?.getAttribute('href')).toBe('/settings/integrations');
    expect(first.container.querySelector('[data-envelope-reason]')?.textContent).toBe(
      'No ad account is connected.',
    );
    cleanup();

    const calls: unknown[] = [];
    const second = drawBody(module, 'M', 'es', (_, action) => calls.push(action));
    expect(second.container.querySelector('[data-envelope-reason]')?.textContent).toBe(
      'No hay una cuenta publicitaria conectada.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Connect an ad account' }));
    expect(calls).toEqual([
      { label: 'Connect an ad account', kind: 'href', value: '/settings/integrations' },
    ]);
  });

  it('offers a retry on a failed read with no fix, and none when only a fix can help', () => {
    const carrier = recorded('home-opportunities');
    const failedRead = (reasonCode: 'read_failed' | 'not_deployed', locked = false) =>
      moduleOf({
        ...carrier,
        envelope: {
          status: 'unavailable',
          reasonCode,
          reason: '',
          source: carrier.envelope.source,
        },
      });
    const calls: unknown[] = [];
    drawBody(failedRead('read_failed'), 'M', 'en', (_, action) => calls.push(action));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(calls).toEqual([{ label: 'Retry', kind: 'op', value: 'refresh' }]);
    cleanup();

    drawBody(failedRead('read_failed'), 'M', 'es');
    expect(screen.getByRole('button', { name: 'Reintentar' })).not.toBeNull();
    cleanup();

    const lockedModule = { ...failedRead('read_failed'), locked: true };
    const locked = drawBody(lockedModule, 'M');
    expect(locked.container.querySelector('[data-action-kind]')).toBeNull();
    cleanup();

    const undeployed = drawBody(failedRead('not_deployed'), 'M');
    expect(undeployed.container.querySelector('[data-action-kind]')).toBeNull();
  });

  it('turns ask: and catalog fixes into the matching action kinds', () => {
    expect(Archetypes.fixToAction({ label: 'Ask', action: 'ask: why is CPA up?' })).toEqual({
      label: 'Ask',
      kind: 'ask',
      value: 'why is CPA up?',
    });
    expect(Archetypes.fixToAction({ label: 'Set a goal', action: 'live:goal-targets' })).toEqual({
      label: 'Set a goal',
      kind: 'execute',
      value: 'live:goal-targets',
    });
  });
});

describe('questionnaire', () => {
  it('answers with a chip and hands the answer to the shell', () => {
    const carrier = pendingModuleOf('questionnaire');
    const module: LiveModule = {
      ...carrier,
      archetype: 'questionnaire',
      envelope: {
        status: 'ready',
        source: carrier.envelope.source,
        data: {
          questions: [
            {
              key: 'primary_goal',
              question: '¿Qué resultado cuenta como venta?',
              options: ['Compra en línea', 'Mensaje de WhatsApp'],
              allowText: true,
            },
          ],
        },
      },
    };
    const answers: unknown[] = [];
    const { ArchetypeBody, ArchetypeActionsProvider } = Archetypes;
    render(
      <Provider>
        <ArchetypeActionsProvider value={{ onAnswer: (_, answer) => answers.push(answer) }}>
          <ArchetypeBody view="data" module={module} />
        </ArchetypeActionsProvider>
      </Provider>,
    );
    const chip = screen.getByRole('button', { name: 'Mensaje de WhatsApp' });
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
    expect(answers).toEqual([{ questionKey: 'primary_goal', answer: 'Mensaje de WhatsApp' }]);
    expect(screen.getByText('Answered')).toBeTruthy();
  });
});

describe('gallery', () => {
  it('draws every archetype it has a module for, and every state', () => {
    const { ArchetypeGallery } = Archetypes as {
      ArchetypeGallery: ComponentType<{ modules?: readonly LiveModule[] }>;
    };
    const modules = RECORDED.map((entry) => moduleOf(entry));
    const { container } = render(
      <Provider>
        <ArchetypeGallery modules={modules} />
      </Provider>,
    );
    const gallery = screen.getByTestId('live-archetype-gallery');
    expect(gallery.querySelectorAll('[data-gallery-archetype]').length).toBe(
      LIVE_ARCHETYPES_LIST.length,
    );
    for (const archetype of new Set(
      modules.filter((m) => m.envelope.status === 'ready').map((m) => m.archetype),
    )) {
      const cell = container.querySelector(
        `[data-gallery-archetype="${archetype}"]`,
      ) as HTMLElement;
      expect(within(cell).queryByText('No data in this window.')).toBeNull();
    }
    // The gallery's chart is laid out, not an empty 0×0 surface.
    const chartCell = container.querySelector(
      '[data-gallery-archetype="timeseries"]',
    ) as HTMLElement;
    expect(chartCell.querySelectorAll('path.recharts-line-curve').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Pending' }));
    for (const archetype of new Set(modules.map((m) => m.archetype))) {
      const cell = container.querySelector(
        `[data-gallery-archetype="${archetype}"]`,
      ) as HTMLElement;
      expect(cell.querySelector('[data-envelope-state="pending"]')).not.toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: 'XL' }));
    expect(container.querySelector('[data-body-size="XL"]')).not.toBeNull();
  });
});
