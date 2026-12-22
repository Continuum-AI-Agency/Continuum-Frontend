// A brand's client files no calls (the Backend refuses them with client_forbidden), so the import
// form is not offered to a client: a form that can only fail is an error waiting to be shown.
// Every other role, and a role still loading or unreadable, sees the form as before.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';

let role: string | null | undefined = 'operator';
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => role }));

const { CallImport } = await import('./CallImport');

afterEach(cleanup);

const BRAND = '00000000-0000-4000-8000-000000000001';

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const shown = () => screen.queryByRole('heading', { name: 'Sesión desde una llamada' }) !== null;

describe('CallImport', () => {
  it('is not offered to the brand’s client', () => {
    role = 'client';
    const { container } = render(
      <Providers>
        <CallImport brandId={BRAND} />
      </Providers>,
    );
    expect(container.innerHTML).toBe('');
  });

  it('is offered to every other role, and while the role loads or cannot be read', () => {
    for (const next of ['owner', 'admin', 'operator', 'viewer', undefined, null]) {
      role = next;
      render(
        <Providers>
          <CallImport brandId={BRAND} />
        </Providers>,
      );
      expect(shown()).toBe(true);
      cleanup();
    }
  });
});
