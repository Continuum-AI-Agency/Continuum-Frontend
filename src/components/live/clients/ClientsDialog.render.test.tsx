// The client invite dialog (stage 7) drawn in happy-dom: an admin invites by email (what goes to
// the Backend), sees joined and invited clients and revokes one; an operator only reads; a
// viewer is told the role does not manage clients. Invented fixtures only; the HTTP client is the
// one stub and records what the dialog sends.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveClient } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import commonEn from '../../../../messages/common/en.json';
import en from '../../../../messages/dashboard/en.json';
import type * as ClientsModule from './index';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const INVITE = '33333333-3333-4333-8333-333333333333';
const ROOM = '44444444-4444-4444-8444-444444444444';

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
let role: 'admin' | 'operator' | 'viewer' = 'admin';

const CLIENTS: LiveClient[] = [
  {
    id: MEMBER,
    kind: 'member',
    email: 'joined@example.com',
    invitedAt: null,
    expiresAt: null,
    emailFailed: false,
  },
  {
    id: INVITE,
    kind: 'invite',
    email: 'invited@example.com',
    invitedAt: '2026-12-01T12:00:00.000Z',
    expiresAt: '2026-12-31T12:00:00.000Z',
    emailFailed: true,
  },
];

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method = 'GET', body }: Sent) => {
    sent.push({ path, method, body });
    const url = new URL(path, 'http://x');
    if (role === 'viewer') {
      throw new ApiError('read only', 403, 'read_only', { error: 'read_only' });
    }
    if (url.pathname === '/api/live/clients' && method === 'GET') {
      return { clients: CLIENTS, canManage: role === 'admin' };
    }
    if (url.pathname === '/api/live/clients' && method === 'POST') {
      return { client: { ...CLIENTS[1], email: 'new@example.com' }, emailSent: true };
    }
    if (url.pathname.startsWith('/api/live/clients/') && method === 'DELETE') {
      return { revoked: { id: INVITE, kind: 'invite' } };
    }
    if (url.pathname === '/api/live/digest/slack' && method === 'GET') {
      return { destinationId: null, rooms: [{ id: ROOM, channelName: 'team-weekly' }] };
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Clients: typeof ClientsModule;
beforeAll(async () => {
  Clients = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  role = 'admin';
});

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ dashboard: en, common: commonEn }}
    >
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const dialog = () => <Clients.ClientsDialog brandId={BRAND} open onOpenChange={() => undefined} />;

describe('ClientsDialog', () => {
  it('lists joined and invited clients, flags an invite whose email failed', async () => {
    render(wrap(dialog()));
    const list = await screen.findByTestId('live-clients-list');
    const rows = within(list).getAllByTestId('live-client');
    expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual(['member', 'invite']);
    expect(within(rows[0] as HTMLElement).getByText('joined@example.com')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText(en.live_clients_status_member)).toBeTruthy();
    expect(
      within(rows[1] as HTMLElement).getByLabelText(en.live_clients_email_failed),
    ).toBeTruthy();
    expect(await screen.findByTestId('live-digest-slack')).toBeTruthy();
  });

  it('an admin invites by email: the address goes to the Backend trimmed and lowercased', async () => {
    render(wrap(dialog()));
    const input = await screen.findByTestId('live-clients-email');
    fireEvent.change(input, { target: { value: '  New@Example.com ' } });
    fireEvent.click(screen.getByTestId('live-clients-invite'));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('new@example.com'),
    );
    expect(sent.find((call) => call.method === 'POST')).toEqual({
      path: '/api/live/clients',
      method: 'POST',
      body: { brandId: BRAND, email: 'new@example.com' },
    });
  });

  it('refuses an address that is not one, without calling the Backend', async () => {
    render(wrap(dialog()));
    const input = await screen.findByTestId('live-clients-email');
    fireEvent.change(input, { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByTestId('live-clients-invite'));
    expect((await screen.findByRole('alert')).textContent).toBe(en.live_clients_invalid_email);
    expect(sent.some((call) => call.method === 'POST')).toBe(false);
  });

  it('revokes an invite with its kind', async () => {
    render(wrap(dialog()));
    const list = await screen.findByTestId('live-clients-list');
    const invite = within(list).getAllByTestId('live-client')[1] as HTMLElement;
    fireEvent.click(within(invite).getByTestId('live-client-revoke'));
    await waitFor(() => expect(sent.some((call) => call.method === 'DELETE')).toBe(true));
    expect(sent.find((call) => call.method === 'DELETE')?.path).toBe(
      `/api/live/clients/${INVITE}?brandId=${BRAND}&kind=invite`,
    );
  });

  it('an operator reads the list but cannot invite or revoke', async () => {
    role = 'operator';
    render(wrap(dialog()));
    await screen.findByTestId('live-clients-list');
    expect(screen.getByTestId('live-clients-manage-only')).toBeTruthy();
    expect(screen.queryByTestId('live-clients-email')).toBeNull();
    expect(screen.queryByTestId('live-client-revoke')).toBeNull();
  });

  it('a viewer is told the role does not manage clients', async () => {
    role = 'viewer';
    render(wrap(dialog()));
    expect((await screen.findByTestId('live-clients-read-only')).textContent).toBe(
      en.live_clients_read_only,
    );
    expect(screen.queryByTestId('live-clients-list')).toBeNull();
  });
});
