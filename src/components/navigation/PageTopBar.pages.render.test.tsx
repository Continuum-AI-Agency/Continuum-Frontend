// The pages that used to stack a title row (and a tab strip) under the app header now keep one
// bar (owner, 2027-01-01): their sections and actions sit in the app header, between the brand and
// the bell, and no visible title row is left in the page. Forge, Brand Spy, Goals and a Settings
// section stand in for the rest; every one of them draws through PageTopBar.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { englishMessages } from '@/i18n/__tests__/render';

mock.module('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/forge',
}));

// Forge's panels and Brand Spy's tab bodies are their own tests' business: here they only mark
// which one is open.
mock.module('@/lib/library/renderApprovals', () => ({
  fetchRenderApprovals: async () => [],
  decideRenderApproval: async () => {
    throw new Error('not used here');
  },
}));
mock.module('@/components/forge/ForgeWorkbench', () => ({
  ForgeWorkbench: () => <div>Templates panel</div>,
}));
mock.module('@/components/forge/RenderRequestsGrid', () => ({
  RenderRequestsGrid: () => <div>Render panel</div>,
}));
mock.module('@/components/forge/RenderJobsGrid', () => ({
  RenderJobsGrid: () => <div>Ledger panel</div>,
}));
mock.module('@/app/[locale]/(post-auth)/settings/actions', () => ({
  updateBrandMetaWritesAllowedAction: async () => undefined,
}));
mock.module('@/components/competitors/InspirationBrowser', () => ({
  InspirationBrowser: () => <div>Inspiration panel</div>,
}));
mock.module('@/components/competitor-spy/BoardsPanel', () => ({
  BoardsPanel: () => <div>Boards panel</div>,
}));
mock.module('@/components/competitor-spy/CompetitorsTab', () => ({
  CompetitorsTab: () => <div>Competitors panel</div>,
}));
mock.module('@/components/competitor-spy/CompetitorSearchPalette', () => ({
  CompetitorSearchPalette: ({ open }: { open: boolean }) =>
    open ? <div>Search palette</div> : null,
}));
mock.module('@/components/competitor-spy/report/CompetitiveReportView', () => ({
  CompetitiveReportView: () => <div>Report panel</div>,
}));
mock.module('@/components/competitor-spy/report/useCompetitorScan', () => ({
  useCompetitorScan: () => ({}),
}));

const { AppTopBar } = await import('@/components/dashboard-header');
const { ForgeTabs } = await import('@/components/forge/ForgeTabs');
const { CompetitorSpyClient } = await import('@/components/competitor-spy/CompetitorSpyClient');
const { GoalsIndex } = await import('@/components/goals/GoalsIndex');
const { SettingsPageHeader } = await import('@/components/settings/shell/SettingsPageHeader');
const { SettingsNavContext } = await import('@/components/settings/shell/SettingsNavContext');

const BRAND = '22222222-2222-4222-8222-222222222222';

function InHeader({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={englishMessages}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ToastProvider>
          <SidebarProvider>
            <AppTopBar
              brand={<span data-testid="brand">Demo brand</span>}
              bell={
                <button type="button" data-testid="bell">
                  bell
                </button>
              }
            />
            <main data-testid="page">{children}</main>
          </SidebarProvider>
        </ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const before = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const header = () => screen.getByTestId('app-top-bar');
const page = () => screen.getByTestId('page');
/** Headings a sighted person sees in the page: anything but the visually hidden h1. */
const visibleHeadings = () =>
  within(page())
    .queryAllByRole('heading', { level: 1 })
    .filter((heading) => !heading.classList.contains('sr-only'));

afterEach(cleanup);

describe('Forge — one bar', () => {
  it('moves the three tabs and the Meta switch into the app header', async () => {
    render(
      <InHeader>
        <ForgeTabs brandId={BRAND} metaWritesAllowed={false} metaWritesEditable />
      </InHeader>,
    );
    const tabs = await within(header()).findByRole('tablist', { name: 'Forge' });
    // The ledger carries the approvals' state after its name (here still being checked).
    const names = within(tabs)
      .getAllByRole('tab')
      .map((tab) => tab.textContent?.trim() ?? '');
    expect(names.slice(0, 2)).toEqual(['Templates', 'Render']);
    expect(names[2]).toStartWith('Render ledger');
    expect(within(page()).queryByRole('tablist')).toBeNull();
    const meta = within(header()).getByRole('switch', {
      name: 'Allow real Meta writes for this brand',
    });
    expect(before(tabs, meta)).toBe(true);
    expect(before(meta, screen.getByTestId('bell'))).toBe(true);
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Render' }));
    expect(await screen.findByText('Render panel')).toBeTruthy();
  });
});

describe('Brand Spy — one bar', () => {
  it('moves its sections and the search into the app header, with no title row left', async () => {
    render(
      <InHeader>
        <CompetitorSpyClient brandId={BRAND} />
      </InHeader>,
    );
    const tabs = await within(header()).findByRole('tablist', { name: 'Competitor spy sections' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Inspiration', 'Report', 'Boards', 'Competitors']);
    expect(within(page()).queryByRole('tablist')).toBeNull();
    expect(visibleHeadings()).toEqual([]);
    expect(within(page()).getByRole('heading', { level: 1, name: 'Brand Spy' })).toBeTruthy();
    fireEvent.click(within(header()).getByRole('button', { name: /Search/ }));
    expect(screen.getByText('Search palette')).toBeTruthy();
  });
});

describe('Goals — one bar', () => {
  it('shows the name and the create action in the app header, not as a title row', async () => {
    render(
      <InHeader>
        <GoalsIndex brandId={BRAND} brandName="Demo brand" goals={[]} />
      </InHeader>,
    );
    const bar = await within(header()).findByTestId('goals-topbar');
    expect(within(bar).getByTestId('goals-topbar-title').textContent).toBe('Goals');
    expect(within(bar).getByRole('button', { name: 'Create campaign Goal' })).toBeTruthy();
    expect(visibleHeadings()).toEqual([]);
    expect(within(page()).getByRole('heading', { level: 1, name: 'Goals' })).toBeTruthy();
    expect(within(page()).queryByText(/for Demo brand/)).toBeNull();
  });
});

describe('Settings — one bar', () => {
  it('puts the section name and its action in the app header, and the nav opener when folded', async () => {
    const opened: true[] = [];
    render(
      <InHeader>
        <SettingsNavContext.Provider
          value={{ narrow: true, openNav: () => opened.push(true), navLabel: 'Settings sections' }}
        >
          <SettingsPageHeader
            title="Members"
            description="Who can open this brand."
            action={<button type="button">Invite</button>}
          />
        </SettingsNavContext.Provider>
      </InHeader>,
    );
    const bar = await within(header()).findByTestId('settings-topbar');
    const opener = within(bar).getByRole('button', { name: 'Settings sections' });
    const name = within(bar).getByTestId('settings-topbar-title');
    const invite = within(bar).getByRole('button', { name: 'Invite' });
    expect(name.textContent).toBe('Members');
    expect(before(opener, name)).toBe(true);
    expect(before(name, invite)).toBe(true);
    fireEvent.click(opener);
    expect(opened).toHaveLength(1);
    expect(visibleHeadings()).toEqual([]);
    expect(within(page()).getByRole('heading', { level: 1, name: 'Members' })).toBeTruthy();
    expect(within(page()).getByText('Who can open this brand.')).toBeTruthy();
  });
});
