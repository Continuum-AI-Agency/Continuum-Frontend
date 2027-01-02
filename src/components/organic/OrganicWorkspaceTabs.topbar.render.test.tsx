// The Organic page has one top bar (owner, 2027-01-01): the app header carries the brand, the
// page's sections, the studio's pane switch and the bell, as Live's does. There is no second
// row with an «Orgánico» title under it. On a phone the sections become one picker and the pane
// switch moves into «…», so nothing scrolls sideways.

import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { englishMessages } from '@/i18n/__tests__/render';
import { studioShellMessages } from './workspace/studioShellMessages';

let searchParamState = '';
mock.module('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(searchParamState),
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  usePathname: () => '/organic',
}));

type Surface = 'canvas' | 'planner' | 'chat';
const WorkspaceContext = createContext<unknown>(null);
mock.module('@/components/organic/CreativeWorkspaceContext', () => ({
  CreativeWorkspaceProvider({ children }: { brandId: string; children: ReactNode }) {
    const [surface, setSurface] = useState<Surface>('planner');
    return (
      <WorkspaceContext.Provider
        value={{
          surface,
          bindSession: () => {},
          bindRoom: () => {},
          flush: async () => true,
          focus: setSurface,
        }}
      >
        {children}
      </WorkspaceContext.Provider>
    );
  },
  useCreativeWorkspace: () => useContext(WorkspaceContext),
}));
mock.module('@/components/organic/hooks/useGenerationJobsRealtime', () => ({
  useGenerationJobsRealtime: () => undefined,
}));
mock.module('@/components/organic/workspace/OrganicCanvasSurface', () => ({
  OrganicCanvasSurface: () => <div>Canvas Surface</div>,
  preloadStudioCanvas: async () => undefined,
}));

const { AppTopBar } = await import('@/components/dashboard-header');
const { OrganicWorkspaceTabs } = await import('./OrganicWorkspaceTabs');

const messages = {
  ...englishMessages,
  organic: { ...englishMessages.organic, studioShell: studioShellMessages.en },
};
const organic = messages.organic as unknown as Record<string, string>;
const SECTIONS = ['Studio', 'Metrics', 'Explore', 'Review', 'Styles', 'Rules'];

function Page() {
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={messages}
      onError={(error) => {
        throw error;
      }}
    >
      <QueryClientProvider client={new QueryClient()}>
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
            <main>
              <OrganicWorkspaceTabs
                brandId="brand-1"
                plannerSlot={<div>Planner Slot</div>}
                metricsSlot={<div>Metrics Slot</div>}
                exploreSlot={<div>Explore Slot</div>}
                reviewSlot={<div>Review Slot</div>}
                stylesSlot={<div>Styles Slot</div>}
                rulesSlot={<div>Rules Slot</div>}
                agentSlot={<div>Chat Slot</div>}
                initialStudioLayout={{ panes: ['chat', 'canvas', 'planner'], expanded: null }}
              />
            </main>
          </SidebarProvider>
        </ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const before = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const isShown = (text: string) => {
  const element = screen.queryByText(text);
  return element !== null && element.closest('[hidden]') === null;
};

const realReplaceState = window.history.replaceState.bind(window.history);
const realMatchMedia = window.matchMedia;
const widthMatchMedia = (width: number) =>
  ((query: string) => {
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    return {
      matches: (max ? width <= Number(max[1]) : true) && (min ? width >= Number(min[1]) : true),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof window.matchMedia;
const phoneMatchMedia = widthMatchMedia(390);
const tabletMatchMedia = widthMatchMedia(800);

beforeEach(() => {
  searchParamState = '';
  realReplaceState(null, '', '/organic');
  window.history.replaceState = ((state: unknown, unused: string, url: string) => {
    realReplaceState(state, unused, url);
    searchParamState = window.location.search.slice(1);
  }) as typeof window.history.replaceState;
});

afterEach(() => {
  window.history.replaceState = realReplaceState;
  window.matchMedia = realMatchMedia;
  cleanup();
});

describe('Organic top bar — one bar on a wide screen', () => {
  it('draws no second row and no «Organic» title under the app header', async () => {
    render(<Page />);
    const bar = await screen.findByTestId('organic-topbar');
    expect(bar.closest('[data-testid="app-top-bar"]')).not.toBeNull();
    expect(screen.queryByRole('heading', { name: organic.organic_89b8cb6 })).toBeNull();
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });

  it('carries brand, the sections, the pane switch and the bell, in that order', async () => {
    render(<Page />);
    const header = screen.getByTestId('app-top-bar');
    const sections = await within(header).findByRole('navigation', {
      name: organic.organic_workspace_d0b8421,
    });
    const names = within(sections)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names).toEqual(SECTIONS);
    const panes = within(header).getByRole('group', { name: 'Studio panes' });
    expect(within(panes).getByTitle('Hide Chat')).toBeTruthy();
    expect(within(panes).getByTitle('Hide Canvas')).toBeTruthy();
    expect(within(panes).getByTitle('Hide Planner')).toBeTruthy();
    const brand = screen.getByTestId('brand');
    const bell = screen.getByTestId('bell');
    expect(before(brand, sections)).toBe(true);
    expect(before(sections, panes)).toBe(true);
    expect(before(panes, bell)).toBe(true);
  });

  it('switches sections from the bar, and offers the pane switch only in the studio', async () => {
    render(<Page />);
    const header = screen.getByTestId('app-top-bar');
    await within(header).findByRole('navigation', { name: organic.organic_workspace_d0b8421 });
    fireEvent.click(within(header).getByRole('button', { name: 'Metrics' }));
    expect(isShown('Metrics Slot')).toBe(true);
    expect(within(header).queryByRole('group', { name: 'Studio panes' })).toBeNull();
    expect(
      within(header).getByRole('button', { name: 'Metrics' }).getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(within(header).getByRole('button', { name: 'Studio' }));
    expect(within(header).getByRole('group', { name: 'Studio panes' })).toBeTruthy();
  });
});

describe('Organic top bar — a tablet, where the studio shows one pane at a time', () => {
  it('keeps the pane switch in the bar, as the switch between panes, with no row under it', async () => {
    window.matchMedia = tabletMatchMedia;
    render(<Page />);
    const header = screen.getByTestId('app-top-bar');
    const panes = await within(header).findByRole('group', { name: 'Studio panes' });
    expect(screen.queryByRole('button', { name: 'Open chat' })).toBeNull();
    expect(isShown('Canvas Surface')).toBe(true);
    expect(isShown('Planner Slot')).toBe(false);
    fireEvent.click(within(panes).getByRole('button', { name: 'Planner' }));
    expect(isShown('Planner Slot')).toBe(true);
    expect(isShown('Canvas Surface')).toBe(false);
    expect(
      within(panes).getByRole('button', { name: 'Planner' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(within(panes).getByRole('button', { name: 'Canvas' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    fireEvent.click(within(panes).getByRole('button', { name: 'Chat' }));
    expect(within(panes).getByRole('button', { name: 'Chat' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });
});

describe('Organic top bar — a phone', () => {
  it('shows one section picker instead of the row, and switches from its menu', async () => {
    window.matchMedia = phoneMatchMedia;
    render(<Page />);
    const header = screen.getByTestId('app-top-bar');
    const picker = await within(header).findByTestId('organic-section-picker');
    expect(picker.textContent).toContain('Studio');
    expect(
      within(header).queryByRole('navigation', { name: organic.organic_workspace_d0b8421 }),
    ).toBeNull();
    await act(async () => {
      fireEvent.click(picker);
    });
    const menu = await screen.findByTestId('organic-section-menu');
    const rows = within(menu).getAllByRole('menuitemradio');
    expect(rows.map((row) => row.textContent)).toEqual(SECTIONS);
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Metrics' }));
    });
    await waitFor(() => expect(isShown('Metrics Slot')).toBe(true));
    expect(within(header).getByTestId('organic-section-picker').textContent).toContain('Metrics');
  });

  it('moves the pane switch into «…» and drops the studio’s own row under the bar', async () => {
    window.matchMedia = phoneMatchMedia;
    render(<Page />);
    const header = screen.getByTestId('app-top-bar');
    await within(header).findByTestId('organic-section-picker');
    expect(within(header).queryByRole('group', { name: 'Studio panes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open chat' })).toBeNull();
    const more = within(header).getByRole('button', { name: organic.workspaceMore });
    await act(async () => {
      fireEvent.click(more);
    });
    const menu = await screen.findByTestId('organic-topbar-menu-panel');
    const rows = within(menu)
      .getAllByRole('menuitem')
      .map((row) => row.textContent);
    expect(rows).toEqual(['Chat', 'Canvas', 'Planner']);
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Planner' }));
    });
    expect(isShown('Planner Slot')).toBe(true);
    expect(isShown('Canvas Surface')).toBe(false);
  });

  it('has no «…» outside the studio, where there is nothing to put in it', async () => {
    window.matchMedia = phoneMatchMedia;
    searchParamState = 'tab=metrics';
    render(<Page />);
    const header = screen.getByTestId('app-top-bar');
    await within(header).findByTestId('organic-section-picker');
    expect(within(header).queryByRole('button', { name: organic.workspaceMore })).toBeNull();
  });
});
