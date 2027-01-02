import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import type { PublishAccountCandidate } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render as renderInDom } from '@/i18n/__tests__/render';
import { http } from '@/lib/api/http';
import { publishAccountsKey } from '@/lib/organic/publishTargets';
import { CreativeWorkspaceProvider, useCreativeWorkspace } from '../CreativeWorkspaceContext';
import {
  readStoredAccountScope,
  resetAccountScopeStore,
  saveAccountScope,
} from '../hooks/useOrganicAccountScope';
import { CalendarPlanDialog, type CalendarPlanDialogProps } from './CalendarPlanDialog';

global.MutationObserver = window.MutationObserver;

const BRAND = '11111111-1111-4111-8111-111111111111';
const BOGOTA = 'America/Bogota';
// Wednesday 23 December 2026, 10:00 in Bogotá.
const NOW = () => Date.parse('2026-12-23T15:00:00Z');

function candidate(partial: Partial<PublishAccountCandidate>): PublishAccountCandidate {
  return {
    id: 'acct',
    platform: 'instagram',
    handle: null,
    displayName: null,
    avatarUrl: null,
    needsReauth: false,
    isDefault: true,
    ...partial,
  };
}

function Brief() {
  return <output data-testid="brief">{useCreativeWorkspace()?.brief}</output>;
}

function renderDialog(
  accounts: PublishAccountCandidate[] | null,
  overrides: Partial<CalendarPlanDialogProps> = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (accounts) queryClient.setQueryData(publishAccountsKey(BRAND), { accounts });
  const onOpenChange = mock((_open: boolean) => {});
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <CreativeWorkspaceProvider brandId={BRAND}>
          {children}
          <Brief />
        </CreativeWorkspaceProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
  renderInDom(
    <CalendarPlanDialog
      open
      onOpenChange={onOpenChange}
      brandId={BRAND}
      timeZone={BOGOTA}
      anchorDayId="2026-12-01"
      plannerAccountIds={{}}
      placeholders={[]}
      selectedTrendIds={[]}
      now={NOW}
      {...overrides}
    />,
    { wrapper },
  );
  return { onOpenChange };
}

const text = (element: Element | null) => (element?.textContent ?? '').replace(/[^\S\n]/g, ' ');
const dates = () =>
  [...(screen.queryByTestId('plan-dates')?.querySelectorAll('li') ?? [])].map((li) =>
    [...li.children].map((child) => text(child)).join(' '),
  );
const confirmButton = () => screen.getByTestId('calendar-plan-confirm') as HTMLButtonElement;
const dayButton = (day: string) =>
  screen
    .getAllByRole('button')
    .find((button) => button.textContent === day && !button.closest('.day-outside')) as
    | HTMLButtonElement
    | undefined;

const IG = candidate({ id: 'ig-1', platform: 'instagram', handle: 'alcaldia' });
const LI = candidate({ id: 'li-1', platform: 'linkedin', displayName: 'Alcaldía' });
const FB = candidate({ id: 'fb-1', platform: 'facebook', displayName: 'Alcaldía FB' });

describe('CalendarPlanDialog', () => {
  afterEach(() => {
    cleanup();
    mock.restore();
    window.localStorage.clear();
    resetAccountScopeStore();
  });

  it('opens on the first week still ahead, listing only future Bogotá dates', () => {
    renderDialog([IG, LI]);
    expect(dates()).toEqual([
      'Thu, Dec 24 · 9:00 AM Instagram, LinkedIn',
      'Fri, Dec 25 · 9:00 AM Instagram, LinkedIn',
      'Sat, Dec 26 · 9:00 AM Instagram, LinkedIn',
      'Sun, Dec 27 · 9:00 AM Instagram, LinkedIn',
    ]);
    expect(screen.getByText('3 days have already passed and are left out.')).toBeTruthy();
    expect(text(confirmButton())).toBe('Send 8 posts to the agent');
    // A week already over cannot be picked.
    expect(dayButton('14')?.disabled).toBe(true);
  });

  it('picks a whole later week from the calendar: 7 days on 3 accounts is 21 posts', () => {
    renderDialog([IG, LI, FB]);
    const day30 = dayButton('30');
    expect(day30).toBeTruthy();
    fireEvent.click(day30 as HTMLButtonElement);
    expect(dates()).toHaveLength(7);
    expect(dates()[0]).toBe('Mon, Dec 28 · 9:00 AM Instagram, Facebook, LinkedIn');
    expect(dates()[6]).toBe('Sun, Jan 3 · 9:00 AM Instagram, Facebook, LinkedIn');
    expect(text(confirmButton())).toBe('Send 21 posts to the agent');
  });

  it('hands the agent the chosen dates and accounts by name, and closes', () => {
    const { onOpenChange } = renderDialog([IG]);
    fireEvent.click(confirmButton());
    const brief = text(screen.getByTestId('brief'));
    expect(brief).toContain('Thu, Dec 24 · 9:00 AM · Instagram @alcaldia');
    expect(brief).toContain('Sun, Dec 27 · 9:00 AM · Instagram @alcaldia');
    expect(brief).toContain('Colombia');
    expect(brief).not.toContain('ig-1');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  // INMEDIA E13: the accounts ticked here never reached "Publish to", so the server refused every
  // new calendar slot and the approved plan paid for images that landed nowhere.
  it('makes the ticked accounts the ones the agent may publish to', () => {
    renderDialog([IG, LI]);
    fireEvent.click(confirmButton());
    expect(readStoredAccountScope(BRAND)?.postingAccountIds).toEqual({
      instagram: 'ig-1',
      linkedin: 'li-1',
    });
  });

  describe('with an account already chosen in "Publish to"', () => {
    const IG2 = candidate({ id: 'ig-2', handle: 'turismo', isDefault: false });
    const chooseInChat = (accountId: string) =>
      saveAccountScope(BRAND, {
        platformAccountIds: {},
        postingAccountIds: { instagram: accountId },
      });

    it('ticks that account, not the Planner default, and keeps it on confirm', () => {
      chooseInChat('ig-2');
      renderDialog([IG, IG2], { plannerAccountIds: { instagram: 'ig-1' } });
      fireEvent.click(confirmButton());
      expect(text(screen.getByTestId('brief'))).toContain('Instagram @turismo');
      expect(readStoredAccountScope(BRAND)?.postingAccountIds).toEqual({ instagram: 'ig-2' });
    });

    it('falls back to the Planner account when the chosen one must be reconnected', () => {
      chooseInChat('ig-2');
      renderDialog([IG, { ...IG2, needsReauth: true }], {
        plannerAccountIds: { instagram: 'ig-1' },
      });
      fireEvent.click(confirmButton());
      expect(text(screen.getByTestId('brief'))).toContain('Instagram @alcaldia');
    });
  });

  it('proposes nothing when every account is unticked', () => {
    renderDialog([IG]);
    // Click the row label, as a person does (see the note in ui/checkbox).
    fireEvent.click(screen.getByText('@alcaldia').closest('label') as HTMLLabelElement);
    expect(screen.getByText('Choose at least one account.')).toBeTruthy();
    expect(confirmButton().disabled).toBe(true);
  });

  it('offers to connect an account instead of inventing an Instagram row', () => {
    renderDialog([]);
    expect(
      screen.getByText(
        'This brand has no connected account that can receive posts. Connect one to plan a week.',
      ),
    ).toBeTruthy();
    const connect = screen.getByRole('link', { name: 'Connect an account' });
    expect(connect.getAttribute('href')).toContain('/settings/integrations');
    expect(confirmButton().disabled).toBe(true);
    expect(dates()).toEqual([]);
  });

  it('asks for a reconnect when the only account has expired', () => {
    renderDialog([candidate({ id: 'ig-old', needsReauth: true })]);
    expect(
      screen.getByText('Instagram needs to be reconnected before you can plan posts for it.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reconnect' })).toBeTruthy();
  });

  it('says it is loading, then offers a retry when the accounts fail to load', async () => {
    const request = spyOn(http, 'request').mockRejectedValue(new Error('offline'));
    renderDialog(null);
    expect(screen.getByText('Loading accounts…')).toBeTruthy();
    const alert = await screen.findByRole('alert', {}, { timeout: 4000 });
    expect(text(alert)).toContain("We couldn't load your connected accounts.");
    request.mockResolvedValue({ accounts: [IG] });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(dates()).toHaveLength(4), { timeout: 4000 });
  }, 15_000);

  it('uses the ideas sketched in the week at their own times and says so', () => {
    renderDialog([IG, LI], {
      placeholders: [
        {
          draftId: 'ph-1',
          dayId: '2026-12-24',
          timeLabel: '6:30 PM',
          platform: 'instagram',
          format: 'Reel',
        },
        {
          draftId: 'ph-old',
          dayId: '2026-12-22',
          timeLabel: '9:00 AM',
          platform: 'linkedin',
          format: 'Post',
        },
      ],
    });
    expect(dates()).toEqual(['Thu, Dec 24 · 6:30 PM Instagram']);
    expect(screen.getByText('Uses the idea you sketched in this week, at its time.')).toBeTruthy();
    expect(screen.getByText('1 idea is at a time that has passed and is left out.')).toBeTruthy();
  });
});
