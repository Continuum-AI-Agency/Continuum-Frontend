// DOM spec: run with the shared happy-dom setup, e.g.
//   bun test --preload ./bun-test-setup.ts <this file>
// (mirrors AdminUserList.test.tsx / OrganicWorkspaceTabs.test.tsx; the focused
// agent-validate runner does not apply this preload, so run it in the batch).
import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { render as renderWithI18n } from '@/i18n/__tests__/render';

const render = (ui: ReactElement) =>
  renderWithI18n(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    ),
  });

// Mutable route + navigation spy, controlled per test.
let pathnameState = '/scale';
let activeBrandIdState = '';
const pushMock = mock((_href: string) => {});

mock.module('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    prefetch: () => {},
    replace: () => {},
    back: () => {},
    forward: () => {},
    refresh: () => {},
  }),
  usePathname: () => pathnameState,
  useSearchParams: () => new URLSearchParams(),
}));

mock.module('./CommandPaletteProvider', () => ({
  useCommandPalette: () => ({ open: true, setOpen: () => {} }),
}));

mock.module('@/components/providers/ActiveBrandProvider', () => ({
  useActiveBrandContext: () => ({
    user: null,
    brandSummaries: [],
    permissions: [],
    activeBrandId: activeBrandIdState,
    selectBrand: async () => ({}),
    updateBrandName: () => {},
    isSwitching: false,
    switchingToBrandId: null,
  }),
}));

mock.module('@/lib/brands/brand-switcher-utils', () => ({
  isAdminUser: () => false,
}));

// Stub the cmdk/Radix command primitives so happy-dom renders plain elements
// (the real CommandDialog mounts a portal + focus trap we do not need here).
mock.module('@/components/ui/command', () => ({
  CommandDialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  CommandInput: (props: any) => <input {...props} />,
  CommandList: ({ children }: any) => <div>{children}</div>,
  CommandEmpty: ({ children }: any) => <div>{children}</div>,
  CommandGroup: ({ heading, children }: any) => (
    <div data-testid="command-group">
      <div>{heading}</div>
      {children}
    </div>
  ),
  CommandItem: ({ children, onSelect }: any) => (
    <button type="button" onClick={onSelect}>
      {children}
    </button>
  ),
  CommandSeparator: () => <hr />,
  CommandShortcut: ({ children }: any) => <span>{children}</span>,
}));

mock.module('motion/react', () => ({
  motion: new Proxy(
    {},
    {
      get:
        () =>
        ({ children }: any) => <>{children}</>,
    },
  ),
}));

import { brandStorageKeyRecentPages } from '@/lib/storage-keys';
import { CommandPalette } from './CommandPalette';
import { LiveNavProvider } from './LiveNavProvider';

function buttonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const match = Array.from(root.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === text,
  );
  if (!match) throw new Error(`No command item labeled "${text}"`);
  return match as HTMLButtonElement;
}

describe('CommandPalette contextual suggestions', () => {
  beforeEach(() => {
    pushMock.mockReset();
    pathnameState = '/scale';
  });

  afterEach(() => {
    cleanup();
  });

  it('surfaces the Scale action set on the Scale page', () => {
    pathnameState = '/scale';
    const { container } = render(<CommandPalette />);

    expect(container.textContent).toContain('Suggested for this page');
    expect(container.textContent).toContain('Ask in Chat');
    expect(container.textContent).toContain('Analyze ROAS drop');
    expect(container.textContent).toContain('Optimize campaigns');
  });

  it('surfaces the Organic action set on the Organic page', () => {
    pathnameState = '/organic';
    const { container } = render(<CommandPalette />);

    expect(container.textContent).toContain('Suggested for this page');
    expect(container.textContent).toContain('Create reel plan');
    // One chat for paid and organic: the Organic page asks it too.
    expect(container.textContent).toContain('Ask in Chat');
    expect(container.textContent).not.toContain('Organic Agent');
  });

  it("navigates to a suggestion's deep link when selected", async () => {
    pathnameState = '/scale';
    const { container } = render(<CommandPalette />);

    await act(async () => {
      fireEvent.click(buttonByText(container, 'Ask in Chat'));
    });

    expect(pushMock).toHaveBeenCalledWith('/chat');
  });

  it('omits the suggestions group on a route with no curated actions', () => {
    pathnameState = '/nowhere';
    const { container } = render(<CommandPalette />);

    expect(container.textContent).not.toContain('Suggested for this page');
    // Baseline groups still render so the palette is never empty.
    expect(container.textContent).toContain('Navigation');
  });

  it('offers every tool once, Goals (in no menu section) included', () => {
    pathnameState = '/nowhere';
    const { container } = render(<CommandPalette />);
    const labels = Array.from(container.querySelectorAll('button')).map((button) =>
      button.textContent?.trim(),
    );
    // Optimizer sits in two menu sections (Paid and Execute) but is one entry here.
    expect(labels.filter((label) => label === 'Optimizer')).toHaveLength(1);
    expect(labels).toContain('Goals');
    expect(labels).toContain('Library');
  });

  it('hides Automations from production non-admin users without hiding it in preview', () => {
    const production = render(<CommandPalette automationEnvironment="production" />);
    expect(production.container.textContent).not.toContain('Automations');
    production.unmount();

    const preview = render(<CommandPalette automationEnvironment="preview" />);
    expect(preview.container.textContent).toContain('Automations');
  });
});

// Owner decision M11 a: the old Inicio is not in the menu, but ⌘K opens it through 7 February 2027
// (Mexico City) for a brand whose home is Live. Its last second there is 2027-02-08 05:59:59 UTC.
describe('CommandPalette «Inicio anterior»', () => {
  const LAST_SECOND = new Date('2027-02-08T05:59:59Z');
  const FIRST_SECOND_AFTER = new Date('2027-02-08T06:00:00Z');

  async function renderPalette(hasLive: boolean) {
    const view = render(
      <LiveNavProvider brandId="brand-1" liveAccess={Promise.resolve(hasLive)}>
        <CommandPalette />
      </LiveNavProvider>,
    );
    // The provider settles the Backend's Live answer after mount.
    await act(async () => {
      await Promise.resolve();
    });
    return view;
  }

  beforeEach(() => {
    pushMock.mockReset();
    pathnameState = '/dashboard';
    activeBrandIdState = '';
  });

  afterEach(() => {
    cleanup();
    setSystemTime();
    window.localStorage.clear();
  });

  it('offers it, with its last day, on the last second of 7 February in Mexico City', async () => {
    setSystemTime(LAST_SECOND);
    const { container } = await renderPalette(true);

    const entry = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.startsWith('Previous Home'),
    );
    expect(entry?.textContent).toBe('Previous Homeuntil Feb 7');
    await act(async () => {
      fireEvent.click(entry as HTMLButtonElement);
    });
    expect(pushMock).toHaveBeenCalledWith('/dashboard/classic');
  });

  it('puts it right after Live in the Navigation group', async () => {
    setSystemTime(LAST_SECOND);
    const { container } = await renderPalette(true);
    const labels = Array.from(container.querySelectorAll('button')).map((b) => b.textContent);
    const live = labels.indexOf('Live');
    expect(live).toBeGreaterThanOrEqual(0);
    expect(labels[live + 1]).toBe('Previous Homeuntil Feb 7');
    expect(labels[live + 2]).toBe('Chat');
  });

  it('is gone from midnight of 8 February in Mexico City', async () => {
    setSystemTime(FIRST_SECOND_AFTER);
    const { container } = await renderPalette(true);
    expect(container.textContent).toContain('Live');
    expect(container.textContent).not.toContain('Previous Home');
  });

  it('is not offered to a brand without Live, whose home is the old Inicio already', async () => {
    setSystemTime(LAST_SECOND);
    const { container } = await renderPalette(false);
    expect(container.textContent).toContain('Home');
    expect(container.textContent).not.toContain('Previous Home');
  });

  it('drops a recent visit to it once it is gone, and keeps it until then', async () => {
    activeBrandIdState = 'brand-1';
    window.localStorage.setItem(
      brandStorageKeyRecentPages('brand-1'),
      JSON.stringify([
        { href: '/dashboard/classic', label: 'Previous Home' },
        { href: '/library', label: 'Library' },
      ]),
    );

    setSystemTime(LAST_SECOND);
    const before = await renderPalette(true);
    expect(before.container.textContent).toContain('↩Previous Home');
    before.unmount();

    setSystemTime(FIRST_SECOND_AFTER);
    const after = await renderPalette(true);
    expect(after.container.textContent).toContain('↩Library');
    expect(after.container.textContent).not.toContain('Previous Home');
  });
});
