import { afterEach, describe, expect, it } from 'bun:test';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../messages/navigation/en.json';
import es from '../../../messages/navigation/es.json';
import { LiveNavProvider } from './LiveNavProvider';
import { useNavigation } from './useNavigation';

afterEach(cleanup);

// The sidebar's first entry and the header pill, as the shell renders them from useNavigation.
function LandingProbe() {
  const { groups, labelForHref, hasLive } = useNavigation();
  const landing = groups[0].items[0];
  const Icon = landing.icon;
  return (
    <>
      <a href={landing.href} data-testid="landing">
        <Icon data-testid="landing-icon" />
        {landing.label}
      </a>
      <span data-testid="header">{labelForHref('/dashboard', '')}</span>
      <span data-testid="has-live">{String(hasLive)}</span>
    </>
  );
}

function renderNav(
  liveAccess: Promise<boolean>,
  { brandId = 'brand-a', locale = 'en' }: { brandId?: string; locale?: 'en' | 'es' } = {},
) {
  const messages = locale === 'en' ? en : es;
  const tree = (access: Promise<boolean>, brand: string) => (
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{ navigation: messages }}>
      <LiveNavProvider brandId={brand} liveAccess={access}>
        <LandingProbe />
      </LiveNavProvider>
    </NextIntlClientProvider>
  );
  const view = render(tree(liveAccess, brandId));
  return {
    ...view,
    rerenderWith: (access: Promise<boolean>, brand: string) => view.rerender(tree(access, brand)),
  };
}

const iconClass = () => screen.getByTestId('landing-icon').getAttribute('class') ?? '';

const hasLiveText = () => screen.getByTestId('has-live').textContent;

// Owner 2027-01-01: /dashboard is Live for every brand (Live, or its not-yet state), so the landing
// entry is Live with the radio whatever the gate answers. The provider still tracks the Backend's
// answer per brand, which the tools that need Live read.
describe('the landing entry is Live for every brand; the provider tracks the gate', () => {
  it('names /dashboard Live with the radio once the Backend says Live is on', async () => {
    renderNav(Promise.resolve(true));
    await waitFor(() => expect(hasLiveText()).toBe('true'));
    expect(screen.getByTestId('landing').textContent).toBe(en.navLive);
    expect(iconClass()).toContain('lucide-radio');
    expect(screen.getByTestId('landing').getAttribute('href')).toBe('/dashboard');
    expect(screen.getByTestId('header').textContent).toBe('Live');
  });

  it('still names it Live, never Inicio, for a brand the gate is closed to', async () => {
    const access = Promise.resolve(false);
    renderNav(access, { locale: 'es' });
    await act(async () => {
      await access;
    });
    expect(hasLiveText()).toBe('false');
    expect(screen.getByTestId('landing').textContent).toBe(es.navLive);
    expect(iconClass()).toContain('lucide-radio');
    expect(screen.getByTestId('header').textContent).toBe('Live');
  });

  it('reads Live while the answer is pending and when the read fails, with the gate unknown', async () => {
    let settle: (value: boolean) => void = () => {};
    renderNav(new Promise<boolean>((resolve) => (settle = resolve)));
    expect(screen.getByTestId('landing').textContent).toBe('Live');
    expect(hasLiveText()).toBe('false');
    cleanup();

    const failed = Promise.reject(new Error('backend down'));
    renderNav(failed);
    await act(async () => {
      await failed.catch(() => undefined);
    });
    expect(screen.getByTestId('landing').textContent).toBe('Live');
    expect(hasLiveText()).toBe('false');
    settle(true);
  });

  it('does not carry one brand’s gate over to the next brand', async () => {
    const { rerenderWith } = renderNav(Promise.resolve(true), { brandId: 'beta-brand' });
    await waitFor(() => expect(hasLiveText()).toBe('true'));

    let settle: (value: boolean) => void = () => {};
    rerenderWith(new Promise<boolean>((resolve) => (settle = resolve)), 'other-brand');
    expect(hasLiveText()).toBe('false');
    await act(async () => {
      settle(false);
    });
    expect(hasLiveText()).toBe('false');
    expect(screen.getByTestId('landing').textContent).toBe('Live');
  });
});
