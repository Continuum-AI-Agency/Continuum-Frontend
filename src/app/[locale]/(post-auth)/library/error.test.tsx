import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen } from '@/components/library/__tests__/renderWithCreativeI18n';

// reset() alone re-renders the segment from the same failed server payload; a Server Component
// error only recovers once the router refetches it.
const refreshes: string[] = [];
mock.module('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh: () => refreshes.push('refresh') }),
}));
mock.module('@/lib/observability/reportBoundaryError', () => ({
  reportBoundaryError: async () => {},
}));

const LibraryError = (await import('./error')).default;

describe('Library error boundary', () => {
  it('refetches the server segment and resets the boundary on Retry', () => {
    const calls: string[] = [];
    render(
      <LibraryError
        error={Object.assign(new Error('boom'), { digest: 'd1' })}
        reset={() => calls.push('reset')}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(refreshes).toEqual(['refresh']);
    expect(calls).toEqual(['reset']);
  });
});
