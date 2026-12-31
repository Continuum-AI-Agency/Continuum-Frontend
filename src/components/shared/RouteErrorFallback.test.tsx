import { afterEach, beforeEach, expect, it, mock, spyOn } from 'bun:test';
import { cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

const refresh = mock(() => {});
mock.module('@/i18n/navigation', () => ({ useRouter: () => ({ refresh }) }));
const report = mock(async () => {});
mock.module('@/lib/observability/reportBoundaryError', () => ({ reportBoundaryError: report }));

const { CommonRouteError } = await import('./RouteErrorFallback');

beforeEach(() => {
  spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  mock.restore();
});

it('reports the error with its route and retries by refetching the segment', () => {
  const reset = mock(() => {});
  const error = new Error('boom');
  const { getByRole, getByText } = render(
    <CommonRouteError error={error} reset={reset} route="/forge" />,
  );

  expect(getByText('Something went wrong')).toBeTruthy();
  expect(report).toHaveBeenCalledWith(error, '/forge');

  fireEvent.click(getByRole('button', { name: 'Try again' }));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(reset).toHaveBeenCalledTimes(1);
});
