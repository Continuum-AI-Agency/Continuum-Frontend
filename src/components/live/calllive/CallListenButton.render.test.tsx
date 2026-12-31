// «Escuchar llamada» by role (owner 2026-12-30: one Live, roles are permissions). An operator and
// above start a call; a viewer sees the same chip disabled, with the one line that says who can;
// the brand's client never sees it (a call never reaches the client, owner 2026-12-17). Stand-ins:
// the brand-role read and the HTTP client (every read held open).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { callLiveCopy } from './copy';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND_ID = '00000000-0000-4000-8000-0000000000b7';

let role: string | null | undefined = 'operator';
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => role }));
mock.module('@/lib/api/http', () => {
  const request = () => new Promise(() => {});
  return { request, http: { request } };
});

let CallListenButton: typeof import('./CallListenButton').CallListenButton;
beforeAll(async () => {
  ({ CallListenButton } = await import('./CallListenButton'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  role = 'operator';
});

const es = callLiveCopy('es');

function Button() {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{}}>
        <CallListenButton brandId={BRAND_ID} openBoard={null} onOpenCanvas={() => {}} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('«Escuchar llamada» by role', () => {
  it('an operator gets the working chip', () => {
    render(<Button />);
    const chip = screen.getByTestId('call-listen');
    expect(chip.getAttribute('aria-disabled')).toBeNull();
    expect(chip.textContent).toContain(es.listen);
  });

  it('a viewer sees the chip disabled, with the one line why, and nothing opens', async () => {
    role = 'viewer';
    render(<Button />);
    const chip = screen.getByTestId('call-listen');
    expect(chip.getAttribute('aria-disabled')).toBe('true');
    expect(chip.getAttribute('data-editable')).toBe('false');
    expect(screen.getByTestId('call-listen-why').textContent).toBe(es.listenRole);
    await act(async () => {
      fireEvent.click(chip);
    });
    expect(screen.queryByText(es.dialogLead)).toBeNull();
  });

  it('the brand’s client never sees it', () => {
    role = 'client';
    render(<Button />);
    expect(screen.queryByTestId('call-listen')).toBeNull();
  });

  it('while the role loads, or when it cannot be read, nothing shows', () => {
    role = undefined;
    const { unmount } = render(<Button />);
    expect(screen.queryByTestId('call-listen')).toBeNull();
    unmount();
    role = null;
    render(<Button />);
    expect(screen.queryByTestId('call-listen')).toBeNull();
  });
});
