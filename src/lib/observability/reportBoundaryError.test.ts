import { describe, expect, it, mock } from 'bun:test';
import { reportBoundaryError } from './reportBoundaryError';

describe('reportBoundaryError', () => {
  it('sends the error to the tracker with its route and server digest', async () => {
    const captureException = mock();
    const error = Object.assign(new Error('boom'), { digest: 'abc123' });

    await reportBoundaryError(error, '/library', async () => ({ captureException }));

    expect(captureException).toHaveBeenCalledWith(error, {
      route: '/library',
      boundary: 'route',
      digest: 'abc123',
    });
  });

  it('never throws when the tracker cannot load', async () => {
    await expect(
      reportBoundaryError(new Error('boom'), '/library', async () => {
        throw new Error('blocked');
      }),
    ).resolves.toBeUndefined();
  });
});
