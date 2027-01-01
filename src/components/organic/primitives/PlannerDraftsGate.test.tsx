import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, screen } from '@testing-library/react';
import * as React from 'react';
import { render } from '@/i18n/__tests__/render';

import { PlannerViewBoundary, waitsForFirstDrafts } from './PlannerDraftsGate';

afterEach(() => {
  cleanup();
});

describe('waitsForFirstDrafts', () => {
  it('waits while an open brand’s first read is out and nothing is held', () => {
    expect(
      waitsForFirstDrafts({ brandProfileId: 'brand-a', isHydrated: false, draftCount: 0 }),
    ).toBe(true);
  });

  it('stops waiting once the first read lands, even when it brought no drafts', () => {
    expect(
      waitsForFirstDrafts({ brandProfileId: 'brand-a', isHydrated: true, draftCount: 0 }),
    ).toBe(false);
  });

  it('draws drafts the browser already holds without waiting for the read', () => {
    expect(
      waitsForFirstDrafts({ brandProfileId: 'brand-a', isHydrated: false, draftCount: 3 }),
    ).toBe(false);
  });

  it('never waits without a brand, since no read will come', () => {
    expect(
      waitsForFirstDrafts({ brandProfileId: undefined, isHydrated: false, draftCount: 0 }),
    ).toBe(false);
    expect(waitsForFirstDrafts({ brandProfileId: null, isHydrated: false, draftCount: 0 })).toBe(
      false,
    );
    expect(waitsForFirstDrafts({ brandProfileId: '', isHydrated: false, draftCount: 0 })).toBe(
      false,
    );
  });
});

describe('PlannerViewBoundary', () => {
  const view = <p data-testid="planner-view">Diciembre</p>;

  it('shows the month skeleton, not an empty month, while the drafts load', () => {
    render(
      <PlannerViewBoundary waiting view="month">
        {view}
      </PlannerViewBoundary>,
    );
    const loading = screen.getByTestId('planner-drafts-loading');
    expect(loading.getAttribute('aria-busy')).toBe('true');
    expect(loading.querySelector('[data-testid="planner-month-skeleton"]')).not.toBeNull();
    expect(screen.queryByTestId('planner-view')).toBeNull();
  });

  it('shapes the skeleton like the view the planner is on', () => {
    const { rerender } = render(
      <PlannerViewBoundary waiting view="week">
        {view}
      </PlannerViewBoundary>,
    );
    expect(screen.getByTestId('planner-week-skeleton')).toBeTruthy();
    rerender(
      <PlannerViewBoundary waiting view="list">
        {view}
      </PlannerViewBoundary>,
    );
    expect(screen.getByTestId('planner-list-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('planner-week-skeleton')).toBeNull();
  });

  it('draws the view once the drafts are in', () => {
    const { rerender } = render(
      <PlannerViewBoundary waiting view="month">
        {view}
      </PlannerViewBoundary>,
    );
    rerender(
      <PlannerViewBoundary waiting={false} view="month">
        {view}
      </PlannerViewBoundary>,
    );
    expect(screen.getByTestId('planner-view').textContent).toBe('Diciembre');
    expect(screen.queryByTestId('planner-drafts-loading')).toBeNull();
    expect(screen.queryByTestId('planner-month-skeleton')).toBeNull();
  });

  it('still stands the skeleton in while the view’s own chunk loads', async () => {
    let arrive: (value: { default: React.ComponentType }) => void = () => {};
    const LazyView = React.lazy(
      () =>
        new Promise<{ default: React.ComponentType }>((resolve) => {
          arrive = resolve;
        }),
    );
    render(
      <PlannerViewBoundary waiting={false} view="month">
        <LazyView />
      </PlannerViewBoundary>,
    );
    expect(screen.getByTestId('planner-month-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('planner-drafts-loading')).toBeNull();
    await React.act(async () => {
      arrive({ default: () => view });
    });
    expect(screen.getByTestId('planner-view')).toBeTruthy();
    expect(screen.queryByTestId('planner-month-skeleton')).toBeNull();
  });
});
