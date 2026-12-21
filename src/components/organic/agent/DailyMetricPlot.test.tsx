import { afterEach, expect, it } from 'bun:test';
import { cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { DailyMetricPlot } from './DailyMetricPlot';

afterEach(cleanup);

it('scrubs by calendar date, distinguishes missing from zero and resets on metric change', () => {
  const view = render(
    <DailyMetricPlot
      items={[
        {
          key: 'reach',
          value: 45,
          points: [
            { day: '2026-01-07', value: 0 },
            { day: '2026-01-09', value: 45 },
          ],
        },
        {
          key: 'views',
          value: 91,
          points: [
            { day: '2026-01-08', value: 78 },
            { day: '2026-01-09', value: 91 },
          ],
        },
        { key: 'likes', value: 3 },
      ]}
    />,
  );
  const reach = view.getByRole('slider', { name: 'Reach' });
  expect(reach.getAttribute('max')).toBe('2');
  fireEvent.change(reach, { target: { value: '1' } });
  expect(reach.getAttribute('aria-valuetext')).toContain('Jan 8 · —');
  fireEvent.change(reach, { target: { value: '0' } });
  expect(reach.getAttribute('aria-valuetext')).toContain('Jan 7 · 0');
  expect(view.queryByRole('button', { name: 'Likes' })).toBeNull();
  fireEvent.click(view.getByRole('button', { name: 'Views' }));
  expect(view.getByRole('slider', { name: 'Views' }).getAttribute('aria-valuetext')).toContain(
    'Jan 9 · 91',
  );
});
