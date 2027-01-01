// The app sidebar opens and closes only on an explicit choice (owner, 2026-12-31): hovering the
// rail no longer widens the whole panel (a group's own panel opens on hover instead), ⌘B toggles
// it, and each person's choice is remembered in localStorage. The page makes room for the open
// menu and nothing else (PP-DT-H-sidebar-hover-pushes-page). An active row paints: Base UI writes
// a true `active` state as `data-active=""`, which `data-[active=true]` never matched.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

import { Sidebar, SidebarMenuButton, SidebarMenuSubButton, SidebarProvider } from './sidebar';

const KEY = 'continuum:test-sidebar';
// Motion animates --app-sidebar-width on a toggle and checks `instanceof NodeList`, which the
// test DOM keeps on window only.
(globalThis as { NodeList?: unknown }).NodeList ??= window.NodeList;

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.removeItem(KEY);
  document.documentElement.style.removeProperty('--app-sidebar-width');
});

function renderShell(defaultOpen: boolean, storageKey?: string) {
  const view = render(
    <SidebarProvider defaultOpen={defaultOpen} storageKey={storageKey}>
      <Sidebar collapsible="icon">
        <nav>Home</nav>
      </Sidebar>
      <main>page</main>
    </SidebarProvider>,
  );
  const group = view.container.querySelector('[data-side]');
  const panel = view.container.querySelector('[data-sidebar="sidebar"]')?.parentElement;
  const spacer = group?.firstElementChild;
  if (!(group instanceof HTMLElement) || !(panel instanceof HTMLElement)) {
    throw new Error('the sidebar did not render its group and panel');
  }
  if (!(spacer instanceof HTMLElement)) throw new Error('the sidebar rendered no spacer');
  return { group, panel, spacer };
}

const reservedWidth = () => document.documentElement.style.getPropertyValue('--app-sidebar-width');
const pressCommandB = () =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true }));
  });

describe('the app sidebar', () => {
  it('stays closed while the pointer rests on it', async () => {
    const { group, panel, spacer } = renderShell(false);
    const before = reservedWidth();
    expect(before).toBe('var(--shell-sidebar-w-icon)');

    const matches = panel.matches.bind(panel);
    panel.matches = (selector: string) => selector === ':hover' || matches(selector);
    fireEvent.mouseEnter(panel);
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(group.getAttribute('data-state')).toBe('collapsed');
    expect(reservedWidth()).toBe(before);
    expect(spacer.className).toContain('w-[var(--app-sidebar-width,var(--sidebar-width-icon))]');
  });

  it('makes room for the menu when it is open', () => {
    const { group } = renderShell(true);
    expect(group.getAttribute('data-state')).toBe('expanded');
    expect(group.getAttribute('data-pinned')).toBe('expanded');
    expect(reservedWidth()).toBe('var(--shell-sidebar-w)');
  });

  it('toggles with ⌘B', () => {
    const { group } = renderShell(false);
    pressCommandB();
    expect(group.getAttribute('data-state')).toBe('expanded');
    pressCommandB();
    expect(group.getAttribute('data-state')).toBe('collapsed');
  });

  it('remembers each choice and restores it on the next visit', async () => {
    const first = renderShell(false, KEY);
    pressCommandB();
    expect(first.group.getAttribute('data-state')).toBe('expanded');
    expect(window.localStorage.getItem(KEY)).toBe('open');
    cleanup();

    const second = renderShell(false, KEY);
    await waitFor(() => expect(second.group.getAttribute('data-state')).toBe('expanded'));
    pressCommandB();
    expect(window.localStorage.getItem(KEY)).toBe('closed');
  });

  it('starts closed with nothing remembered, or with storage that cannot be read', async () => {
    window.localStorage.setItem(KEY, 'garbage');
    const { group } = renderShell(false, KEY);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(group.getAttribute('data-state')).toBe('collapsed');
  });
});

describe('an active sidebar row', () => {
  it('carries the attribute its active classes target', () => {
    const view = render(
      <SidebarProvider>
        <SidebarMenuButton isActive>Live</SidebarMenuButton>
        <SidebarMenuButton>Chat</SidebarMenuButton>
        <SidebarMenuSubButton isActive>Metas</SidebarMenuSubButton>
      </SidebarProvider>,
    );
    const [live, chat] = view.container.querySelectorAll('[data-sidebar="menu-button"]');
    const goals = view.container.querySelector('[data-sidebar="menu-sub-button"]');
    expect(live?.hasAttribute('data-active')).toBe(true);
    expect(live?.className).toContain('data-active:bg-sidebar-accent');
    expect(live?.className).not.toContain('data-[active=true]');
    expect(chat?.hasAttribute('data-active')).toBe(false);
    expect(goals?.hasAttribute('data-active')).toBe(true);
    expect(goals?.className).toContain('data-active:bg-sidebar-accent');
  });
});
