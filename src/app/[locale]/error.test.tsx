import { describe, expect, it, mock } from 'bun:test';
import { act, fireEvent, render, screen } from '@testing-library/react';
import es from '@/i18n/emergency/es.json';

// A Server Component error recovers only once the router refetches the segment; reset() alone
// re-renders the same failed payload. The boundary also reports what it caught, because PostHog's
// window-level capture never sees an error a route boundary handled.
const calls: string[] = [];
const captured: Array<[unknown, Record<string, unknown> | undefined]> = [];
const realNavigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ refresh: () => calls.push('refresh') }),
  useParams: () => ({ locale: 'es' }),
}));
mock.module('posthog-js', () => ({
  default: {
    captureException: (error: unknown, properties?: Record<string, unknown>) =>
      captured.push([error, properties]),
  },
}));

const LocaleError = (await import('./error')).default;

describe('[locale] error boundary', () => {
  it('reports the error, then refetches the segment and resets on Retry', async () => {
    const error = Object.assign(new Error('permissions query failed'), { digest: 'd1' });
    await act(async () => {
      render(<LocaleError error={error} reset={() => calls.push('reset')} />);
    });

    expect(screen.getByRole('heading').textContent).toBe(es.title);
    expect(captured).toEqual([[error, { boundary: 'locale', digest: 'd1' }]]);

    fireEvent.click(screen.getByRole('button', { name: es.reload }));

    expect(calls).toEqual(['refresh', 'reset']);
  });
});
