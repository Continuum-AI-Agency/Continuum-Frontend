// A page's one top bar (owner, 2027-01-01): drawn inside the app header between the brand and
// the bell, it carries the page's way back, its sections or its name, and its actions. On a
// phone the sections fold into one picker and the actions give way to the phone set and «…».
// Without an app header the bar stands as the page's own first row.

import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { SidebarProvider } from '@/components/ui/sidebar';
import { englishMessages } from '@/i18n/__tests__/render';

const pushed: string[] = [];
mock.module('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({
    push: (href: string) => pushed.push(href),
    replace: () => {},
    prefetch: () => {},
  }),
  usePathname: () => '/automations',
}));

const { AppTopBar } = await import('@/components/dashboard-header');
const { PageTopBar } = await import('./PageTopBar');

function InHeader({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={englishMessages}>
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
    </NextIntlClientProvider>
  );
}

const before = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

const realMatchMedia = window.matchMedia;
const phoneMatchMedia = ((query: string) => {
  const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
  const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
  return {
    matches: (max ? 390 <= Number(max[1]) : true) && (min ? 390 >= Number(min[1]) : true),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as MediaQueryList;
}) as typeof window.matchMedia;

beforeEach(() => {
  pushed.length = 0;
});

afterEach(() => {
  window.matchMedia = realMatchMedia;
  cleanup();
});

describe('PageTopBar — inside the app header', () => {
  it('puts the way back, the name and the actions between the brand and the bell', async () => {
    render(
      <InHeader>
        <h1 className="sr-only">Goals</h1>
        <PageTopBar
          testIdPrefix="goals"
          leading={<a href="/goals">Back</a>}
          title="Goals"
          titleAddon={<span>Active</span>}
          tools={<button type="button">New goal</button>}
        />
      </InHeader>,
    );
    const header = screen.getByTestId('app-top-bar');
    const bar = await within(header).findByTestId('goals-topbar');
    const back = within(bar).getByRole('link', { name: 'Back' });
    const title = within(bar).getByTestId('goals-topbar-title');
    const action = within(bar).getByRole('button', { name: 'New goal' });
    expect(title.textContent).toBe('Goals');
    expect(within(bar).getByText('Active')).toBeTruthy();
    expect(before(screen.getByTestId('brand'), back)).toBe(true);
    expect(before(back, title)).toBe(true);
    expect(before(title, action)).toBe(true);
    expect(before(action, screen.getByTestId('bell'))).toBe(true);
    // The name in the bar is a label: the page's h1 stays in its body, heard once.
    expect(screen.getAllByRole('heading', { name: 'Goals' })).toHaveLength(1);
    expect(within(screen.getByTestId('page')).queryByTestId('goals-topbar')).toBeNull();
  });

  it('draws panel sections as tabs and hands the choice back', async () => {
    const chosen: string[] = [];
    render(
      <InHeader>
        <PageTopBar
          semantics="tabs"
          label="Forge"
          sections={[
            { view: 'templates', label: 'Templates' },
            { view: 'render', label: 'Render' },
            { view: 'renders', label: 'Render ledger', badge: <span>3</span> },
          ]}
          active="templates"
          onSelect={(view) => chosen.push(view)}
        />
      </InHeader>,
    );
    const header = screen.getByTestId('app-top-bar');
    const tabs = await within(header).findByRole('tablist', { name: 'Forge' });
    const names = within(tabs)
      .getAllByRole('tab')
      .map((tab) => tab.textContent);
    expect(names).toEqual(['Templates', 'Render', 'Render ledger 3']);
    expect(within(tabs).getByRole('tab', { name: 'Templates' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Render' }));
    expect(chosen).toEqual(['render']);
  });

  it('draws page sections as links, the open one marked as the current page', async () => {
    render(
      <InHeader>
        <PageTopBar
          label="Automation sections"
          sections={[
            { view: 'workflows', label: 'Workflows', href: '/automations' },
            { view: 'watches', label: 'Ad watches', href: '/watches' },
          ]}
          active="workflows"
        />
      </InHeader>,
    );
    const header = screen.getByTestId('app-top-bar');
    const nav = await within(header).findByRole('navigation', { name: 'Automation sections' });
    const current = within(nav).getByRole('link', { name: 'Workflows' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(current.getAttribute('href')).toContain('/automations');
    expect(within(nav).getByRole('link', { name: 'Ad watches' }).getAttribute('aria-current')).toBe(
      null,
    );
  });
});

describe('PageTopBar — a phone', () => {
  it('folds the sections into one picker that navigates, and swaps the actions for the phone set', async () => {
    window.matchMedia = phoneMatchMedia;
    render(
      <InHeader>
        <PageTopBar
          testIdPrefix="automations"
          label="Automation sections"
          sections={[
            { view: 'workflows', label: 'Workflows', href: '/automations' },
            { view: 'watches', label: 'Ad watches', href: '/watches' },
          ]}
          active="workflows"
          tools={<button type="button">Wide action</button>}
          phoneTools={<button type="button">Phone action</button>}
          menuItems={
            <button type="button" role="menuitem">
              Hidden action
            </button>
          }
          moreLabel="More actions"
        />
      </InHeader>,
    );
    const header = screen.getByTestId('app-top-bar');
    const picker = await within(header).findByTestId('automations-section-picker');
    expect(picker.textContent).toContain('Workflows');
    expect(within(header).queryByRole('navigation')).toBeNull();
    expect(within(header).queryByRole('button', { name: 'Wide action' })).toBeNull();
    expect(within(header).getByRole('button', { name: 'Phone action' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(picker);
    });
    const menu = await screen.findByTestId('automations-section-menu');
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Ad watches' }));
    });
    expect(pushed).toEqual(['/watches']);
    await act(async () => {
      fireEvent.click(within(header).getByRole('button', { name: 'More actions' }));
    });
    const panel = await screen.findByTestId('automations-topbar-menu-panel');
    expect(within(panel).getByRole('menuitem', { name: 'Hidden action' })).toBeTruthy();
  });
});

describe('PageTopBar — no app header', () => {
  it('stands as the page’s own first row, so nothing it carries is lost', async () => {
    render(
      <main data-testid="page">
        <PageTopBar
          title="Admin"
          testIdPrefix="admin"
          tools={<a href="/admin/view-as">View as</a>}
        />
      </main>,
    );
    const bar = await screen.findByTestId('admin-topbar');
    expect(within(screen.getByTestId('page')).getByTestId('admin-topbar')).toBe(bar);
    expect(within(bar).getByRole('link', { name: 'View as' })).toBeTruthy();
  });
});
