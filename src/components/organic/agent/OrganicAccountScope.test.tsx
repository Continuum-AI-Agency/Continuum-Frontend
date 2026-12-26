import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import {
  type OrganicAccountScope,
  resolveDestinations,
} from '@/components/organic/hooks/useOrganicAccountScope';
import type { PublishAccount } from '@/lib/organic/publishTargets';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import commonPt from '../../../../messages/common/pt-BR.json';
import en from '../../../../messages/organic/en.json';
import es from '../../../../messages/organic/es.json';
import pt from '../../../../messages/organic/pt-BR.json';
import { OrganicAccountScopeControls } from './OrganicAccountScope';

afterEach(cleanup);

const CATALOGS = {
  en: { common: commonEn, organic: en },
  es: { common: commonEs, organic: es },
  'pt-BR': { common: commonPt, organic: pt },
} as const;

const ig = (
  id: string,
  handle: string,
  overrides: Partial<PublishAccount> = {},
): PublishAccount => ({
  id,
  platform: 'instagram',
  handle,
  displayName: null,
  avatarUrl: null,
  needsReauth: false,
  isDefault: false,
  ...overrides,
});
const MAIN = ig('ig-main', 'acme');
const ALT = ig('ig-alt', 'acme.alt');
const EXPIRED = ig('ig-old', 'acme.old', { needsReauth: true });

function scopeWith(
  posting: Record<string, string>,
  overrides: Partial<OrganicAccountScope> = {},
): OrganicAccountScope {
  const accounts = [MAIN, ALT, EXPIRED];
  const destinations = resolveDestinations(accounts, posting);
  return {
    accounts,
    accountsLoading: false,
    platforms: ['instagram'],
    context: [{ platform: 'instagram', account: ALT, label: '@acme.alt' }],
    destinations,
    issue: null,
    request: { platformAccountIds: {}, postingAccountIds: {} },
    setContextAccount: mock(() => {}),
    setDestination: mock(() => {}),
    ...overrides,
  };
}

function renderIn(locale: keyof typeof CATALOGS, node: ReactNode) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={CATALOGS[locale]}
      onError={(error) => {
        throw error;
      }}
    >
      {node}
    </NextIntlClientProvider>,
  );
}

describe('OrganicAccountScopeControls', () => {
  it.each([
    ['en', 'Context', 'Post to', 'Choose where to post before placing or publishing.'],
    ['es', 'Contexto', 'Publicar en', 'Elige dónde publicar antes de colocar o publicar.'],
    ['pt-BR', 'Contexto', 'Publicar em', 'Escolha onde publicar antes de posicionar ou publicar.'],
  ] as const)('reads in %s with the blocked state in words', (locale, contextLabel, postLabel, issue) => {
    renderIn(locale, <OrganicAccountScopeControls scope={scopeWith({}, { issue: 'missing' })} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]?.textContent).toContain(contextLabel);
    expect(buttons[1]?.textContent).toContain(postLabel);
    expect(buttons[1]?.getAttribute('title')).toBe(issue);
  });

  it('names a chosen destination by handle with its network, never by id', () => {
    const scope = scopeWith({ instagram: 'ig-main' });
    renderIn('en', <OrganicAccountScopeControls scope={scope} />);
    const trigger = screen.getByRole('button', { name: /^Post to:/ });
    expect(trigger.getAttribute('aria-label')).toBe('Post to: Instagram @acme');
    expect(trigger.textContent).not.toContain('ig-main');
  });

  it('keeps the extra destination count separate from the truncated handle', () => {
    const accounts = [MAIN, ig('yt', 'studio', { platform: 'youtube' })];
    const destinations = resolveDestinations(accounts, { instagram: MAIN.id, youtube: 'yt' });
    const scope = scopeWith({}, { accounts, platforms: ['instagram', 'youtube'], destinations });
    renderIn('en', <OrganicAccountScopeControls scope={scope} />);
    const trigger = screen.getByRole('button', { name: /^Post to:/ });
    expect(within(trigger).getByText('+1')).toBeTruthy();
    expect(trigger.getAttribute('aria-label')).toContain('YouTube');
    expect(trigger.getAttribute('aria-label')).toContain('Instagram @acme');
  });

  it('tells the reader Context is analysis only and Post to is where posts go', () => {
    renderIn('en', <OrganicAccountScopeControls scope={scopeWith({})} />);
    fireEvent.click(screen.getByRole('button', { name: /^Context/ }));
    expect(document.body.textContent).toContain('It never posts to them.');
    cleanup();
    renderIn('en', <OrganicAccountScopeControls scope={scopeWith({})} />);
    fireEvent.click(screen.getByRole('button', { name: /^Post to/ }));
    expect(document.body.textContent).toContain('Only these accounts receive posts.');
  });

  it('chooses a destination by keyboard and can choose none', () => {
    const scope = scopeWith({ instagram: 'ig-main' });
    renderIn('en', <OrganicAccountScopeControls scope={scope} />);
    const trigger = screen.getByRole('button', { name: /^Post to:/ });
    trigger.focus();
    fireEvent.click(trigger);
    const group = screen.getByRole('radiogroup', { name: 'Instagram posts go to' });
    const alt = within(group).getByRole('radio', { name: '@acme.alt' });
    fireEvent.keyDown(alt, { key: ' ' });
    fireEvent.click(alt);
    expect(scope.setDestination).toHaveBeenLastCalledWith('instagram', 'ig-alt');
    fireEvent.click(within(group).getByRole('radio', { name: "Don't post here" }));
    expect(scope.setDestination).toHaveBeenLastCalledWith('instagram', null);
  });

  it('picking a context account never touches the destination', () => {
    const scope = scopeWith({ instagram: 'ig-main' });
    renderIn('en', <OrganicAccountScopeControls scope={scope} />);
    fireEvent.click(screen.getByRole('button', { name: /^Context/ }));
    const group = screen.getByRole('radiogroup', { name: 'Instagram account to analyze' });
    fireEvent.click(within(group).getByRole('radio', { name: '@acme' }));
    expect(scope.setContextAccount).toHaveBeenLastCalledWith('instagram', 'ig-main');
    expect(scope.setDestination).not.toHaveBeenCalled();
  });

  it('lets an expired account be read for context but never chosen as a destination', () => {
    renderIn('en', <OrganicAccountScopeControls scope={scopeWith({})} />);
    fireEvent.click(screen.getByRole('button', { name: /^Post to/ }));
    const posting = screen.getByRole('radiogroup', { name: 'Instagram posts go to' });
    const expired = within(posting).getByRole('radio', { name: '@acme.old' });
    expect(expired.hasAttribute('data-disabled')).toBe(true);
  });
});
