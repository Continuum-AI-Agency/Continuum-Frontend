import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { PlannerFailure } from '@/lib/organic/plannerFailure';
import { useCalendarStore } from '@/lib/organic/store';
import type { OrganicCalendarDraft } from './types';

(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

const unschedule = mock(async () => true);
const reschedule = mock(async () => true);
mock.module('@/components/organic/hooks/useUnscheduleDraft', () => ({
  useUnscheduleDraft: () => ({ unschedule, isUnscheduling: false }),
}));
mock.module('@/components/organic/hooks/useRescheduleFailedDraft', () => ({
  useRescheduleFailedDraft: () => ({ reschedule, isRescheduling: false }),
}));

const { PlannerFailureActionsProvider } = await import('./PlannerFailureActions');
const { FailureActionButton } = await import('./FailureActionButton');
const { PlannerReconnectBanner } = await import('./PlannerReconnectBanner');

const card = {
  id: 'card-1',
  backendDraftId: 'row-1',
  title: 'Reto 15 min: día 1',
  timeLabel: '7:00 PM',
  status: 'failed',
  platforms: ['tiktok'],
} as OrganicCalendarDraft;

const failure = (overrides: Partial<PlannerFailure>): PlannerFailure => ({
  kind: 'rate_limited',
  action: 'reschedule',
  tone: 'error',
  platform: 'tiktok',
  storedReason: null,
  ...overrides,
});

function renderWithProvider(
  ui: React.ReactNode,
  { bannerPlatforms = new Set<string>() }: { bannerPlatforms?: ReadonlySet<string> } = {},
) {
  const onSelectDraft = mock();
  const onEditDraft = mock();
  const navigate = mock();
  render(
    <PlannerFailureActionsProvider
      onSelectDraft={onSelectDraft}
      onEditDraft={onEditDraft}
      bannerPlatforms={bannerPlatforms}
      navigate={navigate}
    >
      {ui}
    </PlannerFailureActionsProvider>,
  );
  return { onSelectDraft, onEditDraft, navigate };
}

beforeEach(() => {
  unschedule.mockClear();
  reschedule.mockClear();
  useCalendarStore.setState({
    days: [
      { id: '2026-12-29', label: 'Tue', dateLabel: 'Dec 29', suggestedTimes: [], slots: [card] },
    ],
  });
});
afterEach(() => cleanup());

describe('FailureActionButton', () => {
  it('names the one action of each failure', () => {
    const cases: Array<[Partial<PlannerFailure>, string]> = [
      [
        { kind: 'connection_expired', action: 'reconnect', platform: 'linkedin' },
        'Reconnect LinkedIn',
      ],
      [{ kind: 'meta_permission', action: 'reconnect_facebook' }, 'Connect with Facebook'],
      [{ kind: 'account_missing', action: 'integrations' }, 'Choose account'],
      [{}, 'Reschedule'],
      [{ kind: 'media', action: 'edit' }, 'Edit post'],
      [{ kind: 'unconfirmed', action: 'check_account', tone: 'unconfirmed' }, 'Check the account'],
      [{ kind: 'format_choice', action: 'choose_format', tone: 'prepublish' }, 'Choose format'],
      [{ kind: 'aspect_ratio', action: 'replace_media', tone: 'prepublish' }, 'Change the image'],
    ];
    for (const [overrides, label] of cases) {
      render(<FailureActionButton draft={card} failure={failure(overrides)} variant="button" />);
      expect(screen.getByRole('button').textContent).toBe(label);
      cleanup();
    }
  });

  it('shows nothing for a failure with nothing to fix on the post', () => {
    render(
      <FailureActionButton
        draft={card}
        failure={failure({ kind: 'credits', action: null })}
        variant="card"
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('points to the banner instead of repeating the reconnect on every card (o1)', () => {
    const { navigate } = renderWithProvider(
      <>
        <PlannerReconnectBanner reconnect={[{ platform: 'linkedin', count: 3, draftIds: ['a'] }]} />
        <FailureActionButton
          draft={{ ...card, platforms: ['linkedin'] }}
          failure={failure({
            kind: 'connection_expired',
            action: 'reconnect',
            platform: 'linkedin',
          })}
          variant="chip"
        />
      </>,
      { bannerPlatforms: new Set(['linkedin']) },
    );
    const chip = screen.getByText('See notice above');
    fireEvent.click(chip);
    expect(navigate).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe('Reconnect LinkedIn');
  });

  it('falls back to opening the post outside the planner', () => {
    const onFallback = mock();
    render(
      <FailureActionButton
        draft={card}
        failure={failure({ kind: 'media', action: 'edit' })}
        variant="card"
        onFallback={onFallback}
      />,
    );
    fireEvent.click(screen.getByText('Edit post'));
    expect(onFallback).toHaveBeenCalledTimes(1);
  });
});

describe('PlannerFailureActionsProvider', () => {
  it('sends the link actions to their page', () => {
    const { navigate, onSelectDraft } = renderWithProvider(
      <FailureActionButton
        draft={card}
        failure={failure({ kind: 'account_missing', action: 'integrations' })}
        variant="button"
      />,
    );
    fireEvent.click(screen.getByText('Choose account'));
    expect(navigate).toHaveBeenCalledWith('/settings/integrations');
    expect(onSelectDraft).not.toHaveBeenCalled();
  });

  it('moves a failed row back to draft before opening the editor', async () => {
    const { onSelectDraft, onEditDraft } = renderWithProvider(
      <FailureActionButton
        draft={card}
        failure={failure({ kind: 'media', action: 'edit' })}
        variant="button"
      />,
    );
    fireEvent.click(screen.getByText('Edit post'));
    expect(onSelectDraft).toHaveBeenCalledWith('card-1', 'tiktok');
    expect(unschedule).toHaveBeenCalledWith(card);
    await waitFor(() => expect(onEditDraft).toHaveBeenCalledWith('card-1'));
  });

  it('does not open the editor when the move back to draft is refused', async () => {
    unschedule.mockImplementationOnce(async () => false);
    const { onEditDraft } = renderWithProvider(
      <FailureActionButton
        draft={card}
        failure={failure({ kind: 'media', action: 'edit' })}
        variant="button"
      />,
    );
    fireEvent.click(screen.getByText('Edit post'));
    await waitFor(() => expect(unschedule).toHaveBeenCalled());
    expect(onEditDraft).not.toHaveBeenCalled();
  });

  it('opens the post for the flows the preview carries, without touching the row', () => {
    const { onSelectDraft, onEditDraft } = renderWithProvider(
      <FailureActionButton
        draft={card}
        failure={failure({ kind: 'unconfirmed', action: 'check_account', tone: 'unconfirmed' })}
        variant="button"
      />,
    );
    fireEvent.click(screen.getByText('Check the account'));
    expect(onSelectDraft).toHaveBeenCalledWith('card-1', 'tiktok');
    expect(unschedule).not.toHaveBeenCalled();
    expect(onEditDraft).not.toHaveBeenCalled();
  });

  it('opens the reschedule popover and hands the picked moment to the reschedule chain (o4)', async () => {
    renderWithProvider(
      <div data-draft-card="">
        <FailureActionButton draft={card} failure={failure({})} variant="card" />
      </div>,
    );
    fireEvent.click(screen.getByText('Reschedule'));
    const confirm = await screen.findByText(/^Reschedule for /);
    expect(screen.getByText('Reschedule “Reto 15 min: día 1”')).toBeTruthy();
    fireEvent.click(confirm);
    await waitFor(() => expect(reschedule).toHaveBeenCalledTimes(1));
    const [moved, , time] = reschedule.mock.calls[0] as unknown as [
      OrganicCalendarDraft,
      string,
      string,
    ];
    expect(moved.id).toBe('card-1');
    expect(time).toBe('7:00 PM');
    await waitFor(() => expect(screen.queryByText(/^Reschedule for /)).toBeNull());
  });
});

describe('PlannerReconnectBanner', () => {
  it('shows one banner per expired platform with its count and the reconnect link', () => {
    render(
      <PlannerReconnectBanner
        reconnect={[
          { platform: 'linkedin', count: 3, draftIds: ['a', 'b', 'c'] },
          { platform: 'tiktok', count: 1, draftIds: ['d'] },
        ]}
      />,
    );
    const banners = screen.getAllByRole('alert');
    expect(banners).toHaveLength(2);
    expect(banners[0]?.textContent).toContain('Reconnect LinkedIn: 3 posts are waiting');
    expect(banners[1]?.textContent).toContain('Reconnect TikTok: 1 post is waiting');
    expect(screen.getByText('Reconnect LinkedIn').getAttribute('href')).toBe(
      '/settings/integrations',
    );
  });

  it('renders nothing when no connection expired', () => {
    const { container } = render(<PlannerReconnectBanner reconnect={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
