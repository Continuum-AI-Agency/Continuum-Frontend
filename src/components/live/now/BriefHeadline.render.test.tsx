// Jaina's brief as the canvas's title: the Backend's title line drawn large with its figures in
// violet, the first figure each sentence cites as a key figure (with the goal's change), and the
// sentences under them. Only a ready brief draws this way.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveModule, NarrativeData } from '@continuum/contracts';
import { act, cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType } from 'react';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

let BriefHeadline: ComponentType<{ data: NarrativeData; brandId?: string }>;
let keyFiguresOf: (data: NarrativeData) => NarrativeData['figures'];
let briefDataOf: (module: LiveModule) => NarrativeData | null;
let setSpokenFigure: (index: number | null) => void;
beforeAll(async () => {
  ({ BriefHeadline, keyFiguresOf, briefDataOf } = await import('./BriefHeadline'));
  ({ setSpokenFigure } = await import('../voice/spokenFigure'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  setSpokenFigure(null);
  cleanup();
});

const DATA: NarrativeData = {
  headline: 'Purchases +22% vs. the same days last period',
  paragraphs: [
    'Purchases: 122[1] so far this month, against 100[2] over the same days last month.',
    'The biggest opportunity: “Portfolio B”, 2,795 MXN[3] a day recoverable.',
  ],
  figures: [
    {
      label: 'Purchases so far this month',
      value: 122,
      unit: 'count',
      delta: { value: 22, kind: 'percent', direction: 'up', good: true, versus: 'vs. last period' },
    },
    { label: 'Purchases over the same days last month', value: 100, unit: 'count' },
    { label: 'Recoverable per day', value: 2795, unit: 'currency', currency: 'MXN' },
  ],
  attribution: 'Jaina brief',
};

const moduleWith = (type: string, envelope: unknown) => ({ type, envelope }) as LiveModule;

describe('keyFiguresOf', () => {
  it('takes the first figure each sentence cites, in reading order', () => {
    expect(keyFiguresOf(DATA)?.map((figure) => figure.value)).toEqual([122, 2795]);
  });

  it('skips a sentence with no citation and never repeats a figure', () => {
    const data = { ...DATA, paragraphs: ['No figures here.', 'A[1] then B[1] again.'] };
    expect(keyFiguresOf(data)?.map((figure) => figure.value)).toEqual([122]);
  });
});

describe('briefDataOf', () => {
  it('reads only a ready brief', () => {
    expect(briefDataOf(moduleWith('home-brief', { status: 'ready', data: DATA }))).toBe(DATA);
    expect(briefDataOf(moduleWith('home-brief', { status: 'pending' }))).toBeNull();
    expect(briefDataOf(moduleWith('home-goal', { status: 'ready', data: DATA }))).toBeNull();
  });
});

describe('BriefHeadline', () => {
  it('marks standalone figures only, and drops a sentence that repeats the title', () => {
    const one: NarrativeData = {
      paragraphs: ['Over the last 14 days, “WhatsApp // DIC26” got 1,336[1] conversations.'],
      figures: [{ label: 'Conversations, 14d', value: 1336, unit: 'count' }],
    };
    const view = render(
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        <BriefHeadline data={one} />
      </NextIntlClientProvider>,
    );
    const marked = [...view.getByTestId('live-brief-title').querySelectorAll('.text-primary')];
    expect(marked.map((node) => node.textContent)).toEqual(['14', '1,336']);
    expect(view.container.textContent?.match(/Over the last/g)).toHaveLength(1);
  });

  it('draws the title line, the key figures with the change, and the sentences', () => {
    const view = render(
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        <BriefHeadline data={DATA} />
      </NextIntlClientProvider>,
    );
    const title = view.getByTestId('live-brief-title');
    expect(title.textContent).toBe('Purchases +22% vs. the same days last period');
    expect(title.querySelector('.text-primary')?.textContent).toBe('+22%');
    const keys = view.getAllByTestId('live-brief-key');
    expect(keys).toHaveLength(2);
    expect(keys[0]?.textContent).toContain('122');
    expect(keys[0]?.querySelector('[data-testid="live-delta"]')?.textContent).toContain('22');
    expect(keys[1]?.textContent).toContain('2,795');
    expect(view.container.textContent).toContain('The biggest opportunity');
    expect(view.container.textContent).not.toContain('[1]');
  });
});

describe('BriefHeadline cited figures', () => {
  const BARE: NarrativeData = {
    headline: 'Leads +12% while cost per lead fell 7%',
    paragraphs: [
      'Leads reached [1] this month, ahead of the pace the goal needs.',
      'Each lead cost [2], with one campaign carrying most of the growth.',
      'Spend held at $25,400 USD[3] across the accounts.',
    ],
    figures: [
      { label: 'Leads', value: 1240, unit: 'count' },
      {
        label: 'Cost per lead',
        value: 20.5,
        unit: 'currency',
        currency: 'USD',
        // A fall written as a bare magnitude, as a model may write it.
        delta: { value: 7, kind: 'percent', direction: 'down', good: true, versus: 'vs before' },
      },
      { label: 'Spend', value: 25_400, unit: 'currency', currency: 'USD' },
    ],
  };

  it('draws each cited figure as its value with the reference after it', () => {
    const view = render(
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        <BriefHeadline data={BARE} />
      </NextIntlClientProvider>,
    );
    const lines = [...view.getByTestId('live-brief-headline').querySelectorAll('p')]
      .map((node) => node.textContent ?? '')
      .filter(
        (text) =>
          text.includes('this month') || text.includes('lead cost') || text.includes('Spend held'),
      );
    expect(lines).toEqual([
      'Leads reached 1,2401 this month, ahead of the pace the goal needs.',
      'Each lead cost $20.50 USD2, with one campaign carrying most of the growth.',
      // A value the Backend already wrote is not doubled.
      'Spend held at $25,400 USD3 across the accounts.',
    ]);
    const firstRef = view.getByText('1', { selector: 'sup' });
    expect(firstRef.previousSibling?.textContent?.endsWith('1,240')).toBe(true);
  });

  it('signs a fall "−" under its down arrow, in the good tone the brand wants', () => {
    const view = render(
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        <BriefHeadline data={BARE} />
      </NextIntlClientProvider>,
    );
    const chip = view
      .getAllByTestId('live-brief-key')[1]
      ?.querySelector('[data-testid="live-delta"]');
    expect(chip?.textContent).toStartWith('−7%');
    expect(chip?.textContent).not.toContain('+');
    expect(chip?.getAttribute('data-delta-tone')).toBe('good');
  });
});

describe('BriefHeadline while the brief is read aloud', () => {
  const VIOLET = 'text-[var(--live-primary)]';
  const violetIn = (key: HTMLElement | undefined) =>
    [...(key?.querySelectorAll('[class]') ?? [])].find((node) =>
      node.className.toString().includes(VIOLET),
    );

  it('offers "Listen to summary" beside the title only when it knows the brand', async () => {
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const messages = (await import('../../../../messages/dashboard/en.json')).default;
    const draw = (brandId?: string) =>
      render(
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="en" messages={{ dashboard: messages }} timeZone="UTC">
            <BriefHeadline brandId={brandId} data={DATA} />
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );
    expect(draw().queryByTestId('live-voice-brief')).toBeNull();
    cleanup();
    const view = draw('00000000-0000-4000-8000-0000000000b1');
    expect(view.getByTestId('live-voice-brief').textContent).toBe('Listen to summary');
  });

  it('moves the violet from the lead to the key figure being spoken, and back', () => {
    const view = render(
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        <BriefHeadline data={DATA} />
      </NextIntlClientProvider>,
    );
    const keys = () => view.getAllByTestId('live-brief-key');
    expect(violetIn(keys()[0])).toBeDefined();
    expect(violetIn(keys()[1])).toBeUndefined();

    // Figure 3 of the brief (index 2) is the second key figure.
    act(() => setSpokenFigure(2));
    expect(keys()[1]?.getAttribute('data-spoken')).toBe('true');
    expect(keys()[1]?.getAttribute('aria-current')).toBe('true');
    expect(violetIn(keys()[1])).toBeDefined();
    expect(violetIn(keys()[0])).toBeUndefined();

    // A figure that is not a key figure leaves the lead lit.
    act(() => setSpokenFigure(1));
    expect(violetIn(keys()[0])).toBeDefined();
    expect(keys().some((key) => key.hasAttribute('data-spoken'))).toBe(false);

    act(() => setSpokenFigure(null));
    expect(violetIn(keys()[0])).toBeDefined();
    expect(violetIn(keys()[1])).toBeUndefined();
  });
});
