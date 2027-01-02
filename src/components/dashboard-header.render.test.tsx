// Bar 1 on a phone (navigation v2, mockups 04/09/11): the menu button is ☰, the one that opens the
// drawer, and the bell leaves the bar when Live's «…» carries it. Invented data.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { SidebarProvider } from '@/components/ui/sidebar';
import { englishMessages } from '@/i18n/__tests__/render';

mock.module('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  usePathname: () => '/dashboard',
}));

const { AppTopBar } = await import('./dashboard-header');

function Page() {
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
      </SidebarProvider>
    </NextIntlClientProvider>
  );
}

afterEach(cleanup);

describe('the app’s top bar', () => {
  it('opens the drawer from ☰, not the panel glyph', () => {
    render(<Page />);
    const trigger = document.querySelector('[data-sidebar="trigger"]') as HTMLElement;
    expect(trigger.querySelector('.icon-menu')).not.toBeNull();
    expect(trigger.querySelector('.icon-panel-left')).toBeNull();
  });

  it('lets the bell leave a phone’s bar when a menu there carries it', () => {
    render(<Page />);
    const slot = screen.getByTestId('bell').parentElement as HTMLElement;
    expect(slot.getAttribute('data-testid')).toBe('app-top-bar-bell');
    expect(slot.className).toContain('max-sm:group-has-[[data-bell-in-menu]]/app-header:hidden');
  });
});
