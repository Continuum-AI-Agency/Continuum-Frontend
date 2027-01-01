// The small Canvas proposal card /jaina and Live draw for a `ui.creative_proposal` frame: which
// proposals a turn names, what the price line says, where "Open in Canvas" goes. Invented data.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { render } from '@/i18n/__tests__/render';

mock.module('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { CreativeProposalCards, canvasHrefOf, costLineOf, creativeProposalsOf } = await import(
  './CreativeProposalCards'
);

const ROOM = '00000000-0000-4000-8000-0000000000e1';
const proposal = (over: Record<string, unknown> = {}) => ({
  sessionId: 'thread-1',
  roomId: ROOM,
  proposalId: '00000000-0000-4000-8000-0000000000e2',
  revision: 1,
  status: 'proposed',
  title: 'Three posts for Thursday',
  slots: 3,
  worstCaseMinor: 1250,
  currency: 'USD',
  ...over,
});

afterEach(cleanup);

describe('creativeProposalsOf', () => {
  it('names each proposal once, at its latest revision, and skips what is not one', () => {
    const other = '00000000-0000-4000-8000-0000000000e3';
    const found = creativeProposalsOf([
      { type: 'ui.creative_proposal', data: proposal({ revision: 2, title: 'Second' }) },
      { type: 'ui.creative_proposal', data: proposal({ revision: 1, title: 'First' }) },
      { type: 'ui.creative_proposal', data: proposal({ proposalId: other, title: 'Other' }) },
      { type: 'ui.creative_proposal', data: { proposalId: 'not-a-uuid' } },
      { type: 'ui.plan_card', data: proposal() },
    ]);
    expect(found.map((p) => [p.title, p.revision])).toEqual([
      ['Second', 2],
      ['Other', 1],
    ]);
  });
});

describe('costLineOf', () => {
  it('a USD quote reads in credits; another currency as money; no quote says where it is priced', () => {
    // Spanish groups thousands Mexico's way (owner, 2026-12-29: "1,200").
    expect(costLineOf(proposal(), 'es')).toBe('Hasta 1,250 créditos');
    expect(costLineOf(proposal({ worstCaseMinor: 12500 }), 'es')).toBe('Hasta 12,500 créditos');
    expect(costLineOf(proposal({ worstCaseMinor: 1 }), 'en')).toBe('Up to 1 credit');
    expect(costLineOf(proposal({ currency: 'EUR', worstCaseMinor: 1250 }), 'en')).toBe(
      'Up to €12.50',
    );
    expect(costLineOf(proposal({ worstCaseMinor: undefined }), 'es')).toBe(
      'El precio se confirma en el Canvas',
    );
  });
});

describe('canvasHrefOf', () => {
  it('opens the studio with the conversation and its room beside the chat', () => {
    const href = new URL(canvasHrefOf(proposal()), 'https://app.example');
    expect(href.pathname).toBe('/organic');
    expect(Object.fromEntries(href.searchParams)).toEqual({
      panes: 'chat,canvas',
      roomId: ROOM,
      sessionId: 'thread-1',
    });
  });
});

describe('CreativeProposalCards', () => {
  it('shows the title, the posts, the most it may cost and "Open in Canvas"', () => {
    render(<CreativeProposalCards proposals={[proposal() as never]} />);
    const card = screen.getByTestId('creative-proposal-card');
    expect(card.getAttribute('aria-label')).toBe('Creative proposal: Three posts for Thursday');
    expect(within(card).getByTestId('creative-proposal-facts').textContent).toBe(
      '3 posts · Up to 1,250 credits',
    );
    expect(within(card).getByRole('link').textContent).toBe('Open in Canvas');
  });

  it('an untitled proposal with no slots still reads as a proposal', () => {
    render(
      <CreativeProposalCards
        proposals={[proposal({ title: '  ', slots: 0, worstCaseMinor: undefined }) as never]}
      />,
    );
    const card = screen.getByTestId('creative-proposal-card');
    expect(card.textContent).toContain('Untitled proposal');
    expect(within(card).getByTestId('creative-proposal-facts').textContent).toBe(
      'The price is confirmed in the Canvas',
    );
  });

  it('draws nothing for a turn that filed none', () => {
    render(<CreativeProposalCards proposals={[]} />);
    expect(screen.queryByTestId('creative-proposal-cards')).toBeNull();
  });
});
