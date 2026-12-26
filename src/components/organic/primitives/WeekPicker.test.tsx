import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { WeekPicker } from './WeekPicker';

const dayButton = (day: string) =>
  screen
    .getAllByRole('button')
    .find(
      (button) => button.textContent === day && !button.closest('.day-outside'),
    ) as HTMLButtonElement;

function renderPicker(weekStartId = '2026-12-21') {
  const onWeekChange = mock((_weekStartId: string) => {});
  render(
    <WeekPicker
      weekStartId={weekStartId}
      minWeekStartId="2026-12-21"
      todayId="2026-12-23"
      onWeekChange={onWeekChange}
    />,
  );
  return onWeekChange;
}

describe('WeekPicker', () => {
  afterEach(cleanup);

  it('chooses the Monday of whichever day is clicked, across a year end', () => {
    const onWeekChange = renderPicker();
    fireEvent.click(dayButton('31'));
    expect(onWeekChange).toHaveBeenLastCalledWith('2026-12-28');
    fireEvent.click(dayButton('27'));
    expect(onWeekChange).toHaveBeenLastCalledWith('2026-12-21');
  });

  it('marks the chosen week and refuses weeks before the earliest one', () => {
    const onWeekChange = renderPicker();
    const selected = screen
      .getAllByRole('gridcell')
      .filter((cell) => cell.getAttribute('aria-selected') === 'true')
      .map((cell) => cell.textContent);
    expect(selected).toEqual(['21', '22', '23', '24', '25', '26', '27']);
    expect(dayButton('20').disabled).toBe(true);
    fireEvent.click(dayButton('20'));
    expect(onWeekChange).not.toHaveBeenCalled();
  });

  it('marks the brand day as today, not the browser day', () => {
    renderPicker();
    expect(dayButton('23').getAttribute('aria-label')).toContain('Today');
    expect(dayButton('22').getAttribute('aria-label')).not.toContain('Today');
  });
});
