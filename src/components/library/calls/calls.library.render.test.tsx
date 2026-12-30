// «Llamadas» drawn on the invented brand of the approved screens (./__fixtures__/library.ts): the
// list and its filters (L1), the search (L2), a call with its words (L3) and without them (L5),
// the retention setting (L4), «Borrar», the rail's group, the URL a «min» link opens, and the
// consent the upload form now asks for. The client never gets a list.

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-placeholder';

import { afterEach, describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type { CallLibraryApi } from '@/components/library/calls/api';
import commonEs from '../../../../messages/common/es.json';
import { CallImport } from '../../live/calls/CallImport';
import {
  FIX_CALL_KICKOFF,
  FIX_CALL_REVIEW,
  FIX_LIB_BRAND,
  FIX_LIB_CALLS,
  FIX_LIB_NOW,
  FIX_RETENTION,
  fixCallLibraryApi,
  fixKickoffPage,
  fixReviewPage,
} from './__fixtures__/library';
import { CallLibraryApiProvider } from './api';
import { CallDeleteDialog } from './CallDeleteDialog';
import { CallPage, lineAt } from './CallPage';
import { CallRetentionDialog } from './CallRetentionDialog';
import { CallsSection } from './CallsSection';
import { callsSectionVisible } from './CallsSidebarGroup';
import { callsCopy } from './copy';
import {
  dayLabel,
  durationLabel,
  initialsOf,
  minuteClock,
  personColors,
  shortDate,
} from './format';
import { callParamsOf } from './LibraryCallsPane';

afterEach(cleanup);

const es = callsCopy('es');

function Providers({ children, api }: { children: ReactNode; api?: CallLibraryApi }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <NextIntlClientProvider locale="es" messages={{ common: commonEs }} timeZone="UTC">
      <QueryClientProvider client={client}>
        <CallLibraryApiProvider value={api ?? fixCallLibraryApi()}>
          {children}
        </CallLibraryApiProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

function counting(api: CallLibraryApi) {
  const calls = { library: 0, search: 0, page: 0 };
  const wrapped: CallLibraryApi = {
    ...api,
    library: (brandId) => {
      calls.library += 1;
      return api.library(brandId);
    },
    search: (query) => {
      calls.search += 1;
      return api.search(query);
    },
    page: (brandId, callId) => {
      calls.page += 1;
      return api.page(brandId, callId);
    },
  };
  return { api: wrapped, calls };
}

function section(over: Partial<Parameters<typeof CallsSection>[0]> = {}) {
  const navigations: [string | null, number | null | undefined][] = [];
  const props: Parameters<typeof CallsSection>[0] = {
    brandId: FIX_LIB_BRAND,
    brandName: 'Studio Fuerza',
    lang: 'es',
    brandRole: 'owner',
    callId: null,
    atSeconds: null,
    onNavigate: (callId, at) => navigations.push([callId, at]),
    onOpenBoard: () => undefined,
    now: () => FIX_LIB_NOW,
    ...over,
  };
  return { props, navigations };
}

describe('how a call is written', () => {
  it('writes days, minutes and lengths as the screens do', () => {
    expect(dayLabel('2026-12-28', 'es')).toBe('lun 28 dic');
    expect(shortDate('2027-03-28', 'es')).toBe('28 mar');
    // A task's day is a calendar day: it never slides to the day before west of UTC.
    expect(shortDate('2027-01-01', 'es')).toBe('1 ene');
    expect(dayLabel('2027-01-01', 'en')).toBe('Fri Jan 1');
    expect(minuteClock(492)).toBe('08:12');
    expect(minuteClock(3723)).toBe('1:02:03');
    expect(durationLabel(2040)).toBe('34 min');
    expect(durationLabel(null)).toBeNull();
    expect(initialsOf('Ana López')).toBe('AL');
    expect(initialsOf('Diego')).toBe('D');
  });

  it('gives each person one color, the agency cool and the client warm, in order of appearance', () => {
    const colors = personColors([
      { name: 'Ana López', side: 'agency' },
      { name: 'Diego Gómez', side: 'client' },
      { name: 'Marco Ruiz', side: 'agency' },
      { name: 'ana lópez', side: 'agency' },
    ]);
    expect(colors.size).toBe(3);
    expect(colors.get('agency:ana lópez')).toBe('#7c5cff');
    expect(colors.get('agency:marco ruiz')).toBe('#0f7a83');
    expect(colors.get('client:diego gómez')).toBe('#e0365e');
  });
});

describe('the list (L1)', () => {
  it('shows every call with what stayed and whether its words are kept', async () => {
    const { props } = section();
    render(
      <Providers>
        <CallsSection {...props} />
      </Providers>,
    );
    await screen.findByTestId('calls-table');
    expect(screen.getAllByTestId('call-row')).toHaveLength(8);
    expect(
      screen.getByText('8 llamadas · 6 con las palabras guardadas · 2 solo con lo que quedó'),
    ).toBeTruthy();
    expect(screen.getAllByText('Guardada')).toHaveLength(6);
    expect(screen.getAllByText('Ya no está guardada')).toHaveLength(2);
    expect(screen.getAllByText('todas hechas')).toHaveLength(3);
    expect(screen.getByText('sin minutos')).toBeTruthy();
    const strip = screen.getByText('3 meses').parentElement;
    expect(strip?.textContent).toBe(
      'Las palabras se guardan 3 meses. Al vencer se borran solo las palabras: quedan las decisiones, los pedidos y las tareas.',
    );
  });

  it('counts and filters by where a call came from', async () => {
    const { props } = section();
    render(
      <Providers>
        <CallsSection {...props} />
      </Providers>,
    );
    await screen.findByTestId('calls-table');
    const listened = screen.getByRole('button', { name: /Escuchadas en Live/ });
    expect(listened.textContent).toContain('3');
    expect(screen.getByRole('button', { name: /Subidas o pegadas/ }).textContent).toContain('4');
    fireEvent.click(listened);
    expect(screen.getAllByTestId('call-row')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /De Granola/ }));
    expect(screen.getAllByTestId('call-row')).toHaveLength(1);
  });

  it('opens a call from its row, and its board without opening the call', async () => {
    const boards: string[] = [];
    const { props, navigations } = section({ onOpenBoard: (id) => boards.push(id) });
    render(
      <Providers>
        <CallsSection {...props} />
      </Providers>,
    );
    await screen.findByTestId('calls-table');
    const first = screen.getAllByTestId('call-row')[0] as HTMLElement;
    fireEvent.click(
      within(first).getByRole('button', { name: /Revisión semanal con Studio Fuerza/ }),
    );
    expect(boards).toHaveLength(1);
    expect(navigations).toHaveLength(0);
    fireEvent.click(first);
    expect(navigations).toEqual([[FIX_CALL_REVIEW, undefined]]);
  });

  it('gives the client nothing: no list, and no read of the Backend', async () => {
    const { api, calls } = counting(fixCallLibraryApi());
    const { props } = section({ brandRole: 'client', callId: FIX_CALL_REVIEW });
    render(
      <Providers api={api}>
        <CallsSection {...props} />
      </Providers>,
    );
    expect(screen.getByText(es.refused)).toBeTruthy();
    expect(screen.queryByTestId('calls-table')).toBeNull();
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(calls).toEqual({ library: 0, search: 0, page: 0 });
  });

  it('waits for the role before it reads', async () => {
    const { api, calls } = counting(fixCallLibraryApi());
    const { props } = section({ brandRole: undefined });
    render(
      <Providers api={api}>
        <CallsSection {...props} />
      </Providers>,
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(calls.library).toBe(0);
  });
});

describe('the search (L2)', () => {
  it('lists each call that says it, with the minute and who said it, and opens the line', async () => {
    const { props, navigations } = section({ initial: { q: 'descuento' } });
    render(
      <Providers>
        <CallsSection {...props} />
      </Providers>,
    );
    await screen.findByTestId('calls-search');
    expect(screen.getAllByTestId('search-group')).toHaveLength(3);
    expect(screen.getByText('5 frases en 2 llamadas · 3 decisiones en 3 llamadas')).toBeTruthy();
    expect(screen.getByText(es.goneSearch(90))).toBeTruthy();
    expect(screen.getByText('Hecho en Ejecutar')).toBeTruthy();
    expect(screen.getAllByText('descuento', { selector: 'mark' }).length).toBeGreaterThan(3);
    fireEvent.click(screen.getByText('min 12:48').closest('button') as HTMLElement);
    expect(navigations.at(-1)).toEqual([FIX_LIB_CALLS[2]?.id ?? '', 768]);
  });

  it('does not search with fewer than 3 letters', async () => {
    const { api, calls } = counting(fixCallLibraryApi());
    const { props } = section({ initial: { q: 'de' } });
    render(
      <Providers api={api}>
        <CallsSection {...props} />
      </Providers>,
    );
    await screen.findByTestId('calls-table');
    expect(calls.search).toBe(0);
  });
});

describe('one call (L3, L5)', () => {
  const base = {
    brandName: 'Studio Fuerza',
    copy: es,
    lang: 'es' as const,
    onBack: () => undefined,
    onDownload: () => undefined,
    onDelete: () => undefined,
    onOpenBoard: () => undefined,
    onOpenRetention: () => undefined,
  };

  it('lights the line a «min» link names and says what stayed with its state', () => {
    const focused: number[] = [];
    render(
      <CallPage
        {...base}
        page={fixReviewPage()}
        atSeconds={492}
        onFocus={(s) => focused.push(s)}
      />,
    );
    const lit = document.querySelector('[data-focus]');
    expect(lit?.textContent).toContain('Entonces quedamos en subir 20% el presupuesto en enero.');
    expect(screen.getByText('214 frases')).toBeTruthy();
    expect(screen.getByText('Programado · 1 ene')).toBeTruthy();
    expect(screen.getByText('Aplicado en Meta')).toBeTruthy();
    expect(screen.getByText('No se aplicó')).toBeTruthy();
    expect(screen.getByText('Pendiente de aprobación')).toBeTruthy();
    expect(screen.getByText('Cambios en Meta')).toBeTruthy();
    expect(screen.getByText('Guardada · las palabras se borran el 28 mar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'min 22:15' }));
    expect(focused).toEqual([1335]);
    expect((screen.getByTestId('call-download') as HTMLButtonElement).disabled).toBe(false);
  });

  it('finds a word in the call without leaving it', () => {
    render(
      <CallPage {...base} page={fixReviewPage()} atSeconds={null} onFocus={() => undefined} />,
    );
    fireEvent.change(screen.getByLabelText(es.searchInCall), { target: { value: 'remarketing' } });
    expect(screen.getAllByText('remarketing', { selector: 'mark' })).toHaveLength(1);
  });

  it('with the words gone says so, keeps what stayed and turns the download off', () => {
    render(
      <CallPage {...base} page={fixKickoffPage()} atSeconds={null} onFocus={() => undefined} />,
    );
    expect(screen.getByTestId('call-gone').textContent).toContain(
      'La transcripción ya no está guardada: se guarda 3 meses.',
    );
    expect(screen.getByText('4 decisiones, con quién y en qué minuto')).toBeTruthy();
    expect((screen.getByTestId('call-download') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByTestId('call-item')).toHaveLength(4 + 4);
    fireEvent.click(screen.getByRole('button', { name: 'Ver 2 más, hechas' }));
    expect(screen.getAllByTestId('call-item')).toHaveLength(4 + 6);
    expect(screen.getByText(es.noBoard)).toBeTruthy();
  });

  it('offers «Borrar» only to who may delete', () => {
    render(
      <CallPage
        {...base}
        page={{ ...fixReviewPage(), canDelete: false }}
        atSeconds={null}
        onFocus={() => undefined}
      />,
    );
    expect(screen.queryByTestId('call-delete')).toBeNull();
  });

  it('finds the line a second falls on', () => {
    const lines = fixReviewPage().lines;
    expect(lineAt(lines, 492)).toBe(4);
    expect(lineAt(lines, 500)).toBe(4);
    expect(lineAt(lines, 0)).toBe(0);
    expect(lineAt(lines, null)).toBeNull();
  });

  it('opens from the section at the URL’s call', async () => {
    const { props } = section({ callId: FIX_CALL_KICKOFF });
    render(
      <Providers>
        <CallsSection {...props} />
      </Providers>,
    );
    expect((await screen.findByTestId('call-gone')).textContent).toContain('Studio Fuerza');
  });
});

describe('the retention setting (L4)', () => {
  const dialog = (over: Partial<Parameters<typeof CallRetentionDialog>[0]> = {}) => {
    const saved: unknown[] = [];
    const props: Parameters<typeof CallRetentionDialog>[0] = {
      open: true,
      onOpenChange: () => undefined,
      retention: FIX_RETENTION,
      canChange: true,
      calls: FIX_LIB_CALLS,
      brandName: 'Studio Fuerza',
      copy: es,
      lang: 'es',
      now: () => FIX_LIB_NOW,
      onSave: (next) => saved.push(next),
      ...over,
    };
    render(
      <Providers>
        <CallRetentionDialog {...props} />
      </Providers>,
    );
    return saved;
  };

  it('lists what tonight’s run would delete and saves only once that is understood', () => {
    const saved = dialog();
    const save = screen.getByTestId('retention-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /2 semanas/ }));
    const impact = screen.getByTestId('retention-impact');
    expect(impact.textContent).toContain(
      'esta noche a las 04:20 se borran las palabras de 3 llamadas',
    );
    expect(impact.textContent).toContain('anteriores al 15 dic');
    expect(within(impact).getAllByRole('listitem')).toHaveLength(3);
    expect(save.disabled).toBe(true);
    fireEvent.click(within(impact).getByRole('checkbox'));
    expect(save.disabled).toBe(false);
    expect(save.textContent).toBe('Guardar: 2 semanas, solo las palabras');
    fireEvent.click(save);
    expect(saved).toEqual([{ retainDays: 14, scope: 'words' }]);
  });

  it('a longer time deletes nothing and needs no warning', () => {
    const saved = dialog();
    fireEvent.click(screen.getByRole('radio', { name: /1 año/ }));
    expect(screen.queryByTestId('retention-impact')).toBeNull();
    fireEvent.click(screen.getByTestId('retention-save'));
    expect(saved).toEqual([{ retainDays: 365, scope: 'words' }]);
  });

  it('an operator or a reader sees it and cannot change it', () => {
    dialog({ canChange: false });
    expect(screen.queryByTestId('retention-save')).toBeNull();
    expect(screen.getByText(es.onlyAdmins)).toBeTruthy();
    expect(screen.getByRole('radio', { name: /2 semanas/ }).hasAttribute('data-disabled')).toBe(
      true,
    );
  });
});

describe('«Borrar»', () => {
  const TITLE = 'Revisión mensual de noviembre';
  const dialog = (props: Partial<Parameters<typeof CallDeleteDialog>[0]> = {}) =>
    render(
      <Providers>
        <CallDeleteDialog
          open
          onOpenChange={() => undefined}
          wordsGone={false}
          callTitle={TITLE}
          callDay="mié 25 nov"
          copy={es}
          onDelete={() => undefined}
          {...props}
        />
      </Providers>,
    );

  it('says plainly what each choice deletes, with L4’s cards', () => {
    dialog();
    const words = screen.getByRole('radio', { name: /Solo las palabras/ });
    const whole = screen.getByRole('radio', { name: /La llamada entera/ });
    const card = (radio: HTMLElement) => radio.closest('label')?.textContent ?? '';
    for (const [, line] of es.wordsList) expect(card(words)).toContain(line);
    for (const [, line] of es.allList) expect(card(whole)).toContain(line);
    expect(screen.getByText(`«${TITLE}» · mié 25 nov`)).toBeTruthy();
  });

  it('warns what goes now and deletes only once that is understood (the words)', () => {
    const asked: string[] = [];
    dialog({ onDelete: (scope) => asked.push(scope) });
    const warning = screen.getByTestId('delete-impact');
    expect(warning.textContent).toContain(`se borran las palabras de «${TITLE}»`);
    expect(warning.textContent).toContain(es.deleteImpactAfter(false));
    const confirm = screen.getByTestId('delete-confirm') as HTMLButtonElement;
    expect(confirm.textContent).toBe('Borrar las palabras');
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    expect(asked).toEqual([]);
    fireEvent.click(screen.getByRole('checkbox', { name: es.deleteUnderstand(false) }));
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(asked).toEqual(['words']);
  });

  it('switching to the whole call says so and asks again', () => {
    dialog();
    fireEvent.click(screen.getByRole('checkbox', { name: es.deleteUnderstand(false) }));
    fireEvent.click(screen.getByRole('radio', { name: /La llamada entera/ }));
    expect(screen.getByTestId('delete-impact').textContent).toContain(`se borra «${TITLE}» entera`);
    const confirm = screen.getByTestId('delete-confirm') as HTMLButtonElement;
    expect(confirm.textContent).toBe('Borrar la llamada');
    expect(confirm.disabled).toBe(true);
    expect(screen.getByRole('checkbox', { name: es.deleteUnderstand(true) })).toBeTruthy();
  });

  it('once the words are gone only the whole call is left', () => {
    const asked: string[] = [];
    dialog({ wordsGone: true, onDelete: (scope) => asked.push(scope) });
    const words = screen.getByRole('radio', { name: /Solo las palabras/ });
    expect(words.hasAttribute('data-disabled')).toBe(true);
    fireEvent.click(words);
    expect(
      screen.getByRole('radio', { name: /La llamada entera/ }).getAttribute('aria-checked'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('checkbox', { name: es.deleteUnderstand(true) }));
    fireEvent.click(screen.getByTestId('delete-confirm'));
    expect(asked).toEqual(['all']);
  });

  it('says a call still heard in Live is closed first', () => {
    dialog({ error: 'live' });
    expect(screen.getByText(es.deleteLive)).toBeTruthy();
    expect(screen.getByTestId('delete-confirm').textContent).toBe('Borrar las palabras');
  });
});

describe('who sees it and where a link lands', () => {
  it('offers the section on a brand with Live, to a known role that is not the client', () => {
    expect(callsSectionVisible(true, 'owner')).toBe(true);
    expect(callsSectionVisible(true, 'viewer')).toBe(true);
    expect(callsSectionVisible(true, 'client')).toBe(false);
    expect(callsSectionVisible(true, undefined)).toBe(false);
    expect(callsSectionVisible(true, null)).toBe(false);
    expect(callsSectionVisible(false, 'owner')).toBe(false);
  });

  it('reads the call and its second from the URL, and nothing malformed', () => {
    const q = (s: string) => new URLSearchParams(s);
    expect(callParamsOf(q(`section=calls&call=${FIX_CALL_REVIEW}&at=492`))).toEqual({
      callId: FIX_CALL_REVIEW,
      atSeconds: 492,
    });
    expect(callParamsOf(q('section=calls&call=nope&at=492'))).toEqual({
      callId: null,
      atSeconds: null,
    });
    expect(callParamsOf(q(`call=${FIX_CALL_REVIEW}&at=-3`))).toEqual({
      callId: FIX_CALL_REVIEW,
      atSeconds: null,
    });
  });
});

describe('uploading a transcript', () => {
  it('files nothing until the person says the people on the call know', async () => {
    render(
      <Providers>
        <CallImport brandId={FIX_LIB_BRAND} />
      </Providers>,
    );
    fireEvent.change(screen.getByLabelText('Transcripción'), {
      target: { value: 'Ana: Hola\nDiego: ¿Cómo vamos?' },
    });
    const submit = screen.getByRole('button', { name: 'Armar la sesión' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('call-consent'));
    await waitFor(() => expect(submit.disabled).toBe(false));
  });
});
