// Jaina's page by plan (owner, 2026-12-20: either plan opens Jaina; a skill the brand lacks offers
// its plan, never an error). Organic-only, paid-only and both: what each brand reads before its
// first question, and the plan button the chat draws when a question needs the plan it lacks.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { JainaPlanRequiredPart } from '@continuum/contracts';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';

mock.module('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { JainaSkills } = await import('./JainaSkills');
const { PlanRequired } = await import('../live/composer/PlanRequired');

afterEach(cleanup);

const inLocale = (locale: string, node: ReactNode) =>
  render(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );

const skill = (area: 'paid' | 'organic') =>
  screen
    .getAllByTestId('jaina-skill')
    .find((el) => el.getAttribute('data-area') === area) as HTMLElement;

describe('JainaSkills — what Jaina offers, by the plans the brand has', () => {
  it('organic only: organic is included, ads offer Performance Plus', () => {
    inLocale('es', <JainaSkills plans={{ paid: false, organic: true }} />);
    expect(skill('organic').getAttribute('data-held')).toBe('true');
    expect(within(skill('organic')).getByText('Incluido en tu plan')).toBeTruthy();
    expect(within(skill('organic')).queryByTestId('jaina-skill-subscribe')).toBeNull();
    expect(skill('paid').getAttribute('data-held')).toBe('false');
    const subscribe = within(skill('paid')).getByTestId('jaina-skill-subscribe');
    expect(subscribe.textContent).toBe('Activar Performance Plus');
    expect(subscribe.getAttribute('href')).toBe(
      '/settings?section=billing&need=paid_media&from=%2Fjaina',
    );
    expect(skill('paid').textContent).toContain('Necesita Performance Plus.');
  });

  it('paid only: ads are included, organic content offers Organic Plus', () => {
    inLocale('es', <JainaSkills plans={{ paid: true, organic: false }} />);
    expect(skill('paid').getAttribute('data-held')).toBe('true');
    expect(within(skill('paid')).queryByTestId('jaina-skill-subscribe')).toBeNull();
    const subscribe = within(skill('organic')).getByTestId('jaina-skill-subscribe');
    expect(subscribe.getAttribute('data-product')).toBe('organic_agent');
    expect(subscribe.textContent).toBe('Activar Organic Plus');
    expect(subscribe.getAttribute('href')).toBe(
      '/settings?section=billing&need=organic_agent&from=%2Fjaina',
    );
  });

  it('both plans: everything is included and nothing is offered', () => {
    inLocale('es', <JainaSkills plans={{ paid: true, organic: true }} />);
    expect(screen.getAllByTestId('jaina-skill').map((el) => el.getAttribute('data-held'))).toEqual([
      'true',
      'true',
    ]);
    expect(screen.queryByTestId('jaina-skill-subscribe')).toBeNull();
  });

  it('speaks English when the locale is English', () => {
    inLocale('en', <JainaSkills plans={{ paid: false, organic: true }} />);
    expect(screen.getByText('What Jaina can do for you')).toBeTruthy();
    expect(within(skill('paid')).getByTestId('jaina-skill-subscribe').textContent).toBe(
      'Get Performance Plus',
    );
  });
});

const planPart = (product: 'paid_media' | 'organic_agent'): JainaPlanRequiredPart => ({
  leg: product === 'paid_media' ? 'paid' : 'organic',
  product,
  planCode: product === 'paid_media' ? 'paid_media' : 'organic_studio',
  planName: product === 'paid_media' ? 'Performance Plus' : 'Organic Plus',
  locale: 'es',
  text: 'Necesitas otro plan para esto.',
  action: { kind: 'subscribe', href: `/settings?section=billing&need=${product}` },
});

describe('PlanRequired — the chat answer for a question the plan does not cover', () => {
  it('organic-only brand asking about ads: one button to Performance Plus, back to the page asked from', () => {
    inLocale('es', <PlanRequired plans={[planPart('paid_media')]} from="/jaina" />);
    const buttons = screen.getAllByTestId('live-chat-plan-required');
    expect(buttons.map((b) => [b.getAttribute('data-product'), b.textContent])).toEqual([
      ['paid_media', 'Activar Performance Plus'],
    ]);
    expect(buttons[0]?.getAttribute('href')).toBe(
      '/settings?section=billing&need=paid_media&from=%2Fjaina',
    );
  });

  it('paid-only brand asking about organic content, from Live: Organic Plus, back to Live', () => {
    inLocale('en', <PlanRequired plans={[planPart('organic_agent')]} from="/dashboard" />);
    const button = screen.getByTestId('live-chat-plan-required');
    expect(button.textContent).toBe('Get Organic Plus');
    expect(button.getAttribute('href')).toBe(
      '/settings?section=billing&need=organic_agent&from=%2Fdashboard',
    );
  });

  it('draws nothing when no plan is missing', () => {
    const view = inLocale('es', <PlanRequired plans={[]} from="/jaina" />);
    expect(view.container.querySelector('[data-testid="live-chat-plan-required"]')).toBeNull();
  });
});
