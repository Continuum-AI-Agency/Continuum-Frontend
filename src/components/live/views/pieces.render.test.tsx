// The pieces beyond charts and tables, drawn from the fixture through the json-render registry:
// what each says, that a gap is said as a gap, that one tab shows at a time, and that a choice sends
// its question once and only where something listens.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type LiveComposedView, liveComposedViewSchema } from '@continuum/contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType } from 'react';
import ORGANIC_VIEWS from './__fixtures__/organicViews.json';
import { PIECES_VIEW, VIEW } from './__fixtures__/view';
import type { ComposedViewProps } from './ComposedView';
import type { ViewAskProvider as AskProvider } from './desk';
import { specOf } from './spec';

const en = (await import('../../../../messages/dashboard/en.json')).default;

let ComposedView: ComponentType<ComposedViewProps>;
let ViewAskProvider: typeof AskProvider;
beforeAll(async () => {
  ({ ComposedView } = await import('./ComposedView'));
  ({ ViewAskProvider } = await import('./desk'));
}, 30_000);
afterEach(cleanup);

const draw = (view: LiveComposedView, ask: ((text: string) => void) | null = null) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ dashboard: en }} timeZone="UTC">
      <ViewAskProvider value={ask}>
        <ComposedView view={view} />
      </ViewAskProvider>
    </NextIntlClientProvider>,
  );

describe('the pieces of a composed view', () => {
  it('progress says how far, and marks the goal once it is passed', () => {
    draw(PIECES_VIEW);
    const [budget, results] = within(screen.getByTestId('live-view-progress')).getAllByRole(
      'meter',
    );
    expect(budget?.getAttribute('aria-valuetext')).toBe('74%');
    expect(budget?.querySelector('[data-goal-tick]')).toBeNull();
    expect(results?.getAttribute('aria-valuetext')).toBe('115%');
    expect(results?.getAttribute('aria-valuenow')).toBe('100');
    expect(results?.querySelector('[data-goal-tick]')).toBeTruthy();
  });

  it('shows one tab at a time and moves between them', () => {
    draw(PIECES_VIEW);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Money', 'Hours']);
    expect(screen.getByTestId('live-view-flow')).toBeTruthy();
    expect(screen.queryByTestId('live-view-heat')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Hours' }));
    expect(screen.getByRole('tab', { name: 'Hours' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('live-view-flow')).toBeNull();
    const heat = screen.getByTestId('live-view-heat');
    const shades = Array.from(heat.querySelectorAll('[data-heat]'), (cell) =>
      cell.getAttribute('data-heat'),
    );
    expect(Math.max(...shades.map(Number).filter(Number.isFinite))).toBe(1);
    expect(shades.filter((shade) => shade === 'gap')).toHaveLength(1);
    expect(within(heat).getByText('Not measured')).toBeTruthy();
  });

  it('a flow is the canvas’s own sankey', () => {
    draw(PIECES_VIEW);
    expect(
      screen.getByTestId('live-view-flow').querySelector('[data-live-form="sankey-flow"]'),
    ).toBeTruthy();
  });

  it('steps say their state in words and mark the current one', () => {
    draw(PIECES_VIEW);
    const steps = within(screen.getByTestId('live-view-steps')).getAllByRole('listitem');
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([
      null,
      'step',
      null,
      null,
    ]);
    expect(steps[2]?.textContent).toContain('Blocked');
    expect(steps[1]?.textContent).not.toContain('{{');
  });

  it('findings say good, bad or worth watching without relying on colour', () => {
    draw(PIECES_VIEW);
    const findings = within(screen.getByTestId('live-view-findings')).getAllByRole('listitem');
    expect(findings.map((finding) => finding.querySelector('.sr-only')?.textContent)).toEqual([
      'Going well: ',
      'Needs work: ',
      'Worth watching: ',
    ]);
  });

  it('a choice sends its question once; with nobody listening it is not a button', async () => {
    const ask = mock((_text: string) => {});
    const view = draw(PIECES_VIEW, ask);
    fireEvent.click(screen.getByRole('button', { name: 'See it by campaign' }));
    await Promise.resolve();
    expect(ask.mock.calls).toEqual([['Show me the plan by campaign']]);
    view.unmount();
    draw(PIECES_VIEW);
    expect(screen.queryByRole('button', { name: 'See it by campaign' })).toBeNull();
    expect(screen.getByText('See it by campaign')).toBeTruthy();
  });
});

describe('what the Organic server builds (App/organic/agent/src/runtime/toolViews.ts)', () => {
  for (const [tool, built] of Object.entries(ORGANIC_VIEWS))
    it(`${tool} draws every block it holds`, () => {
      const view = liveComposedViewSchema.parse(built);
      draw(view);
      const tabs = screen.queryAllByRole('tab');
      const drawn = new Set<string | null>();
      for (const step of tabs.length > 0 ? tabs : [null]) {
        if (step) fireEvent.click(step);
        for (const cell of document.querySelectorAll('[data-block-id]'))
          drawn.add(cell.getAttribute('data-block-id'));
      }
      expect([...drawn].sort()).toEqual(view.blocks.map((block) => block.id).sort());
    });
});

describe('specOf', () => {
  it('names every child it draws, once, and nothing outside the view', () => {
    for (const view of [VIEW, PIECES_VIEW]) {
      const spec = specOf(view);
      const children = Object.values(spec.elements).flatMap((element) => element.children ?? []);
      expect(new Set(children).size).toBe(children.length);
      expect([...children, spec.root].sort()).toEqual(Object.keys(spec.elements).sort());
    }
  });

  it('a block named like a layout element cannot take its place', () => {
    const text = VIEW.blocks.find((block) => block.kind === 'text');
    if (!text) throw new Error('no text block');
    const view = liveComposedViewSchema.parse({
      ...VIEW,
      blocks: [
        { ...text, id: 'grid' },
        { ...text, id: 'view' },
      ],
    });
    const spec = specOf(view);
    expect(spec.elements['layout:grid']?.children).toEqual(['block:grid', 'block:view']);
  });
});
