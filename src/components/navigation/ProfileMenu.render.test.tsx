// The profile menu on the rail's avatar: the mockup's rows (name, Novedades, Idioma, Agencia, Plan y
// créditos, Vista, Salir), the light/dark switch on the name row, Plan y créditos opening the plan and
// credits breakdown the rail's widget used to preview, named as that widget was, and Vista choosing
// Live's agency or client view (it used to sit beside Live's Chat button).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { SidebarBillingView } from '@/lib/billing/sidebarBilling';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));

const navigation = (await import('../../../messages/navigation/en.json')).default as Record<
  string,
  string
>;
const common = (await import('../../../messages/common/en.json')).default;

let ProfileMenuView: typeof import('./ProfileMenu').ProfileMenuView;
beforeAll(async () => {
  ({ ProfileMenuView } = await import('./ProfileMenu'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const METERED: SidebarBillingView = {
  kind: 'metered',
  href: '/settings/billing',
  planLabel: 'Demo plan',
  remainingCredits: 1_000,
  includedRemainingCredits: 1_000,
  includedCredits: 1_000,
  rolloverCredits: 0,
  purchasedCredits: 0,
  periodEnd: null,
  autoBilling: { on: false },
  low: false,
  exhausted: false,
};

function Menu({
  onToggleTheme = () => {},
  onBilling = () => {},
  onAudience = (_audience: 'agency' | 'client') => {},
}) {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ navigation, common }}>
      <ProfileMenuView
        trigger={<button type="button">avatar</button>}
        name="Sam"
        newsUnread
        locale="en"
        onLocale={() => {}}
        onNews={() => {}}
        onAgency={() => {}}
        billing={METERED}
        onBilling={onBilling}
        audience="agency"
        onAudience={onAudience}
        onSignOut={() => {}}
        appearance="light"
        onToggleTheme={onToggleTheme}
        defaultOpen
      />
    </NextIntlClientProvider>
  );
}

describe('ProfileMenuView', () => {
  it('on a phone opens above its avatar, inside the drawer; elsewhere beside the sidebar', async () => {
    // The phone's sidebar is a 293 px drawer with the avatar at its foot: opened to its right the
    // 234 px menu had no room, landed off screen (x -234, below the fold) and Agencia could not
    // be pressed (live:browser:bench, v2-mobile-390-dark).
    const realMatchMedia = window.matchMedia;
    const sideAt = async (width: number) => {
      window.matchMedia = ((query: string) => {
        const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
        return {
          matches: max ? width <= Number(max[1]) : false,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        } as MediaQueryList;
      }) as typeof window.matchMedia;
      render(<Menu />);
      const menu = await screen.findByTestId('profile-menu');
      const side = menu.getAttribute('data-side');
      cleanup();
      return side;
    };
    try {
      expect(await sideAt(390)).toBe('top');
      expect(await sideAt(1440)).toBe('right');
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  it('holds the mockup rows, in order', async () => {
    render(<Menu />);
    const menu = await screen.findByTestId('profile-menu');
    const rows = [...menu.querySelectorAll('[role="menuitem"]')]
      .filter((row) => row.getAttribute('data-testid') !== 'profile-theme-toggle')
      .map((row) => row.textContent?.trim());
    expect(rows).toEqual([
      navigation.profile_whats_new,
      `${navigation.profile_language}English`,
      navigation.profile_agency,
      navigation.profile_billing,
      `${navigation.profile_view}${navigation.profile_view_agency}`,
      navigation.profile_sign_out,
    ]);
    expect(screen.getByTestId('profile-menu-name').textContent).toContain('Sam');
  });

  it('switches the theme from the name row, keeping the menu open', async () => {
    let toggled = 0;
    render(<Menu onToggleTheme={() => toggled++} />);
    const toggle = await screen.findByTestId('profile-theme-toggle');
    expect(toggle.getAttribute('aria-label')).toBe(navigation.switch_to_dark_mode_82de2f8);
    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(toggled).toBe(1);
    expect(screen.getByTestId('profile-menu')).toBeTruthy();
  });

  it('names Plan y créditos as the widget did and opens the breakdown', async () => {
    let opened = 0;
    render(<Menu onBilling={() => opened++} />);
    const row = await screen.findByTestId('profile-billing');
    expect(row.getAttribute('aria-label')).toContain('Demo plan');
    expect(row.getAttribute('data-kind')).toBe('metered');
    await act(async () => {
      fireEvent.click(row);
    });
    const card = await screen.findByTestId('profile-billing-card');
    expect(card.textContent).toContain('Demo plan');
    await act(async () => {
      fireEvent.click(screen.getByTestId('profile-billing-open'));
    });
    expect(opened).toBe(1);
  });

  it('chooses the agency or client view under Plan y créditos', async () => {
    const chosen: string[] = [];
    render(<Menu onAudience={(next) => chosen.push(next)} />);
    const row = await screen.findByTestId('profile-view');
    expect(row.textContent).toContain(navigation.profile_view_agency);
    await act(async () => {
      fireEvent.click(row);
    });
    await act(async () => {
      fireEvent.click(await screen.findByTestId('profile-view-client'));
    });
    expect(chosen).toEqual(['client']);
  });
});
