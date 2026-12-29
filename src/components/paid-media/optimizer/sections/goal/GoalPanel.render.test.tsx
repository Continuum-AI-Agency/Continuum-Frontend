import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import scaleEn from '../../../../../../messages/scale/en.json';
import scaleEs from '../../../../../../messages/scale/es.json';
import { GoalPanel, GoalPill } from './GoalPanel';
import { type GoalRead, readPortfolioGoal } from './goalReadModel';

const day = (offset: number) => new Date(Date.UTC(2026, 10, 1 + offset)).toISOString().slice(0, 10);
const goalOf = (leads: number, spend: number, today = 15, costTarget: number | null = 100) =>
  readPortfolioGoal({
    portfolio: {
      period_start: day(0),
      period_end: day(29),
      period_budget: 30_000,
      platforms: ['meta'],
    },
    costTarget,
    metric: { kpiField: 'leads', denominatorMultiplier: 1 },
    snapshots: [
      { id: 'a', daily: Array.from({ length: 15 }, (_, i) => ({ date: day(i), spend, leads })) },
    ],
    enrolledIds: ['a'],
    today: day(today),
  });

function show(read: GoalRead, locale: 'en' | 'es' = 'en') {
  const onEditSetting = mock();
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ scale: locale === 'en' ? scaleEn : scaleEs }}
      timeZone="UTC"
    >
      <GoalPanel currency="USD" onEditSetting={onEditSetting} read={read} resultWord="leads" />
      <GoalPill read={read} />
    </NextIntlClientProvider>,
  );
  return onEditSetting;
}

afterEach(cleanup);

describe('GoalPanel', () => {
  it('says it is on track, with the range and no obstacle', () => {
    show(goalOf(11, 1_000));
    const panel = screen.getByTestId('portfolio-goal');
    expect(panel.dataset.goal).toBe('on_track');
    expect(panel.textContent).toContain('On track300 leads by Nov 30');
    expect(panel.textContent).toContain('165 so far');
    expect(panel.textContent).toMatch(/likely \d+–\d+ by Nov 30/);
    expect(screen.queryByTestId('goal-obstacle')).toBeNull();
    expect(screen.getByTestId('portfolio-goal-pill').textContent).toBe('On track');
  });

  it('says what is in the way', () => {
    show(goalOf(8, 1_000));
    expect(screen.getByTestId('goal-obstacle').textContent).toContain('likely to cost more');
    cleanup();
    show(goalOf(4, 300));
    expect(screen.getByTestId('goal-obstacle').textContent).toContain('too slowly');
  });

  it('asks for the missing part and opens it', () => {
    const onEditSetting = show(goalOf(11, 1_000, 15, null));
    expect(screen.getByTestId('portfolio-goal').textContent).toContain(
      'Still missing: cost limit.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set goal' }));
    expect(onEditSetting).toHaveBeenCalledWith('target');
    expect(screen.queryByTestId('portfolio-goal-pill')).toBeNull();
  });

  it('shows no figure from old data', () => {
    show(goalOf(11, 1_000, 25));
    const panel = screen.getByTestId('portfolio-goal');
    expect(panel.textContent).toContain('No new results since Nov 15');
    expect(panel.textContent).not.toContain('likely');
  });

  it('reads in Spanish', () => {
    show(goalOf(11, 1_000), 'es');
    expect(screen.getByTestId('portfolio-goal').textContent).toContain('En camino');
  });
});
