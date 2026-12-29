import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { PlannerFailure } from '@/lib/organic/plannerFailure';
import { platformName, RescheduleFailedPanel, shortDayLabel } from './RescheduleFailedPanel';

(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

afterEach(() => cleanup());

const rateLimited: PlannerFailure = {
  kind: 'rate_limited',
  action: 'reschedule',
  tone: 'error',
  platform: 'tiktok',
  storedReason: null,
};

function renderPanel(overrides: Partial<Parameters<typeof RescheduleFailedPanel>[0]> = {}) {
  const onConfirm = mock();
  const onCancel = mock();
  render(
    <RescheduleFailedPanel
      title="Reto 15 min: día 1"
      failure={rateLimited}
      todayDayId="2026-12-30"
      suggestedDayId="2026-12-31"
      timeLabel="7:00 PM"
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );
  return { onConfirm, onCancel };
}

describe('RescheduleFailedPanel', () => {
  it("suggests tomorrow at the post's own time, past TikTok's 24 hours (o4)", () => {
    const { onConfirm } = renderPanel();
    expect(screen.getByText('Reschedule “Reto 15 min: día 1”')).toBeTruthy();
    expect(
      screen.getByText('TikTok lets this account post again once 24 hours have passed.'),
    ).toBeTruthy();
    expect(screen.getByText('Tomorrow, Thu Dec 31 · 7:00 PM')).toBeTruthy();
    expect(screen.getByText('Suggested: TikTok’s limit has passed')).toBeTruthy();
    fireEvent.click(screen.getByText('Reschedule for Thu 31'));
    expect(onConfirm).toHaveBeenCalledWith('2026-12-31', '7:00 PM', 'Thu Dec 31 · 7:00 PM');
  });

  it('says the limit in general for another platform, and no limit for another failure', () => {
    renderPanel({ failure: { ...rateLimited, platform: 'instagram' } });
    expect(screen.getByText('Instagram limited this account’s posts for a while.')).toBeTruthy();
    cleanup();
    renderPanel({
      failure: { ...rateLimited, kind: 'media', action: 'edit' },
      suggestedDayId: '2027-01-04',
    });
    expect(screen.getByText('Choose when it goes out.')).toBeTruthy();
    expect(screen.getByText('Mon Jan 4 · 7:00 PM')).toBeTruthy();
    expect(screen.getByText('Suggested: the first day available')).toBeTruthy();
  });

  it('takes another time when the person picks one', () => {
    const { onConfirm } = renderPanel();
    fireEvent.click(screen.getByText('Another day and time'));
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: '9:30 AM' } });
    fireEvent.click(screen.getByText('Reschedule for Thu 31'));
    expect(onConfirm).toHaveBeenCalledWith('2026-12-31', '9:30 AM', 'Thu Dec 31 · 9:30 AM');
  });

  it('locks the buttons while it reschedules, and cancels without moving anything', () => {
    const { onCancel, onConfirm } = renderPanel();
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    cleanup();
    renderPanel({ busy: true });
    expect(screen.getByText('Rescheduling…').closest('button')?.disabled).toBe(true);
    expect(screen.getByText('Cancel').closest('button')?.disabled).toBe(true);
  });
});

describe('labels', () => {
  it('names a calendar day without shifting it by a zone', () => {
    expect(shortDayLabel('2026-12-31', 'es')).toBe('jue 31 dic');
    expect(shortDayLabel('2026-12-31', 'en', false)).toBe('Thu 31');
  });

  it('names a known platform and leaves an unknown one as it came', () => {
    expect(platformName('linkedin')).toBe('LinkedIn');
    expect(platformName('myspace')).toBe('myspace');
  });
});
