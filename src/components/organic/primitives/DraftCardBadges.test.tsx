import { afterEach, describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { render } from '@/i18n/__tests__/render';
import { publishAccountsKey } from '@/lib/organic/publishTargets';
import { CardTargets, StatusBadge, StatusDot } from './DraftCardBadges';
import { DRAFT_STATUS_PRESENTATION } from './draft-card-styles';
import type { OrganicCalendarDraft } from './types';

// Assertions stay on the rendered WORDS: bun's mock.module is process-wide, and sibling
// planner specs stub `ui/badge`, so a class/attribute assertion here would only be
// testing whichever stub won the process. The hues themselves are proved against the
// presentation map in draft-card-styles.test.ts.
describe('StatusBadge', () => {
  afterEach(() => {
    cleanup();
  });

  it('says the status in words, not in a color the reader has to decode', () => {
    render(<StatusBadge status="scheduled" />);

    expect(screen.getByText('Scheduled')).toBeTruthy();
  });

  it('distinguishes a post that will go out from one that already did', () => {
    render(<StatusBadge status="published" />);

    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.queryByText('Scheduled')).toBeNull();
  });

  it('names the run-scoped states rather than leaving them as a colored dot', () => {
    render(<StatusBadge status="failed" />);
    expect(screen.getByText('Failed')).toBeTruthy();
    cleanup();

    render(<StatusBadge status="streaming" />);
    expect(screen.getByText('Generating')).toBeTruthy();
  });

  it('says a paused post is paused, not scheduled (billing lock)', () => {
    render(
      <StatusBadge
        status="scheduled"
        pause={{ state: 'paused', label: 'En pausa hasta que se pague' }}
      />,
    );

    expect(screen.getByText('En pausa hasta que se pague')).toBeTruthy();
    expect(screen.queryByText('Scheduled')).toBeNull();
  });

  // A week column is narrower than the team's sent-back sentence: the chip stays on its line and
  // the whole sentence stays in its tooltip and accessible name.
  it('truncates a long pause inside the chip, keeping the whole sentence as its hint', () => {
    const long = 'Estuvo en pausa por el pago más de un día: elige una nueva fecha';
    const { container } = render(
      <StatusBadge status="draft" pause={{ state: 'needs_new_time', label: long }} />,
    );

    expect(screen.getByText(long).className).toContain('truncate');
    expect(container.querySelector(`[title="${long}"]`)).toBeTruthy();
  });

  // Coordinator, 2026-12-29: truncated, the sent-back sentence lost its action. A card's chip
  // shows the Backend's short form; the whole sentence stays its hint and the list row's words.
  it('shows the short form in a card’s chip and the whole sentence in a wide row', () => {
    const long = 'Estuvo en pausa por el pago más de un día: elige una nueva fecha';
    const pause = { state: 'needs_new_time', label: long, short: 'Elige una nueva fecha' } as const;
    const { container } = render(<StatusBadge status="draft" pause={pause} compact />);

    expect(screen.getByText('Elige una nueva fecha')).toBeTruthy();
    expect(screen.queryByText(long)).toBeNull();
    expect(container.querySelector(`[title="${long}"]`)).toBeTruthy();
    cleanup();

    render(<StatusBadge status="draft" pause={pause} />);
    expect(screen.getByText(long)).toBeTruthy();
    expect(screen.queryByText('Elige una nueva fecha')).toBeNull();
  });

  it('lets a newsletter format override the status word', () => {
    render(<StatusBadge status="draft" format="Newsletter" />);

    expect(screen.getByText('Newsletter')).toBeTruthy();
    expect(screen.queryByText('Draft')).toBeNull();
  });
});

// The month grid's chip is coloured by PLATFORM, so it carried no status signal at all —
// which made the legend's "every status is labeled" false on that surface.
describe('StatusDot', () => {
  afterEach(() => {
    cleanup();
  });

  it('announces the status even though the dot is only 6px', () => {
    render(<StatusDot status="scheduled" />);

    expect(screen.getByText('Scheduled')).toBeTruthy();
  });

  it('announces a paused post as paused', () => {
    render(<StatusDot status="scheduled" pause={{ state: 'paused', label: 'En pausa' }} />);

    expect(screen.getByText('En pausa')).toBeTruthy();
    expect(screen.queryByText('Scheduled')).toBeNull();
  });

  it('takes its hue from the canonical presentation table, not a local palette', () => {
    const { container } = render(<StatusDot status="published" />);

    expect(container.innerHTML).toContain(DRAFT_STATUS_PRESENTATION.published.strip);
  });

  it('carries the plain-language hint as its tooltip', () => {
    const { container } = render(<StatusDot status="failed" />);

    expect(
      container.querySelector(`[title="${DRAFT_STATUS_PRESENTATION.failed.hint}"]`),
    ).toBeTruthy();
  });
});

// One reading of where a card goes, shared by the week card, the month chip and the list row.
describe('CardTargets', () => {
  const BRAND = 'brand-1';
  const ACCOUNT_ID = '6f1c0b9e-0000-4000-8000-000000000001';

  afterEach(() => {
    cleanup();
  });

  function renderTargets(
    draft: Pick<OrganicCalendarDraft, 'platforms' | 'targetAccountId'>,
    accounts: unknown[],
  ) {
    const client = new QueryClient();
    client.setQueryData(publishAccountsKey(BRAND), { accounts });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    // The brand id comes from the override: this spec does not stub the store.
    return render(<CardTargets draft={draft} brandId={BRAND} />, { wrapper });
  }

  const account = {
    id: ACCOUNT_ID,
    platform: 'instagram',
    handle: 'acme_a',
    displayName: 'Acme',
    avatarUrl: null,
    needsReauth: false,
    isDefault: true,
  };

  it('lists the platforms in the contracts order and names the account by handle', () => {
    const { container } = renderTargets(
      { platforms: ['tiktok', 'instagram'], targetAccountId: ACCOUNT_ID },
      [account],
    );
    expect(container.querySelector('[data-card-platforms]')?.textContent).toBe('Instagram, TikTok');
    expect(container.querySelector('[data-card-account]')?.textContent).toBe('@acme_a');
    expect(container.textContent).not.toContain(ACCOUNT_ID);
  });

  it('asks for an account instead of printing an id it cannot name', () => {
    const { container } = renderTargets(
      { platforms: ['instagram'], targetAccountId: 'acct-unknown' },
      [account],
    );
    expect(container.querySelector('[data-card-account]')?.textContent).toBe('Choose account');
  });

  it('says nothing about the account while the brand has none to offer', () => {
    const { container } = renderTargets(
      { platforms: ['instagram'], targetAccountId: undefined },
      [],
    );
    expect(container.querySelector('[data-card-account]')).toBeNull();
  });
});
