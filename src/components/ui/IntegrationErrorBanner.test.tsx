import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { IntegrationErrorBanner } from './IntegrationErrorBanner';

describe('IntegrationErrorBanner retry', () => {
  afterEach(cleanup);

  it('offers Retry when the caller can retry, and calls it', () => {
    const onRetry = mock(() => {});
    const { getByRole } = render(
      <IntegrationErrorBanner errorCode="UPSTREAM_UNAVAILABLE" platform="meta" onRetry={onRetry} />,
    );

    fireEvent.click(getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows no Retry when the caller cannot retry', () => {
    const { queryByRole } = render(
      <IntegrationErrorBanner errorCode="UPSTREAM_UNAVAILABLE" platform="meta" />,
    );

    expect(queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('holds Retry back while a rate-limit countdown runs', () => {
    const { queryByRole, getByText } = render(
      <IntegrationErrorBanner
        errorCode="RATE_LIMITED"
        platform="meta"
        retryAfter={30}
        onRetry={() => {}}
      />,
    );

    expect(getByText(/Retry in 30 seconds/)).toBeTruthy();
    expect(queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
