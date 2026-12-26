import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { HomeAccountHygieneData, HomeBoardTile } from '@continuum/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { deriveDashboardSetup } from '@/components/dashboard/first-run/setupState';
import { render } from '@/i18n/__tests__/render';
import { HomePresentationContext } from '../../HomePresentationContext';
import type { HomeReadLoad } from '../../homeRead';
import { MARCA_UNO_GOOGLE, MARCA_UNO_META, homeCtx } from '../pacing/__fixtures__/ctx';
import {
  GOOGLE_PORTFOLIO,
  META_PORTFOLIO,
  READ_NO_GUARDS,
  SUSPENDED_CARD,
} from './__fixtures__/doctor';
import type { DoctorReads } from './useDoctorReads';

// The tile's reads are replaced here; `mock.module` replaces them for the whole process, so this
// file runs on its own.
let reads: Omit<DoctorReads, 'retry'> = {
  portfolios: { status: 'pending' },
  accountReads: [],
  googleCards: null,
};
let retries = 0;
const realReads = await import('./useDoctorReads');
mock.module('./useDoctorReads', () => ({
  ...realReads,
  useDoctorReads: () => ({
    ...reads,
    retry: () => {
      retries += 1;
    },
  }),
}));

// The tile's Backend read; `unavailable` is what production answers until the Backend deploys.
let hygiene: HomeReadLoad<HomeAccountHygieneData> = { status: 'unavailable' };
const realHomeRead = await import('../../useHomeRead');
mock.module('../../useHomeRead', () => ({ ...realHomeRead, useHomeRead: () => hygiene }));

const { default: HealthTile } = await import('./Tile');

const tile: HomeBoardTile = { id: 'health', size: 'm', urgency: 3, score: 90, why: null };
const ctx = homeCtx({
  adAccounts: [MARCA_UNO_META, MARCA_UNO_GOOGLE],
  setup: deriveDashboardSetup({
    hasConnectedProviders: true,
    hasAssignedAccounts: true,
    brandBook: {
      brand_id: 'brand-1',
      status: 'ready',
      present: true,
      refreshed_at: '2026-07-01T00:00:00.000Z',
      assembled: { report: { readiness: null } },
    } as never,
  }),
});

const SUSPENDED: Omit<DoctorReads, 'retry'> = {
  portfolios: { status: 'ready', rows: [META_PORTFOLIO, GOOGLE_PORTFOLIO] },
  accountReads: [
    { account: MARCA_UNO_META, status: 'success', data: READ_NO_GUARDS },
    { account: MARCA_UNO_GOOGLE, status: 'success', data: READ_NO_GUARDS },
  ],
  googleCards: { status: 'ready', cards: [SUSPENDED_CARD] },
};

afterEach(() => {
  cleanup();
  reads = { portfolios: { status: 'pending' }, accountReads: [], googleCards: null };
  retries = 0;
});

describe('HealthTile', () => {
  it('says how many readable checks pass, and leads with the one to fix', () => {
    reads = SUSPENDED;
    render(<HealthTile ctx={ctx} tile={tile} />);
    expect(screen.getByTestId('home-tile-health').getAttribute('data-module-state')).toBe('ready');
    const headline = screen.getByTestId('home-tile-health-headline');
    // portfolios + Google delivery + 2 measurement + 3 setup = 7 readable; Google fails.
    expect(headline.getAttribute('data-value')).toBe('6');
    expect(headline.getAttribute('data-total')).toBe('7');
    expect(headline.textContent).toContain('6 of 7');
    expect(headline.textContent).toContain('checks pass');
    const failing = screen.getByTestId('home-health-failing');
    expect(failing.className).toContain('hit-area-column');
    expect(failing.textContent).toContain('Google suspended this account’s campaigns');
    const fix = within(failing).getByRole('link', { name: 'Open in Google Ads' });
    expect(fix.className).toContain('hit-area');
    expect(fix.getAttribute('href')).toBe('https://ads.google.com/aw/campaigns');
    expect(screen.getByTestId('home-tile-health').textContent).not.toMatch(/\/ 100|score/i);
  });

  it('opens every check, the ones not readable yet set apart and never passing', async () => {
    reads = SUSPENDED;
    render(<HealthTile ctx={ctx} tile={tile} />);
    fireEvent.click(screen.getByTestId('home-tile-health-open'));
    expect(await screen.findByTestId('home-health-module')).toBeTruthy();
    const unreadable = screen.getByTestId('home-health-group-unreadable');
    expect(unreadable.textContent).toContain('Campaign and ad names follow the naming convention');
    expect(unreadable.textContent).toContain('No ad has run longer than 30 days');
    expect(screen.getByTestId('home-health-group-pass').textContent).not.toContain('naming');
    for (const list of screen.getAllByTestId('home-health-list')) {
      expect(list.className).toContain('hit-area-column');
    }
    for (const link of screen.getAllByTestId('home-health-fix')) {
      expect(link.className).toContain('hit-area');
    }
  });

  it('is missing, in one sentence, when nothing can be checked', () => {
    reads = { portfolios: { status: 'ready', rows: [] }, accountReads: [], googleCards: null };
    render(<HealthTile ctx={homeCtx({ adAccounts: [], setup: null })} tile={tile} />);
    expect(screen.getByTestId('home-tile-health').getAttribute('data-module-state')).toBe(
      'missing',
    );
    expect(screen.getByTestId('home-tile-missing').textContent).toContain(
      'Nothing here can be checked yet',
    );
  });

  it('is an error with a Retry when every read failed', () => {
    reads = {
      portfolios: { status: 'error' },
      accountReads: [
        { account: MARCA_UNO_META, status: 'error', data: undefined },
        { account: MARCA_UNO_GOOGLE, status: 'error', data: undefined },
      ],
      googleCards: { status: 'error' },
    };
    render(<HealthTile ctx={ctx} tile={tile} />);
    expect(screen.getByTestId('home-tile-health').getAttribute('data-module-state')).toBe('error');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retries).toBe(1);
  });

  it('is loading while a read is on its way', () => {
    render(<HealthTile ctx={ctx} tile={tile} />);
    expect(screen.getByTestId('home-tile-health').getAttribute('data-module-state')).toBe(
      'loading',
    );
  });
});

describe('Account doctor with the hygiene read', () => {
  afterEach(() => {
    hygiene = { status: 'unavailable' };
  });

  it('counts the read’s findings and opens its examples; unknown stays apart', async () => {
    reads = SUSPENDED;
    hygiene = {
      status: 'ready',
      generatedAt: '2026-11-04T12:00:00Z',
      data: {
        asOf: '2026-11-04T05:05:36Z',
        namingSchema: { delimiter: '|', fields: ['a', 'b'], version: 1, adopted: false },
        checks: [
          {
            id: 'naming',
            status: 'unknown',
            count: 154,
            total: 154,
            detail: 'The convention is still the platform default, never set for this brand.',
            examples: [],
            source: { kind: 'x', ref: null, since: null, until: null },
          },
          {
            id: 'stale_ads',
            status: 'warn',
            count: 18,
            total: 88,
            detail: '18 of 88 active ads have run longer than 30 days.',
            examples: [
              {
                level: 'ad',
                id: 'a1',
                name: 'ultrenagos',
                code: 'running_too_long',
                detail: 'Active for 61 days.',
                ageDays: 61,
                spendShare: null,
              },
            ],
            source: { kind: 'x', ref: null, since: null, until: null },
          },
        ],
      },
    };
    render(<HealthTile ctx={ctx} tile={tile} />);
    fireEvent.click(screen.getByTestId('home-tile-health-open'));
    const failing = await screen.findByTestId('home-health-group-fail');
    expect(failing.textContent).toContain('18 of 88 active ads');
    expect(within(failing).getByTestId('home-health-examples').textContent).toContain('ultrenagos');
    const unknown = screen.getByTestId('home-health-group-unreadable');
    expect(unknown.textContent).toContain('never set for this brand');
  });

  it('without the read the two checks say they are not readable yet, never an error', async () => {
    reads = SUSPENDED;
    hygiene = { status: 'unavailable' };
    render(<HealthTile ctx={ctx} tile={tile} />);
    expect(screen.getByTestId('home-tile-health').getAttribute('data-module-state')).toBe('ready');
    fireEvent.click(screen.getByTestId('home-tile-health-open'));
    const unknown = await screen.findByTestId('home-health-group-unreadable');
    expect(unknown.textContent).toContain('not readable yet');
  });
});

describe('Account check dot draft', () => {
  it('keeps unknown checks separate from the readable headline and exposes their evidence', async () => {
    reads = SUSPENDED;
    hygiene = { status: 'unavailable' };
    render(
      <HomePresentationContext.Provider value="dots">
        <HealthTile ctx={ctx} tile={tile} />
      </HomePresentationContext.Provider>,
    );
    expect(screen.getByTestId('home-tile-health-headline').getAttribute('data-total')).toBe('7');
    const unknown = document.querySelector('[data-home-dot-tone="unknown"]') as HTMLElement;
    expect(unknown).toBeTruthy();
    await act(async () => {
      fireEvent.click(unknown);
    });
    expect(screen.getByRole('status').textContent).toContain('Not read');
  });
});
