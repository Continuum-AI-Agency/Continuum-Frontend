// A Jaina answer about a call (the approved L6 and L6b), drawn by the real chat pieces on the
// invented brand of the Library's fixtures: a «min 22:02» in the answer opens the call's transcript
// beside the chat at that line; once the brand no longer keeps the call's words, the sheet says so
// and shows what stayed at that minute, and the answer's notice sits under its first sentence.

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-placeholder';

import { afterEach, describe, expect, it } from 'bun:test';
import { type CallPageResponse, chatCallCiteHref, splitChatAnswer } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import {
  FIX_CALL_NOVEMBER,
  FIX_LIB_BRAND,
  fixCallLibraryApi,
  fixNovemberPage,
} from '@/components/library/calls/__fixtures__/library';
import { type CallLibraryApi, CallLibraryApiProvider } from '@/components/library/calls/api';
import { callsCopy } from '@/components/library/calls/copy';
import { SafeMarkdown } from '@/components/ui/SafeMarkdown';
import commonEs from '../../../../messages/common/es.json';
import { ChatAnswer } from '../composer/ChatAnswer';
import { CallCiteProvider } from './CallCite';
import { itemsAt } from './CallTranscriptSheet';

afterEach(cleanup);

const es = callsCopy('es');
const AT = 22 * 60 + 2;
const UNKNOWN_CALL = '00000000-0000-4000-8000-0000000000ff';

function Providers({ children, api }: { children: ReactNode; api: CallLibraryApi }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <NextIntlClientProvider locale="es" messages={{ common: commonEs }} timeZone="UTC">
      <QueryClientProvider client={client}>
        <CallLibraryApiProvider value={api}>{children}</CallLibraryApiProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const citing = (callId: string) =>
  `2. **No repetir el descuento del Buen Fin.** Lo decidió **Diego** en el [min 22:02](${chatCallCiteHref(callId, AT)}).`;

function renderAnswer(api: CallLibraryApi, callId = FIX_CALL_NOVEMBER) {
  return render(
    <Providers api={api}>
      <CallCiteProvider brandId={FIX_LIB_BRAND}>
        <SafeMarkdown content={citing(callId)} mode="static" variant="chat" />
      </CallCiteProvider>
    </Providers>,
  );
}

const sheet = () => screen.findByTestId('call-transcript-sheet', {}, { timeout: 3000 });

describe('a «min» link in a chat answer', () => {
  it('is a link to the call in the Library at that minute, kept whole in its sentence', () => {
    renderAnswer(fixCallLibraryApi());
    const cite = screen.getByRole('link', { name: 'min 22:02' });
    expect(cite.getAttribute('href')).toBe(
      `/library?section=calls&call=${FIX_CALL_NOVEMBER}&at=${AT}`,
    );
    expect(cite.className).toContain('whitespace-nowrap');
    expect(cite.closest('li')?.textContent).toContain('Lo decidió Diego en el min 22:02.');
  });

  it('opens the transcript beside the chat at its line (L6), the chat still live, and closes', async () => {
    renderAnswer(fixCallLibraryApi());
    const cite = screen.getByRole('link', { name: 'min 22:02' });
    expect(cite.getAttribute('aria-current')).toBeNull();
    fireEvent.click(cite);
    const panel = await sheet();
    const view = within(panel);
    expect(await view.findByText('Revisión mensual de noviembre')).toBeTruthy();
    expect(view.getByText(es.sheet.kicker('min 22:02', true))).toBeTruthy();
    const focus = panel.querySelector('[data-focus]');
    expect(focus?.textContent).toContain('Diego');
    expect(focus?.textContent).toContain(
      'Entonces el año que viene nada de descuento. Mejor clase gratis.',
    );
    expect(focus?.textContent).toContain(es.marks.decision);
    expect(panel.querySelectorAll('[data-focus]').length).toBe(1);
    expect(view.getByTestId('call-transcript-library').getAttribute('href')).toBe(
      `/library?section=calls&call=${FIX_CALL_NOVEMBER}&at=${AT}`,
    );
    expect(view.getByTestId('call-transcript-txt')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'min 22:02' }).getAttribute('aria-current')).toBe(
      'true',
    );
    // A click in the chat leaves the transcript open.
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(screen.getByTestId('call-transcript-sheet')).toBeTruthy();
    fireEvent.click(view.getByTestId('call-transcript-close'));
    await waitFor(() => expect(screen.queryByTestId('call-transcript-sheet')).toBeNull());
    expect(screen.getByRole('link', { name: 'min 22:02' }).getAttribute('aria-current')).toBeNull();
  });

  it('once the words are gone (L6b) says so, and shows what stayed at that minute, no quote', async () => {
    renderAnswer(fixCallLibraryApi({ novemberGone: true }));
    fireEvent.click(screen.getByRole('link', { name: 'min 22:02' }));
    const panel = await sheet();
    const view = within(panel);
    expect(await view.findByTestId('call-transcript-gone')).toBeTruthy();
    expect(view.getByText(es.sheet.kicker('min 22:02', false))).toBeTruthy();
    expect(view.getByText(es.goneTitle(14, false))).toBeTruthy();
    const items = view.getAllByTestId('call-transcript-item');
    expect(items.length).toBe(1);
    expect(items[0]?.textContent).toContain('No repetir el descuento del Buen Fin');
    expect(items[0]?.textContent).toContain('min 22:02');
    expect(panel.textContent).not.toContain('Mejor clase gratis');
    expect(view.queryByTestId('call-transcript-lines')).toBeNull();
    expect(view.queryByTestId('call-transcript-txt')).toBeNull();
    expect(view.getByText(es.sheet.footGone)).toBeTruthy();
  });

  it('says the call is not there when it was deleted', async () => {
    renderAnswer(fixCallLibraryApi(), UNKNOWN_CALL);
    fireEvent.click(screen.getByRole('link', { name: 'min 22:02' }));
    const panel = await sheet();
    // The page read retries once (api.ts) before it gives up.
    expect(await within(panel).findByText(es.sheet.missing, {}, { timeout: 4000 })).toBeTruthy();
  });

  it('reads as plain text outside the Live chat (no opener)', () => {
    render(<SafeMarkdown content={citing(FIX_CALL_NOVEMBER)} mode="static" variant="chat" />);
    expect(screen.queryByRole('link', { name: 'min 22:02' })).toBeNull();
    expect(screen.getByText('min 22:02').tagName).toBe('SPAN');
  });
});

describe('itemsAt', () => {
  const gone: CallPageResponse = fixNovemberPage({ gone: true });

  it('is what stayed at the cited second', () => {
    expect(itemsAt(gone, AT).map(({ item }) => item.title)).toEqual([
      'No repetir el descuento del Buen Fin',
    ]);
    expect(itemsAt(gone, 26 * 60 + 40).map(({ kind }) => kind)).toEqual(['task']);
  });

  it('falls back to the decisions when nothing stayed at that minute', () => {
    expect(itemsAt(gone, 5).map(({ kind }) => kind)).toEqual(gone.decisions.map(() => 'decision'));
    expect(itemsAt(gone, null).length).toBe(gone.decisions.length);
  });
});

describe('the notice of a call whose words are gone', () => {
  it('sits right under the answer’s first sentence, before its points', async () => {
    const parts = splitChatAnswer(
      [
        'En la revisión mensual del 25 nov quedaron 3 cosas.',
        '',
        '[notice calls: Las palabras de esa llamada ya no están guardadas (se guardan 2 semanas).]',
        '',
        '1. **Bajar Google a la mitad en diciembre.** Lo pidió **Diego**.',
      ].join('\n'),
    );
    render(
      <Providers api={fixCallLibraryApi()}>
        <ChatAnswer brandId={FIX_LIB_BRAND} notices={parts.notices} text={parts.body} turnKey="t" />
      </Providers>,
    );
    const lead = await screen.findByText('En la revisión mensual del 25 nov quedaron 3 cosas.');
    const point = await screen.findByText('Bajar Google a la mitad en diciembre.');
    const notice = screen.getByTestId('live-chat-calls-notice');
    expect(notice.getAttribute('role')).toBe('note');
    expect(notice.textContent).toBe(
      'Las palabras de esa llamada ya no están guardadas (se guardan 2 semanas).',
    );
    const order = [...document.body.querySelectorAll('*')];
    expect(order.indexOf(lead)).toBeLessThan(order.indexOf(notice));
    expect(order.indexOf(notice)).toBeLessThan(order.indexOf(point));
    expect(screen.queryByTestId('live-chat-notices')).toBeNull();
  });
});
