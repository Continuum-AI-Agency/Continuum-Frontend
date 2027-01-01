import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { OrganicWinner } from '@continuum/contracts';
import { cleanup, screen } from '@testing-library/react';
import { ApiError } from '@/lib/api/errors';
import { render } from '@/i18n/__tests__/render';
import { TWO_WINNERS } from './__fixtures__/organicWinners';

// `mock.module` replaces a module for the whole process, so this file runs on its own.
const realWinners = await import('@/hooks/useOrganicWinners');
mock.module('@/hooks/useOrganicWinners', () => ({
  ...realWinners,
  usePromotionAdsets: () => ({
    data: { adAccountId: 'act_1', refused: null, adsets: [] },
    isLoading: false,
    isError: false,
  }),
  usePromoteWinner: () => ({
    mutate: () => {},
    isPending: false,
    isError: true,
    data: undefined,
    error: new ApiError('needs_admin', 403, undefined, { error: 'needs_admin' }),
  }),
}));

const { PromoteWinnerDialog } = await import('./PromoteWinnerDialog');

afterEach(cleanup);

describe('PromoteWinnerDialog', () => {
  it('a member refused for want of an admin reads why, never a code', () => {
    render(
      <PromoteWinnerDialog
        brandId="00000000-0000-4000-8000-0000000c1e02"
        onClose={() => {}}
        winner={TWO_WINNERS.winners[0] as OrganicWinner}
      />,
    );
    expect(
      screen.getByText(
        'An admin of the brand approves this change. Nothing was changed; ask an admin to make it.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('needs_admin')).toBeNull();
  });
});
