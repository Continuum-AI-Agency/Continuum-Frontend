import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';

const calls: string[] = [];
mock.module('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh: () => calls.push('refresh') }),
}));
mock.module('@/lib/observability/reportBoundaryError', () => ({
  reportBoundaryError: async () => {},
}));

const SettingsError = (await import('./error')).default;
const reload = spyOn(window.location, 'reload').mockImplementation(() => {});

afterEach(() => {
  cleanup();
  calls.length = 0;
  reload.mockClear();
});

function pressTryAgain(error: Error) {
  render(<SettingsError error={error} reset={() => calls.push('reset')} />);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
}

describe('Settings error boundary', () => {
  it('refetches the server segment, then resets, when a render failed', () => {
    pressTryAgain(Object.assign(new Error('Expected a suspended thenable'), { digest: 'd1' }));

    expect(calls).toEqual(['refresh', 'reset']);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads the page when a chunk of an older build failed to load', () => {
    pressTryAgain(
      Object.assign(new Error('Loading chunk 4821 failed.'), { name: 'ChunkLoadError' }),
    );

    expect(reload).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });
});
