// Señalar y preguntar, driven by the real beta-brand modules the Backend bench recorded
// (__fixtures__/ask.recorded.json, written by `bun run live:ask:bench -- --record <path>`): a
// Meta-vs-Google comparison, the daily spend series and the top-campaigns ranking. The renderers
// are not touched here: each test draws the module's own data with the SAME helpers a renderer's
// hook-in uses (SelectableMark, SelectableRow, useSelectTimeseriesPoint, the element builders).

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import {
  type ComparisonData,
  describeLiveSelection,
  type LiveModule,
  type LiveSelection,
  liveModuleSchema,
  liveSelectionSchema,
  type RankedListData,
  type TimeseriesData,
} from '@continuum/contracts';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import recordedJson from './__fixtures__/ask.recorded.json';
import type * as AskModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Recorded = {
  brandId: string;
  module: unknown;
  selection: unknown;
  scope: { contextText: string };
};
const recorded = recordedJson as unknown as Record<'platform' | 'point' | 'row', Recorded>;
const PLATFORM_MODULE = liveModuleSchema.parse(recorded.platform.module);
const POINT_MODULE = liveModuleSchema.parse(recorded.point.module);
const ROW_MODULE = liveModuleSchema.parse(recorded.row.module);
const COMPARE = PLATFORM_MODULE.envelope.data as ComparisonData;
const SERIES = POINT_MODULE.envelope.data as TimeseriesData;
const RANKED = ROW_MODULE.envelope.data as RankedListData;

let Ask: typeof AskModule;
beforeAll(async () => {
  Ask = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

function Providers({ locale = 'es', children }: { locale?: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

/** A comparison drawn the way Comparison.tsx's hook-in draws it: each subject's header is a bar. */
function Comparison({ module }: { module: LiveModule }) {
  const data = module.envelope.data as ComparisonData;
  return (
    <div data-archetype="comparison">
      {data.subjects.map((subject) => (
        <Ask.SelectableMark
          data-testid={`bar-${subject.key}`}
          element={Ask.comparisonSubjectElement(subject)}
          key={subject.key}
          module={module}
        >
          {subject.label}
          <button type="button">inner action</button>
        </Ask.SelectableMark>
      ))}
    </div>
  );
}

function Ranking({ module }: { module: LiveModule }) {
  const data = module.envelope.data as RankedListData;
  return (
    <ol>
      {data.items.map((item) => (
        <Ask.SelectableRow
          data-testid={`row-${item.key}`}
          element={Ask.rankedItemElement(item)}
          key={item.key}
          module={module}
        >
          {item.label}
        </Ask.SelectableRow>
      ))}
    </ol>
  );
}

/** What recharts hands `onClick` when the pointer is on an instant: its x value as `activeLabel`. */
function Chart({ module }: { module: LiveModule }) {
  const data = module.envelope.data as TimeseriesData;
  const onChartClick = Ask.useSelectTimeseriesPoint(module, data);
  const days = [...new Set(data.series.flatMap((series) => series.points.map((p) => p.t)))];
  return (
    <div data-archetype="timeseries">
      {days.map((t) => (
        <button
          data-testid={`day-${t}`}
          key={t}
          onClick={(event) => onChartClick({ activeLabel: t }, event)}
          type="button"
        >
          {t}
        </button>
      ))}
    </div>
  );
}

function listenForAsk() {
  const heard: AskModule.LiveAskEventDetail[] = [];
  const listener = (event: Event) =>
    heard.push((event as CustomEvent<AskModule.LiveAskEventDetail>).detail);
  window.addEventListener(Ask.LIVE_ASK_EVENT, listener);
  return { heard, stop: () => window.removeEventListener(Ask.LIVE_ASK_EVENT, listener) };
}

const bar = (key: string) => screen.getByTestId(`bar-${key}`);

function Listener({ onAsk }: { onAsk: (detail: AskModule.LiveAskEventDetail) => void }) {
  Ask.useLiveAskListener(onAsk);
  return null;
}

/** A table drawn the way Table.tsx's hook-in draws it: the row keeps its native row semantics. */
function RankedTable({ module }: { module: LiveModule }) {
  const data = module.envelope.data as RankedListData;
  return (
    <table>
      <tbody>
        {data.items.map((item) => (
          <Ask.SelectableRow
            as="tr"
            data-testid={`tr-${item.key}`}
            element={Ask.rankedItemElement(item)}
            key={item.key}
            module={module}
          >
            <td>{item.label}</td>
          </Ask.SelectableRow>
        ))}
      </tbody>
    </table>
  );
}

describe('Señalar y preguntar (recorded beta-brand modules)', () => {
  it('building elements from the data gives exactly what the Backend bench scoped (FE and BE agree)', () => {
    const google = COMPARE.subjects.find((s) => s.key === 'google_ads');
    if (!google) throw new Error('recorded comparison has no Google subject');
    const asked = liveSelectionSchema.parse(recorded.platform.selection);
    expect(Ask.comparisonSubjectElement(google)).toEqual(asked.elements[0]);
    const day = (asked: LiveSelection) => asked.elements[0]?.from as string;
    const pointSelection = liveSelectionSchema.parse(recorded.point.selection);
    expect(Ask.timeseriesInstantElements(SERIES, day(pointSelection))).toContainEqual(
      pointSelection.elements[0],
    );
    const rowSelection = liveSelectionSchema.parse(recorded.row.selection);
    const item = RANKED.items.find((candidate) => candidate.key === rowSelection.elements[0]?.key);
    if (!item) throw new Error('recorded ranking lost its row');
    expect(Ask.rankedItemElement(item)).toEqual(rowSelection.elements[0]);
  });

  it('selecting a bar opens the field "Preguntar sobre esto" and the question travels as structured context', async () => {
    const { heard, stop } = listenForAsk();
    try {
      render(
        <Providers>
          <Ask.LiveSelectionProvider>
            <Comparison module={PLATFORM_MODULE} />
          </Ask.LiveSelectionProvider>
        </Providers>,
      );
      expect(bar('google_ads').getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(bar('google_ads'));

      const field = await screen.findByTestId('live-ask-field');
      expect(field.textContent).toContain('Preguntar sobre esto');
      expect((screen.getByPlaceholderText('Preguntar sobre esto') as HTMLInputElement).value).toBe(
        '',
      );
      expect(screen.getByTestId('live-ask-selected').textContent).toBe('Google Ads');
      expect(bar('google_ads').getAttribute('aria-pressed')).toBe('true');
      expect(bar('google_ads').hasAttribute('data-live-selected')).toBe(true);
      expect(bar('meta').getAttribute('aria-pressed')).toBe('false');

      const submit = screen.getByLabelText('Preguntar') as HTMLButtonElement;
      expect(submit.disabled).toBe(true);
      fireEvent.change(screen.getByPlaceholderText('Preguntar sobre esto'), {
        target: { value: '¿por qué subió?' },
      });
      expect(submit.disabled).toBe(false);
      fireEvent.click(submit);

      expect(heard).toHaveLength(1);
      const detail = heard[0] as AskModule.LiveAskEventDetail;
      const selection = liveSelectionSchema.parse(detail.selection); // schema-valid, as the contract defines it
      expect(selection).toMatchObject({
        brandId: PLATFORM_MODULE.brandId,
        moduleId: PLATFORM_MODULE.id,
        type: PLATFORM_MODULE.type,
        title: PLATFORM_MODULE.title,
        params: PLATFORM_MODULE.params,
        question: '¿por qué subió?',
        surface: 'web',
      });
      expect(selection.elements).toEqual([
        expect.objectContaining({ kind: 'bar', label: 'Google Ads', key: 'google_ads' }),
      ]);
      expect(detail.text).toBe(`${describeLiveSelection(selection, 'es')}\n¿por qué subió?`);
      expect(detail.text).toContain(recorded.platform.scope.contextText); // the very line the Backend scoped
      await waitFor(() => expect(screen.queryByTestId('live-ask-field') === null).toBe(true));
      expect(bar('google_ads').getAttribute('aria-pressed')).toBe('false');
    } finally {
      stop();
    }
  });

  it('says "Ask about this" in English and writes the context line in English', async () => {
    const { heard, stop } = listenForAsk();
    try {
      render(
        <Providers locale="en">
          <Ask.LiveSelectionProvider>
            <Comparison module={PLATFORM_MODULE} />
          </Ask.LiveSelectionProvider>
        </Providers>,
      );
      fireEvent.click(bar('meta'));
      await screen.findByTestId('live-ask-field');
      fireEvent.change(screen.getByPlaceholderText('Ask about this'), {
        target: { value: 'why did it go up?' },
      });
      fireEvent.submit(
        screen.getByPlaceholderText('Ask about this').closest('form') as HTMLFormElement,
      );
      const detail = heard[0] as AskModule.LiveAskEventDetail;
      expect(detail.text.startsWith('About "')).toBe(true);
      expect(detail.text.endsWith('\nwhy did it go up?')).toBe(true);
    } finally {
      stop();
    }
  });

  it('works from the keyboard: Enter and Space select, aria-pressed follows', async () => {
    render(
      <Providers>
        <Ask.LiveSelectionProvider>
          <Comparison module={PLATFORM_MODULE} />
        </Ask.LiveSelectionProvider>
      </Providers>,
    );
    expect(bar('google_ads').getAttribute('role')).toBe('button');
    expect(bar('google_ads').tabIndex).toBe(0);
    fireEvent.keyDown(bar('google_ads'), { key: 'Enter' });
    await screen.findByTestId('live-ask-field');
    expect(bar('google_ads').getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(bar('meta'), { key: ' ' });
    await waitFor(() => expect(bar('meta').getAttribute('aria-pressed')).toBe('true'));
    expect(bar('google_ads').getAttribute('aria-pressed')).toBe('false'); // plain press replaces
  });

  it('shift extends the selection; pressing a selected mark again takes it away; the field follows', async () => {
    const { heard, stop } = listenForAsk();
    try {
      render(
        <Providers>
          <Ask.LiveSelectionProvider>
            <Comparison module={PLATFORM_MODULE} />
          </Ask.LiveSelectionProvider>
        </Providers>,
      );
      fireEvent.click(bar('google_ads'));
      await screen.findByTestId('live-ask-field');
      fireEvent.click(bar('meta'), { shiftKey: true });
      await waitFor(() =>
        expect(screen.getByTestId('live-ask-selected').textContent).toContain(
          '2 elementos seleccionados',
        ),
      );
      fireEvent.change(screen.getByPlaceholderText('Preguntar sobre esto'), {
        target: { value: 'compara' },
      });
      fireEvent.click(screen.getByLabelText('Preguntar'));
      const selection = liveSelectionSchema.parse(heard[0]?.selection);
      expect(selection.elements.map((element) => element.key)).toEqual(['google_ads', 'meta']);

      fireEvent.click(bar('meta'));
      await screen.findByTestId('live-ask-field');
      fireEvent.click(bar('meta')); // the only selected element, pressed again
      await waitFor(() => expect(screen.queryByTestId('live-ask-field') === null).toBe(true));
    } finally {
      stop();
    }
  });

  it('a control inside the mark keeps its own press; Escape closes the field without asking', async () => {
    const { heard, stop } = listenForAsk();
    try {
      render(
        <Providers>
          <Ask.LiveSelectionProvider>
            <Comparison module={PLATFORM_MODULE} />
          </Ask.LiveSelectionProvider>
        </Providers>,
      );
      fireEvent.click(screen.getAllByText('inner action')[0] as HTMLElement);
      expect(screen.queryByTestId('live-ask-field')).toBeNull();

      fireEvent.click(bar('meta'));
      await screen.findByTestId('live-ask-field');
      fireEvent.keyDown(screen.getByPlaceholderText('Preguntar sobre esto'), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByTestId('live-ask-field') === null).toBe(true));
      expect(heard).toHaveLength(0);
    } finally {
      stop();
    }
  });

  it('a ranked row and a chart instant select the same way and travel with their own params', async () => {
    const { heard, stop } = listenForAsk();
    try {
      render(
        <Providers>
          <Ask.LiveSelectionProvider>
            <Ranking module={ROW_MODULE} />
            <Chart module={POINT_MODULE} />
          </Ask.LiveSelectionProvider>
        </Providers>,
      );
      const first = RANKED.items[0];
      if (!first) throw new Error('recorded ranking is empty');
      fireEvent.click(screen.getByTestId(`row-${first.key}`));
      await screen.findByTestId('live-ask-field');
      fireEvent.change(screen.getByPlaceholderText('Preguntar sobre esto'), {
        target: { value: '¿por qué subió?' },
      });
      fireEvent.click(screen.getByLabelText('Preguntar'));
      const row = liveSelectionSchema.parse(heard[0]?.selection);
      expect(row.moduleId).toBe(ROW_MODULE.id);
      expect(row.elements[0]).toMatchObject({ kind: 'row', key: first.key, label: first.label });

      const day = SERIES.series[0]?.points.at(-1)?.t as string;
      fireEvent.click(screen.getByTestId(`day-${day}`));
      await screen.findByTestId('live-ask-field');
      fireEvent.change(screen.getByPlaceholderText('Preguntar sobre esto'), {
        target: { value: '¿qué pasó?' },
      });
      fireEvent.click(screen.getByLabelText('Preguntar'));
      const point = liveSelectionSchema.parse(heard[1]?.selection);
      expect(point.moduleId).toBe(POINT_MODULE.id);
      expect(point.elements[0]).toMatchObject({
        kind: 'point',
        from: day,
        series: SERIES.series[0]?.key,
      });
    } finally {
      stop();
    }
  });

  it('a mark drawn without a provider is inert (a gallery or a thumbnail can carry the hook-in)', () => {
    render(
      <Providers>
        <Comparison module={PLATFORM_MODULE} />
      </Providers>,
    );
    expect(bar('google_ads').getAttribute('role')).toBeNull();
    expect(bar('google_ads').getAttribute('aria-pressed')).toBeNull();
    fireEvent.click(bar('google_ads'));
    expect(screen.queryByTestId('live-ask-field')).toBeNull();
  });

  it('a table row keeps its row semantics: aria-selected, no button role', async () => {
    render(
      <Providers>
        <Ask.LiveSelectionProvider>
          <RankedTable module={ROW_MODULE} />
        </Ask.LiveSelectionProvider>
      </Providers>,
    );
    const first = RANKED.items[0] as RankedListData['items'][number];
    const row = screen.getByTestId(`tr-${first.key}`);
    expect(row.getAttribute('role')).toBeNull();
    expect(row.getAttribute('aria-selected')).toBe('false');
    fireEvent.click(row);
    await screen.findByTestId('live-ask-field');
    expect(row.getAttribute('aria-selected')).toBe('true');
  });

  it('an instant of a chart is one mark for every series measured at it', async () => {
    const t = SERIES.series[0]?.points.at(-1)?.t as string;
    const instant = Ask.timeseriesInstantElements(SERIES, t);
    expect(instant.length).toBeGreaterThan(0);
    const { heard, stop } = listenForAsk();
    try {
      render(
        <Providers>
          <Ask.LiveSelectionProvider>
            <Ask.SelectableMark data-testid="instant" element={instant} module={POINT_MODULE}>
              {t}
            </Ask.SelectableMark>
          </Ask.LiveSelectionProvider>
        </Providers>,
      );
      fireEvent.click(screen.getByTestId('instant'));
      await screen.findByTestId('live-ask-field');
      expect(screen.getByTestId('instant').getAttribute('aria-pressed')).toBe('true');
      fireEvent.change(screen.getByPlaceholderText('Preguntar sobre esto'), {
        target: { value: '¿qué pasó?' },
      });
      fireEvent.click(screen.getByLabelText('Preguntar'));
      expect(liveSelectionSchema.parse(heard[0]?.selection).elements).toEqual(instant);
    } finally {
      stop();
    }
  });

  it('the composer hears the question and builds the prompt with the Backend scope already in it', async () => {
    const heard: AskModule.LiveAskEventDetail[] = [];
    render(
      <Providers>
        <Ask.LiveSelectionProvider>
          <Listener onAsk={(detail) => heard.push(detail)} />
          <Comparison module={PLATFORM_MODULE} />
        </Ask.LiveSelectionProvider>
      </Providers>,
    );
    fireEvent.click(bar('google_ads'));
    await screen.findByTestId('live-ask-field');
    fireEvent.change(screen.getByPlaceholderText('Preguntar sobre esto'), {
      target: { value: '¿por qué subió?' },
    });
    fireEvent.click(screen.getByLabelText('Preguntar'));
    const detail = heard[0] as AskModule.LiveAskEventDetail;
    expect(detail.selection.question).toBe('¿por qué subió?');

    const scope = recorded.platform.scope as unknown as AskModule.LiveAskScope;
    const prompt = Ask.askPromptFor(detail, scope, 'es');
    expect(prompt.startsWith(detail.text)).toBe(true);
    expect(prompt).toContain(scope.suggestedType);
    expect(prompt).toContain(JSON.stringify(scope.scopedParams));
    expect(prompt).toContain(PLATFORM_MODULE.id);
    expect(Ask.askPromptFor(detail, null, 'es')).toBe(detail.text);
    expect(Ask.askPromptFor(detail, { ...scope, notNarrowed: ['platform'] }, 'en')).toContain(
      'No read can filter by the platform',
    );
  });
});
