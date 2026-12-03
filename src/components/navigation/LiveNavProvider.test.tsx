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
  const { groups, labelForHref } = useNavigation();
  const landing = groups[0].items[0];
  const Icon = landing.icon;
  return (
    <>
      <a href={landing.href} data-testid="landing">
        <Icon data-testid="landing-icon" />
        {landing.label}
      </a>
      <span data-testid="header">{labelForHref('/dashboard', '')}</span>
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

describe('the landing entry follows the Backend Live answer', () => {
  it('names /dashboard Live with the radio once the Backend says Live is on', async () => {
    renderNav(Promise.resolve(true));
    await waitFor(() => expect(screen.getByTestId('landing').textContent).toBe(en.navLive));
    expect(iconClass()).toContain('lucide-radio');
    expect(screen.getByTestId('landing').getAttribute('href')).toBe('/dashboard');
    expect(screen.getByTestId('header').textContent).toBe('Live');
  });

  it('keeps the classic Home and its house for a brand outside the Live beta', async () => {
    const access = Promise.resolve(false);
    renderNav(access, { locale: 'es' });
    await act(async () => {
      await access;
    });
    expect(screen.getByTestId('landing').textContent).toBe('Inicio');
    expect(iconClass()).not.toContain('lucide-radio');
    expect(screen.getByTestId('header').textContent).toBe('Inicio');
  });

  it('reads Home while the answer is pending and when the read fails', async () => {
    let settle: (value: boolean) => void = () => {};
    renderNav(new Promise<boolean>((resolve) => (settle = resolve)));
    expect(screen.getByTestId('landing').textContent).toBe('Home');
    cleanup();

    const failed = Promise.reject(new Error('backend down'));
    renderNav(failed);
    await act(async () => {
      await failed.catch(() => undefined);
    });
    expect(screen.getByTestId('landing').textContent).toBe('Home');
    settle(true);
  });

  it('does not carry one brand’s Live over to the next brand', async () => {
    const { rerenderWith } = renderNav(Promise.resolve(true), { brandId: 'beta-brand' });
    await waitFor(() => expect(screen.getByTestId('landing').textContent).toBe('Live'));

    let settle: (value: boolean) => void = () => {};
    rerenderWith(new Promise<boolean>((resolve) => (settle = resolve)), 'other-brand');
    expect(screen.getByTestId('landing').textContent).toBe('Home');
    await act(async () => {
      settle(false);
    });
    expect(screen.getByTestId('landing').textContent).toBe('Home');
  });
});
