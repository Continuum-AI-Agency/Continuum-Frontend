// Stage 7 drawn in happy-dom: the client link dialog (create with an expiry, copy, list with
// status, revoke; a viewer reads only) and the PDF print view (cover, one page per section, the
// sources at each page's foot, print only once every chart is drawn). Invented fixtures only; the
// HTTP client is the one stub and records what the dialog sends.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { LiveClientLink, LiveSnapshot } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import en from '../../../../messages/dashboard/en.json';
import es from '../../../../messages/dashboard/es.json';
import { galleryCanvas } from '../__gallery__/canvas';
import type * as ShareModule from './index';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';
const CANVAS = '22222222-2222-4222-8222-222222222222';

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
let role: 'operator' | 'viewer' = 'operator';

const snapshotOf = (id: string, over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({
  id,
  brandId: BRAND,
  canvasId: CANVAS,
  title: 'Weekly review',
  frozenAt: '2026-12-01T12:00:00.000Z',
  visibility: 'client',
  explain: 'client',
  token: `${id.replace(/-/g, '')}tok`,
  expiresAt: '2027-01-01T12:00:00.000Z',
  revoked: false,
  createdBy: null,
  ...over,
});

const LINKS: LiveClientLink[] = [
  {
    snapshot: snapshotOf('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
    sharePath: '/live-share/active',
    status: 'active',
  },
  {
    snapshot: snapshotOf('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', {
      expiresAt: '2026-11-01T12:00:00.000Z',
    }),
    sharePath: '/live-share/expired',
    status: 'expired',
  },
  {
    snapshot: snapshotOf('cccccccc-cccc-4ccc-8ccc-cccccccccccc', { revoked: true }),
    sharePath: '/live-share/revoked',
    status: 'revoked',
  },
];

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method = 'GET', body }: Sent) => {
    sent.push({ path, method, body });
    const url = new URL(path, 'http://x');
    if (role === 'viewer') {
      throw new ApiError('read only', 403, 'read_only', { error: 'read_only' });
    }
    if (url.pathname === '/api/live/client-links' && method === 'GET') return { links: LINKS };
    if (url.pathname === '/api/live/client-links' && method === 'POST') {
      return {
        snapshot: snapshotOf('dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
        sharePath: '/live-share/new-token',
      };
    }
    if (url.pathname.startsWith('/api/live/client-links/') && method === 'DELETE') {
      return { snapshot: { ...LINKS[0]?.snapshot, revoked: true }, sharePath: '/live-share/x' };
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Share: typeof ShareModule;
beforeAll(async () => {
  Share = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  role = 'operator';
});

function wrap(children: ReactNode, locale: 'es' | 'en' = 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={
        locale === 'es' ? { dashboard: es, common: commonEs } : { dashboard: en, common: commonEn }
      }
    >
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const dialog = (canShare?: boolean) => (
  <Share.ClientLinksDialog
    brandId={BRAND}
    canvasId={CANVAS}
    canvasName="Weekly review"
    open
    onOpenChange={() => undefined}
    {...(canShare === undefined ? {} : { canShare })}
  />
);

describe('Compartir con cliente', () => {
  it("lists the canvas's links with their status and expiry; only an active one is revocable", async () => {
    render(wrap(dialog()));
    const rows = await screen.findAllByTestId('live-client-link');
    expect(rows.map((row) => row.getAttribute('data-status'))).toEqual([
      'active',
      'expired',
      'revoked',
    ]);
    expect(rows[0]?.textContent).toContain('Active');
    expect(rows[0]?.textContent).toContain('expires Jan 1, 2027');
    expect(rows[1]?.textContent).toContain('Expired');
    expect(rows[2]?.textContent).toContain('Revoked');
    expect(within(rows[0] as HTMLElement).queryByTestId('live-client-link-revoke')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).queryByTestId('live-client-link-revoke')).toBeNull();
    expect(sent[0]?.path).toBe(`/api/live/client-links?brandId=${BRAND}&canvasId=${CANVAS}`);
  });

  it('creates a link with the chosen expiry and shows it to copy', async () => {
    render(wrap(dialog()));
    await screen.findAllByTestId('live-client-link');
    fireEvent.click(screen.getByTestId('live-client-links-days-7'));
    fireEvent.click(screen.getByTestId('live-client-links-create'));
    const created = await screen.findByTestId('live-client-links-created');
    expect((within(created).getByRole('textbox') as HTMLInputElement).value).toContain(
      '/live-share/new-token',
    );
    const post = sent.find((call) => call.method === 'POST');
    expect(post).toEqual({
      path: '/api/live/client-links',
      method: 'POST',
      body: { brandId: BRAND, canvasId: CANVAS, expiresInDays: 7 },
    });
  });

  it('defaults to 30 days', async () => {
    render(wrap(dialog()));
    await screen.findAllByTestId('live-client-link');
    fireEvent.click(screen.getByTestId('live-client-links-create'));
    await waitFor(() => expect(sent.some((call) => call.method === 'POST')).toBe(true));
    expect(sent.find((call) => call.method === 'POST')?.body).toMatchObject({ expiresInDays: 30 });
  });

  it('revokes an active link', async () => {
    render(wrap(dialog()));
    const [active] = await screen.findAllByTestId('live-client-link');
    fireEvent.click(within(active as HTMLElement).getByTestId('live-client-link-revoke'));
    await waitFor(() => expect(sent.some((call) => call.method === 'DELETE')).toBe(true));
    expect(sent.find((call) => call.method === 'DELETE')?.path).toBe(
      `/api/live/client-links/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?brandId=${BRAND}`,
    );
  });

  it('a viewer reads why and cannot create or revoke', async () => {
    role = 'viewer';
    render(wrap(dialog()));
    await screen.findByTestId('live-client-links-read-only');
    expect(screen.getByTestId('live-client-links-create').hasAttribute('disabled')).toBe(true);
    expect(screen.queryByTestId('live-client-link-revoke')).toBeNull();
  });

  it('a host that knows the person only reads asks the Backend nothing', () => {
    render(wrap(dialog(false)));
    expect(screen.getByTestId('live-client-links-read-only')).toBeTruthy();
    expect(screen.getByTestId('live-client-links-create').hasAttribute('disabled')).toBe(true);
    expect(sent).toEqual([]);
  });

  it('speaks Spanish', async () => {
    render(wrap(dialog(), 'es'));
    expect(screen.getByText('Compartir con tu cliente')).toBeTruthy();
    expect(screen.getByText('30 días')).toBeTruthy();
  });
});

describe('Descargar PDF', () => {
  it('links to the print view of this canvas, in the client view when asked', () => {
    expect(Share.livePrintHref(null)).toBe('/dashboard/print');
    expect(Share.livePrintHref(CANVAS, true)).toBe(
      `/dashboard/print?canvasId=${CANVAS}&view=client`,
    );
  });

  it('draws the cover, one page per section with its sources, then prints once ready', async () => {
    const { modules, order } = galleryCanvas('en');
    const print = mock(() => undefined);
    const original = window.print;
    window.print = print;
    try {
      render(
        wrap(
          <Share.PrintView
            brandName="Acme Outdoor"
            canvasTitle="Now"
            modules={modules}
            order={order}
            autoPrint
            settleMs={0}
          />,
        ),
      );
      const root = await screen.findByTestId('live-print');
      expect(root.getAttribute('data-print-ready')).toBe('false');
      expect(print).not.toHaveBeenCalled();
      await waitFor(() => expect(root.getAttribute('data-print-ready')).toBe('true'), {
        timeout: 5000,
      });
      expect(print).toHaveBeenCalledTimes(1);

      const cover = screen.getByTestId('live-print-cover');
      expect(cover.textContent).toContain('Acme Outdoor');
      expect(within(cover).getByTestId('live-doc-brief')).toBeTruthy();
      expect(within(cover).getByTestId('live-print-cover-source').textContent).toContain('Source:');

      const sections = screen.getAllByTestId('live-doc-section');
      expect(sections.length).toBeGreaterThan(2);
      for (const section of sections) {
        expect(section.className).toContain('live-print-page');
        const modulesIn = within(section).getAllByTestId('live-doc-module');
        const sources = within(section).getAllByTestId('live-doc-source');
        expect(sources).toHaveLength(modulesIn.length);
        expect(sources[0]?.textContent).toMatch(/^Source: .+ · As of /);
      }
      expect(screen.getAllByTestId('live-doc-module')).toHaveLength(modules.length - 1);
      expect(screen.getAllByTestId('live-doc-module-meta')[0]?.textContent).toContain('As of');
      expect(root.querySelector('style')?.textContent).toContain('size: A4 landscape');
    } finally {
      window.print = original;
    }
  });

  it('does not print on its own unless asked', async () => {
    const { modules, order } = galleryCanvas('es');
    const print = mock(() => undefined);
    const original = window.print;
    window.print = print;
    try {
      render(
        wrap(
          <Share.PrintView
            brandName="Acme Outdoor"
            canvasTitle="Ahora"
            modules={modules}
            order={order}
            settleMs={0}
          />,
          'es',
        ),
      );
      const root = await screen.findByTestId('live-print');
      await waitFor(() => expect(root.getAttribute('data-print-ready')).toBe('true'), {
        timeout: 5000,
      });
      expect(print).not.toHaveBeenCalled();
      expect(screen.getAllByTestId('live-doc-source')[0]?.textContent).toMatch(/^Fuente: /);
      await act(async () => {
        fireEvent.click(screen.getByTestId('live-print-print'));
      });
      expect(print).toHaveBeenCalledTimes(1);
    } finally {
      window.print = original;
    }
  });
});
