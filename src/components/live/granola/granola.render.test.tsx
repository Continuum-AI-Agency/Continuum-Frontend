// The Granola call picker drawn against an invented Granola (no real brand, person or meeting):
// inert until deployed, connect needs the consent box, a suggested brand is only applied after a
// second confirming click, hold and ignore, held calls that look like the open brand come first,
// and a staff-imported call without a canvas can be built by the brand's operator.

import { afterEach, describe, expect, it } from 'bun:test';
import type { GranolaCall, LiveCall } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import { callsQueryKeys } from '../calls/api';
import { RecentCalls } from '../calls/RecentCalls';
import type { GranolaApi } from './api';
import { GranolaPanel } from './GranolaPanel';

afterEach(cleanup);

const BRAND = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const CONN = '00000000-0000-4000-8000-0000000000e1';
const CALL_ROW = '00000000-0000-4000-8000-0000000000f1';
const LIVE_CALL = '00000000-0000-4000-8000-0000000000f2';

function Providers({ children, client }: { children: ReactNode; client?: QueryClient }) {
  return (
    <QueryClientProvider client={client ?? new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ common: commonEn }} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const heldCall: GranolaCall = {
  id: CALL_ROW,
  connectionId: CONN,
  title: 'Discovery call',
  meetingAt: '2026-12-10T15:00:00.000Z',
  attendees: [
    { name: 'Ana', email: 'ana@agency.example' },
    { name: 'Luis', email: 'luis@shop.example' },
  ],
  domains: ['shop.example'],
  webUrl: 'https://notes.granola.ai/d/example',
  status: 'held',
  brandId: null,
  brandName: null,
  prospect: null,
  callId: null,
  decidedAt: null,
  suggestion: { kind: 'suggested', brandId: BRAND, brandName: 'Example Shop' },
};

function fakeApi(opts: { deployed?: boolean; connected?: boolean; matches?: GranolaCall[] } = {}) {
  const log: string[] = [];
  let calls = [heldCall];
  const api: GranolaApi = {
    connections: async () => ({
      deployed: opts.deployed ?? true,
      connections:
        opts.connected === false
          ? []
          : [
              {
                id: CONN,
                kind: 'internal',
                brandId: null,
                label: 'Continuum',
                keyLast4: '1234',
                ownDomains: ['agency.example'],
                syncedThrough: null,
                createdAt: '2026-12-10T00:00:00.000Z',
              },
            ],
    }),
    connect: async (body) => {
      log.push(`connect:${body.consentVersion}:${body.ownDomains.join('|')}`);
      return {
        connection: {
          id: CONN,
          kind: 'internal',
          brandId: null,
          label: body.label,
          keyLast4: body.apiKey.slice(-4),
          ownDomains: body.ownDomains,
          syncedThrough: null,
          createdAt: '2026-12-10T00:00:00.000Z',
        },
      };
    },
    sync: async () => ({ synced: 1, through: null }),
    calls: async (query) => {
      log.push(`calls:${query.status ?? 'all'}:${query.q ?? ''}`);
      return { calls: calls.filter((c) => !query.status || c.status === query.status) };
    },
    assign: async (id, brandId) => {
      log.push(`assign:${id}:${brandId}`);
      calls = calls.map((c) =>
        c.id === id ? { ...c, status: 'assigned', brandId, brandName: 'Example Shop' } : c,
      );
      return { call: calls[0] as GranolaCall, callId: LIVE_CALL, canvasId: null, proposals: 2 };
    },
    hold: async (id, prospect) => {
      log.push(`hold:${id}:${prospect}`);
      return { call: { ...heldCall, prospect } };
    },
    ignore: async (id) => {
      log.push(`ignore:${id}`);
      calls = calls.map((c) => (c.id === id ? { ...c, status: 'ignored' } : c));
      return { call: { ...heldCall, status: 'ignored' } };
    },
    brands: async () => ({
      brands: [{ id: OTHER, name: 'Another Brand', domains: ['another.example'] }],
    }),
    matches: async () => ({ calls: opts.matches ?? [] }),
  };
  return { api, log };
}

describe('GranolaPanel', () => {
  it('says so and does nothing while the integration is not deployed', async () => {
    const { api, log } = fakeApi({ deployed: false });
    render(
      <Providers>
        <GranolaPanel brandId={BRAND} api={api} />
      </Providers>,
    );
    expect(await screen.findByText(/not switched on in this environment/)).toBeTruthy();
    expect(log).toEqual([]);
  });

  it('connect waits for the consent box and sends the consent version', async () => {
    const { api, log } = fakeApi({ connected: false });
    render(
      <Providers>
        <GranolaPanel brandId={BRAND} api={api} />
      </Providers>,
    );
    await screen.findByTestId('granola-connect');
    fireEvent.change(screen.getByLabelText('Granola API key'), {
      target: { value: 'grn_test_key_1234' },
    });
    fireEvent.change(screen.getByLabelText('Our own domains'), {
      target: { value: 'agency.example, team.example' },
    });
    const connect = screen.getByRole('button', { name: 'Connect' }) as HTMLButtonElement;
    expect(connect.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(connect.disabled).toBe(false));
    fireEvent.click(connect);
    await waitFor(() => expect(log).toContain('connect:2026-12-15:agency.example|team.example'));
  });

  it('suggests a brand but assigns only after a confirming click, then reports the proposals', async () => {
    const { api, log } = fakeApi();
    render(
      <Providers>
        <GranolaPanel brandId={OTHER} api={api} />
      </Providers>,
    );
    expect(await screen.findByText('Suggested: Example Shop')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Assign to Example Shop' }));
    expect(log.some((l) => l.startsWith('assign:'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm: assign to Example Shop' }));
    await waitFor(() => expect(log).toContain(`assign:${CALL_ROW}:${BRAND}`));
    expect((await screen.findByTestId('granola-notice')).textContent).toMatch(
      /2 context proposals in the brand's Inbox for its owner\. A brand operator builds the call's canvas\./,
    );
  });

  it('holds a call for a new brand, ignores another, and lists held calls that look like the open brand first', async () => {
    const { api, log } = fakeApi({ matches: [heldCall] });
    render(
      <Providers>
        <GranolaPanel brandId={BRAND} api={api} />
      </Providers>,
    );
    expect(await screen.findByText('1 held call looks like this brand')).toBeTruthy();
    const [, row] = screen.getAllByTestId('granola-call');
    expect(row).toBeTruthy();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Hold for a new brand' })[1] as HTMLElement,
    );
    fireEvent.change(screen.getByLabelText('Company name (optional)'), {
      target: { value: 'Prospect Co' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(log).toContain(`hold:${CALL_ROW}:Prospect Co`));
    fireEvent.click(screen.getAllByRole('button', { name: 'Ignore' })[1] as HTMLElement);
    await waitFor(() => expect(log).toContain(`ignore:${CALL_ROW}`));
  });
});

describe('RecentCalls', () => {
  it('a staff-imported call without a canvas is built by the brand, then opened', async () => {
    const client = new QueryClient();
    const imported: LiveCall = {
      id: LIVE_CALL,
      brandId: BRAND,
      title: 'Discovery call',
      source: 'granola',
      format: 'txt',
      occurredAt: '2026-12-10T15:00:00.000Z',
      status: 'extracted',
      sessionId: null,
      extraction: { questions: [], requests: [], decisions: [] },
      createdBy: null,
      createdAt: '2026-12-10T16:00:00.000Z',
    };
    client.setQueryData(callsQueryKeys.list(BRAND), { calls: [imported] });
    const built: string[] = [];
    const opened: string[] = [];
    render(
      <Providers client={client}>
        <RecentCalls
          brandId={BRAND}
          onOpenSession={(id) => opened.push(id)}
          build={async (_brand, callId) => {
            built.push(callId);
            return { canvasId: 'canvas-1' };
          }}
        />
      </Providers>,
    );
    expect(await screen.findByText('Granola')).toBeTruthy();
    expect(screen.getByText(/its canvas is not built yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Build the canvas' }));
    await waitFor(() => expect(opened).toEqual(['canvas-1']));
    expect(built).toEqual([LIVE_CALL]);
  });
});
