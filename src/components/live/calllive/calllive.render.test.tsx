// «Live escucha la llamada» drawn against an invented call (no real brand, person or figure; the
// fixtures are in __fixtures__/calls.ts): grey cards and «Agregar todas» (board cards only, never
// a change on Meta), what a card says after a tap (the re-read rule), the banner for who shares and
// who watches, «Solo te oigo a ti», the close with its tasks and «Conservar», the kept board, the
// start dialog, and the first tap winning — in the brand's two languages.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { CallCard, CallCardsResponse, CallLiveCloseResponse, CallTranscriptResponse } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import {
  FIX_ANA,
  FIX_CANVAS,
  FIX_MARCO,
  FIX_MODULE_CHANNELS,
  FIX_MODULE_SPEND,
  fixApproval,
  fixBoardView,
  fixBudget,
  fixCards,
  fixChange,
  fixClosed,
  fixNewModule,
  fixNote,
  fixPlatform,
  fixStream,
} from './__fixtures__/calls';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import type { CallLiveApi } from './api';
import type { CallCardActions, CallCardsView } from './CallCards';
import { callLiveCopy } from './copy';

const toasts: { title: string; description?: string }[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: (toast: { title: string }) => toasts.push(toast) }),
}));

let Cards: typeof import('./CallCards');
let Banner: typeof import('./CallBanner');
let Close: typeof import('./CallCloseDialog');
let Parts: typeof import('./CallBoardParts');
let Start: typeof import('./CallStartDialog');
let Layer: typeof import('./CallBoardLayer');
let Hooks: typeof import('./hooks');
let Session: typeof import('./session');
let Context: typeof import('./CallCanvasContext');
beforeAll(async () => {
  Cards = await import('./CallCards');
  Banner = await import('./CallBanner');
  Close = await import('./CallCloseDialog');
  Parts = await import('./CallBoardParts');
  Start = await import('./CallStartDialog');
  Layer = await import('./CallBoardLayer');
  Hooks = await import('./hooks');
  Session = await import('./session');
  Context = await import('./CallCanvasContext');
}, 30_000);

afterEach(() => {
  cleanup();
  toasts.length = 0;
});

function Intl({ locale, children }: { locale: 'es' | 'en'; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={{ common: locale === 'es' ? commonEs : commonEn }} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

const es = callLiveCopy('es');
const en = callLiveCopy('en');

function viewOf(copy = es, patch: Partial<CallCardsView> = {}): CallCardsView {
  return {
    copy,
    locale: copy.locale,
    me: FIX_ANA,
    canApproveBoard: true,
    canApprovePlatform: true,
    busy: new Set(),
    ...patch,
  };
}

function spyActions() {
  const calls: string[] = [];
  const actions: CallCardActions = {
    approve: (card) => calls.push(`approve:${card.target.kind}`),
    approveAll: () => calls.push('approveAll'),
    press: (button, card) => calls.push(`${button}:${card.target.kind}`),
    openExecute: (id) => calls.push(`execute:${id}`),
  };
  return { calls, actions };
}

describe('the proposals', () => {
  it('«Agregar todas» counts board cards only: a change on Meta never goes in «todas»', () => {
    const { calls, actions } = spyActions();
    const cards = [fixNewModule('es'), fixNote('es'), fixChange('es'), fixPlatform('es')];
    render(<Cards.CallProposals cards={cards} view={viewOf()} actions={actions} />);
    const all = screen.getByTestId('call-approve-all');
    expect(all.textContent).toContain('Agregar todas (3)');
    fireEvent.click(all);
    expect(calls).toEqual(['approveAll']);
    expect(screen.getByText('4 por aprobar')).toBeTruthy();
  });

  it('each card quotes the call, who said it and the minute, and has two actions', () => {
    const { calls, actions } = spyActions();
    render(<Cards.CallProposals cards={[fixNewModule('es'), fixPlatform('es')]} view={viewOf()} actions={actions} />);
    const [module, platform] = screen.getAllByTestId('call-card');
    expect(within(module as HTMLElement).getByTestId('call-quote').textContent).toContain(
      '«¿Y cuántas clases de prueba nos trae cada canal?»',
    );
    expect(within(module as HTMLElement).getByTestId('call-quote').textContent).toContain('Diego · min 07:41');
    expect(within(module as HTMLElement).getByText('Lee Meta y Google')).toBeTruthy();
    fireEvent.click(within(module as HTMLElement).getByTestId('call-card-approve'));
    fireEvent.click(within(platform as HTMLElement).getByTestId('call-card-discard'));
    expect(within(platform as HTMLElement).getByTestId('call-card-approve').textContent).toContain('Aplicar en Meta');
    expect(within(platform as HTMLElement).getByText('Pasa por Ejecutar al aprobar')).toBeTruthy();
    expect(within(platform as HTMLElement).getByText('2 créditos')).toBeTruthy();
    expect(calls).toEqual(['approve:new_module', 'discard:platform_change']);
  });

  it('a viewer who may approve board cards does not get «Aplicar en Meta»; nothing to approve, no buttons', () => {
    const { actions } = spyActions();
    render(
      <Cards.CallProposals
        cards={[fixNewModule('en'), fixPlatform('en')]}
        view={viewOf(en, { canApprovePlatform: false })}
        actions={actions}
      />,
    );
    const [module, platform] = screen.getAllByTestId('call-card');
    expect(within(module as HTMLElement).queryByTestId('call-card-approve')).toBeTruthy();
    expect(within(platform as HTMLElement).queryByTestId('call-card-approve')).toBeNull();
    cleanup();
    render(<Cards.CallProposals cards={[fixNewModule('en')]} view={viewOf(en, { canApproveBoard: false })} actions={actions} />);
    expect(screen.queryByTestId('call-approve-all')).toBeNull();
    expect(screen.queryByTestId('call-card-approve')).toBeNull();
  });

  it('a daily budget says the account’s money, as its title does, never Meta’s minor units', () => {
    const { actions } = spyActions();
    render(<Cards.CallCardView card={fixBudget('es')} view={viewOf()} actions={actions} />);
    const card = screen.getByTestId('call-card');
    expect(card.textContent).toContain('$800 MXN');
    expect(card.textContent).toContain('$1200 MXN');
    expect(card.textContent).not.toContain('80000');
    expect(card.textContent).not.toContain('120000');
    cleanup();
    render(<Cards.CallCardView card={fixBudget('en')} view={viewOf(en)} actions={actions} />);
    expect(screen.getByTestId('call-card').textContent).toContain('$800 MXN');
    expect(screen.getByTestId('call-card').textContent).toContain('$1,200 MXN');
    cleanup();
    // Meta did not say the currency: the amount as said, bare, and today's is not known.
    const unknown = fixBudget('es');
    const target = unknown.target as Extract<CallCard['target'], { kind: 'platform_change' }>;
    render(
      <Cards.CallCardView
        card={{ ...unknown, target: { ...target, currency: null, after: '1200' } }}
        view={viewOf()}
        actions={actions}
      />,
    );
    expect(screen.getByTestId('call-card').textContent).not.toContain('80000');
    expect(screen.getByTestId('call-card').textContent).toContain('1200');
  });

  it('an empty call explains what will show up, in grey', () => {
    const { actions } = spyActions();
    render(<Cards.CallProposals cards={[]} view={viewOf(en)} actions={actions} />);
    expect(screen.getByTestId('call-proposals-empty').textContent).toContain('What is asked on the call shows up here in grey.');
  });
});

describe('what a card says after a tap (the re-read rule)', () => {
  const ana = fixApproval('Ana', FIX_ANA, 470);
  it('a module approved says «Agregando…» until its read lands, then «Agregado»', () => {
    const { actions } = spyActions();
    const applying = fixNewModule('es', { status: 'applying', approval: ana });
    const { rerender } = render(<Cards.CallCardView card={applying} view={viewOf()} actions={actions} />);
    expect(screen.getByTestId('call-pill').textContent).toBe('Agregando…');
    expect(screen.queryByText('Agregado')).toBeNull();
    rerender(
      <Cards.CallCardView
        card={{ ...applying, status: 'added', outcome: { reason: null, at: applying.updatedAt, confirmedBy: 'module_read' } }}
        view={viewOf()}
        actions={actions}
      />,
    );
    expect(screen.getByTestId('call-pill').textContent).toBe('Agregado');
    expect(screen.getByTestId('call-approval').textContent).toContain('Lo aprobaste tú · min 07:50');
  });

  it('a change on Meta says «Aplicado en Meta» only after Meta was read back, with «Deshacer»', () => {
    const { calls, actions } = spyActions();
    const marco = fixApproval('Marco', FIX_MARCO, 755, 'phone');
    const applying = fixPlatform('es', { status: 'applying', approval: marco });
    const { rerender } = render(<Cards.CallCardView card={applying} view={viewOf()} actions={actions} />);
    expect(screen.getByTestId('call-platform-steps').textContent).toContain('Lo aprobó Marco · min 12:35');
    expect(screen.getByText('Todavía no dice «Aplicado»: falta que Meta lo confirme al releer.')).toBeTruthy();
    expect(screen.queryByText('Aplicado en Meta')).toBeNull();
    rerender(
      <Cards.CallCardView
        card={{ ...applying, status: 'applied', outcome: { reason: null, at: applying.updatedAt, confirmedBy: 'platform_read' } }}
        view={viewOf()}
        actions={actions}
      />,
    );
    expect(screen.getByTestId('call-pill').textContent).toBe('Aplicado en Meta');
    expect(screen.getByText('Confirmado al releer Meta')).toBeTruthy();
    expect(screen.getByTestId('call-approval').textContent).toContain('Lo aprobó Marco, desde su celular · min 12:35');
    fireEvent.click(screen.getByTestId('call-card-undo'));
    fireEvent.click(screen.getByTestId('call-card-execute'));
    expect(calls).toEqual(['undo:platform_change', 'execute:00000000-0000-4000-8000-00000000e001']);
  });

  it('a failure starts with «Nada cambió» and offers to try again', () => {
    const { calls, actions } = spyActions();
    const failed = fixPlatform('es', {
      status: 'not_applied',
      approval: fixApproval('Ana', FIX_ANA, 800),
      outcome: {
        reason: { es: 'Nada cambió. La campaña sigue en revisión en Meta.', en: 'Nothing changed. The campaign is still in review on Meta.' },
        at: '2026-12-28T18:30:00.000Z',
        confirmedBy: null,
      },
    });
    render(<Cards.CallCardView card={failed} view={viewOf()} actions={actions} />);
    expect(screen.getByTestId('call-failure').textContent).toContain('Nada cambió.');
    expect(screen.getByTestId('call-pill').textContent).toBe('No se aplicó');
    fireEvent.click(screen.getByTestId('call-card-retry'));
    expect(calls).toEqual(['retry:platform_change']);
  });

  it('a module whose read failed says what happened and offers to read again, instead of its own body', () => {
    const { calls, actions } = spyActions();
    const failed = fixNewModule('es', {
      status: 'read_failed',
      moduleId: FIX_MODULE_CHANNELS,
      approval: fixApproval('Ana', FIX_ANA, 900),
      outcome: { reason: { es: 'Instagram no respondió a tiempo.', en: 'Instagram did not answer in time.' }, at: '2026-12-28T18:30:00.000Z', confirmedBy: null },
    });
    const mark = Parts.callMarksOf({ cards: [failed], view: viewOf(), actions, board: null, live: true }).get(FIX_MODULE_CHANNELS);
    expect(mark?.failed).toBe(true);
    render(
      <>
        {mark?.pill}
        {mark?.under}
      </>,
    );
    expect(screen.getByTestId('call-pill').textContent).toBe('No se pudo leer');
    expect(screen.getByTestId('call-failure').textContent).toContain('Instagram no respondió a tiempo.');
    fireEvent.click(screen.getByTestId('call-module-retry'));
    fireEvent.click(screen.getByTestId('call-module-remove'));
    expect(calls).toEqual(['retry:new_module', 'remove:new_module']);
  });

  it('a change to a module shows before and after, what it adds dashed, and what «lo» meant', () => {
    const { actions } = spyActions();
    render(<Cards.CallCardView card={fixChange('es')} view={viewOf()} actions={actions} />);
    expect(screen.getByText('Ahora')).toBeTruthy();
    expect(screen.getByText('Con el cambio')).toBeTruthy();
    expect(screen.getByText('+ TikTok')).toBeTruthy();
    expect(screen.getByTestId('call-quote').textContent).toContain('«lo» = Inversión por canal');
    expect(screen.getByTestId('call-card-approve').textContent).toContain('Cambiar');
  });
});

describe('the banner', () => {
  it('who shares sees the clock, both sources and «Detener»', () => {
    let stopped = 0;
    render(
      <Banner.CallBanner
        copy={es}
        startedAt="2026-12-28T18:15:00.000Z"
        nowMs={Date.parse('2026-12-28T18:21:30.000Z')}
        sharing
        tab={{ label: 'Revisión semanal – Meet', hasAudio: true }}
        mic={{ label: 'Micrófono', hasAudio: true }}
        levels={{ tab: 0.3, mic: 0.2 }}
        onStop={() => {
          stopped += 1;
        }}
      />,
    );
    const banner = screen.getByTestId('call-banner');
    expect(banner.textContent).toContain('Live está escuchando');
    expect(banner.textContent).toContain('06:30');
    expect(banner.textContent).toContain('Meet');
    expect(banner.textContent).toContain('Tu micrófono');
    fireEvent.click(screen.getByTestId('call-stop'));
    expect(stopped).toBe(1);
  });

  it('everyone else reads who shares, and gets no «Detener»', () => {
    render(
      <Banner.CallBanner copy={es} startedAt="2026-12-28T18:15:00.000Z" nowMs={Date.parse('2026-12-28T18:23:00.000Z')} sharing={false} sharerName="Ana" phone />,
    );
    expect(screen.getByTestId('call-banner').textContent).toContain('Ana comparte');
    expect(screen.queryByTestId('call-stop')).toBeNull();
  });

  it('a shared window with no sound turns amber: «Solo te oigo a ti», three steps and two ways out', () => {
    const pressed: string[] = [];
    render(
      <Banner.CallBanner
        copy={es}
        startedAt="2026-12-28T18:15:00.000Z"
        nowMs={Date.parse('2026-12-28T18:16:00.000Z')}
        sharing
        tab={{ label: 'zoom.us', hasAudio: false, surface: 'window' }}
        mic={{ label: 'Micrófono', hasAudio: true }}
        onlyYou="no_tab_audio"
        onStop={() => undefined}
        onChooseTab={() => pressed.push('tab')}
        onMicOnly={() => pressed.push('mic')}
      />,
    );
    expect(screen.getByTestId('call-banner').getAttribute('data-amber')).toBe('true');
    expect(screen.getByTestId('call-banner').textContent).toContain('Solo te oigo a ti');
    const fix = screen.getByTestId('call-not-hearing');
    expect(fix.textContent).toContain('No oigo a los demás');
    expect(within(fix).getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByTestId('call-choose-tab'));
    fireEvent.click(screen.getByTestId('call-mic-only'));
    expect(pressed).toEqual(['tab', 'mic']);
  });
});

describe('the close', () => {
  const added = fixNewModule('es', { status: 'added', approval: fixApproval('Ana', FIX_ANA, 470) });
  const note = fixNote('es', { status: 'added', approval: fixApproval('Ana', FIX_ANA, 650) });
  const applied = fixPlatform('es', { status: 'applied', approval: fixApproval('Marco', FIX_MARCO, 755) });

  it('counts the board, lists Meta, and the button says exactly what it will do', () => {
    const decisions: unknown[] = [];
    render(
      <Intl locale="es">
      <Close.CallCloseDialog
        copy={es}
        open
        closed={fixClosed('es', [added, note, applied])}
        boardName="Revisión semanal"
        people={[{ userId: FIX_MARCO, name: 'Marco' }]}
        saving={false}
        problem={null}
        onDecide={(decision) => decisions.push(decision)}
        onNotNow={() => undefined}
      />
      </Intl>,
    );
    const summary = screen.getByTestId('call-summary');
    expect(summary.textContent).toContain('2 aprobadas');
    expect(summary.textContent).toContain('1 módulo agregado');
    expect(summary.textContent).toContain('1 nota con fecha');
    expect(screen.getByTestId('call-summary-platform').textContent).toContain('Confirmado al releer Meta · min 12:35');
    expect(screen.getAllByTestId('call-request')).toHaveLength(2);
    expect(screen.getByText('Va a «Qué falta del cliente»')).toBeTruthy();
    const button = screen.getByTestId('call-close-decide');
    expect(button.textContent).toContain('Conservar el tablero y crear 2 tareas');
    fireEvent.click(screen.getByTestId('call-keep-archive'));
    expect(button.textContent).toContain('Archivar el tablero y crear 2 tareas');
    fireEvent.click(screen.getByTestId('call-keep-keep'));
    fireEvent.click(screen.getAllByTestId('call-request-check')[1] as HTMLElement);
    expect(button.textContent).toContain('Conservar el tablero y crear 1 tarea');
    fireEvent.change(screen.getByTestId('call-keep-name'), { target: { value: 'Revisión semanal del gimnasio' } });
    fireEvent.change(screen.getAllByTestId('call-request-date')[0] as HTMLElement, { target: { value: '2027-01-04' } });
    fireEvent.click(button);
    expect(decisions).toEqual([
      {
        tasks: [
          {
            index: 0,
            title: 'Mandar el reporte de diciembre',
            owner: { userId: FIX_ANA, name: 'Ana', side: 'team' },
            dueAt: '2027-01-04',
            instructions: 'En la llamada, Diego, min 18:40: «Mándame el reporte del mes el viernes.»',
          },
        ],
        board: { action: 'keep', name: 'Revisión semanal del gimnasio' },
      },
    ]);
  });

  const filed = (lang: 'es' | 'en'): CallLiveCloseResponse => {
    const ended = fixClosed(lang, [added]);
    return {
      ...ended,
      call: {
        id: '00000000-0000-4000-8000-00000000d001',
        brandId: ended.stream.brandId,
        title: ended.stream.title,
        source: 'paste',
        format: 'txt',
        occurredAt: ended.stream.startedAt,
        status: 'extracted',
        createdBy: FIX_ANA,
        createdAt: ended.stream.startedAt,
      },
    };
  };
  const kept: CallTranscriptResponse = {
    state: 'kept',
    title: 'Revisión semanal',
    startedAt: '2026-12-28T18:15:00.000Z',
    retainDays: null,
    lines: [
      { atSeconds: 461, side: 'client', speaker: 'Diego', text: '¿Y cuántas clases de prueba nos trae cada canal?' },
      { atSeconds: 470, side: 'agency', speaker: null, text: 'Lo agrego al tablero.' },
    ],
  };

  it('«Ver la transcripción» opens the stored transcript, read-only, with who spoke and the minute', () => {
    render(
      <Intl locale="es">
        <Close.CallCloseDialog
          copy={es}
          open
          closed={filed('es')}
          boardName="Revisión semanal"
          people={[]}
          saving={false}
          problem={null}
          transcript={{ data: kept, isError: false }}
          onDecide={() => undefined}
          onNotNow={() => undefined}
        />
      </Intl>,
    );
    expect(screen.getByText('La transcripción queda guardada con la llamada.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('call-see-transcript'));
    const view = screen.getByTestId('call-transcript');
    const lines = within(view).getAllByTestId('call-transcript-line');
    expect(lines.map((line) => line.textContent)).toEqual([
      'min 07:41Diego¿Y cuántas clases de prueba nos trae cada canal?',
      'min 07:50AgenciaLo agrego al tablero.',
    ]);
    expect(view.textContent).toContain('Solo lectura');
    expect(within(view).queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByTestId('call-transcript-back'));
    expect(screen.getByTestId('call-summary')).toBeTruthy();
    expect(screen.queryByTestId('call-transcript')).toBeNull();
  });

  it('when retention removed the transcript, the link says so instead', () => {
    render(
      <Intl locale="en">
        <Close.CallCloseDialog
          copy={en}
          open
          closed={filed('en')}
          boardName="Weekly review"
          people={[]}
          saving={false}
          problem={null}
          transcript={{ data: { state: 'gone', retainDays: 30 }, isError: false }}
          onDecide={() => undefined}
          onNotNow={() => undefined}
        />
      </Intl>,
    );
    expect(screen.queryByTestId('call-see-transcript')).toBeNull();
    expect(screen.getByTestId('call-transcript-gone').textContent).toBe(
      'The transcript is no longer saved: transcripts are kept 30 days.',
    );
  });

  it('says the brand’s retention in its setting’s own words, not in days', () => {
    expect(es.transcriptGone(90)).toBe('La transcripción ya no está guardada: se guarda 3 meses.');
    expect(es.transcriptGone(14)).toBe('La transcripción ya no está guardada: se guarda 2 semanas.');
    expect(en.transcriptGone(365)).toBe('The transcript is no longer saved: transcripts are kept 1 year.');
    expect(es.transcriptGone(null)).toBe('La transcripción ya no está guardada.');
  });

  it('with nothing asked off-card the button only keeps or archives the board', () => {
    const closed = { ...fixClosed('en', [added]), requests: [] };
    render(
      <Intl locale="en">
        <Close.CallCloseDialog copy={en} open closed={closed} boardName="Weekly review" people={[]} saving={false} problem={null} onDecide={() => undefined} onNotNow={() => undefined} />
      </Intl>,
    );
    expect(screen.getByText('Everything asked had its card.')).toBeTruthy();
    expect(screen.getByTestId('call-close-decide').textContent).toContain('Keep the board');
  });
});

describe('the kept board', () => {
  it('between calls: «Tablero conservado», «Actualizar», and that it only reads', () => {
    let refreshed = 0;
    const view = fixBoardView('es');
    render(
      <Parts.CallBoardLede
        copy={es}
        name={view.board.name}
        live={null}
        board={view.board}
        viewers={[]}
        leftover={view.leftover}
        progress={{ updated: 4, reading: 1, failed: 1 }}
        refreshing
        canRefresh
        onRefresh={() => {
          refreshed += 1;
        }}
        waiting={0}
        approveAll={0}
      />,
    );
    const lede = screen.getByTestId('call-board-lede');
    expect(lede.getAttribute('data-mode')).toBe('kept');
    expect(lede.textContent).toContain('Tablero conservado');
    expect(lede.textContent).toContain('De la llamada del lun 28 dic');
    expect(screen.getByTestId('call-board-progress').textContent).toContain('Actualizando: 4 actualizados · 1 leyendo · 1 no se pudo leer');
    expect(lede.textContent).toContain('«Actualizar» solo vuelve a leer los datos: no cambia nada en tus cuentas.');
    expect(screen.queryByTestId('call-leftover-strip')).toBeNull();
    fireEvent.click(screen.getByTestId('call-board-refresh'));
    expect(refreshed).toBe(0);
  });

  it('during the next call: the leftover in one line, and the legend with «Agregar todas»', () => {
    const view = fixBoardView('es');
    let all = 0;
    render(
      <Parts.CallBoardLede
        copy={es}
        name={view.board.name}
        live={{ title: 'Revisión semanal', startedAt: '2027-01-04T18:15:00.000Z' }}
        board={view.board}
        viewers={[{ userId: FIX_ANA, name: 'Ana López' }]}
        leftover={view.leftover}
        progress={view.progress}
        refreshing={false}
        canRefresh
        waiting={2}
        approveAll={2}
        onApproveAll={() => {
          all += 1;
        }}
      />,
    );
    expect(screen.getByTestId('call-board-lede').getAttribute('data-mode')).toBe('kept-live');
    const strip = screen.getByTestId('call-leftover-strip');
    expect(strip.textContent).toContain('Lo que quedó la vez pasada');
    expect(strip.textContent).toContain('Conseguir fotos nuevas de la clase de HIIT · Diego');
    expect(strip.textContent).toContain('todavía no');
    expect(screen.getByTestId('call-legend').textContent).toContain('De la llamada del 28 dic, releído al empezar');
    expect(screen.queryByTestId('call-board-refresh')).toBeNull();
    fireEvent.click(screen.getByTestId('call-approve-all'));
    expect(all).toBe(1);
  });

  it('each module says what changed since the last call; «Actualizado» only after a refresh', () => {
    const { actions } = spyActions();
    const opened = fixBoardView('es');
    const marks = Parts.callMarksOf({ cards: [], view: viewOf(), actions, board: opened, live: false });
    render(
      <>
        <div data-testid="spend">{marks.get(FIX_MODULE_SPEND)?.foot}</div>
        <div data-testid="channels">
          {marks.get(FIX_MODULE_CHANNELS)?.pill}
          {marks.get(FIX_MODULE_CHANNELS)?.foot}
        </div>
      </>,
    );
    expect(screen.getByTestId('spend').textContent).toContain('desde la última llamada:');
    expect(screen.getByTestId('spend').textContent).toContain('mes nuevo');
    // The month turned and its close was not read yet: never the old value as if it were now.
    expect(screen.getByTestId('spend').textContent).toContain('Cómo cerró diciembre se lee con «Actualizar».');
    expect(screen.getByTestId('spend').textContent).not.toContain('El 28 dic:');
    expect(screen.getByTestId('channels').textContent).toContain('+12%');
    expect(screen.getByTestId('channels').textContent).not.toContain('Actualizado');
    cleanup();
    const refreshed = fixBoardView('es', {}, { refreshedAt: '2026-12-31T15:00:00.000Z' });
    const after = Parts.callMarksOf({ cards: [], view: viewOf(), actions, board: refreshed, live: false });
    render(<div data-testid="channels">{after.get(FIX_MODULE_CHANNELS)?.pill}</div>);
    expect(screen.getByTestId('channels').textContent).toContain('Actualizado');
  });

  it('«mes nuevo» says how the last month closed, read for its dates, never the old value as now', () => {
    const { actions } = spyActions();
    const closed = {
      moduleId: FIX_MODULE_SPEND,
      month: '2026-12',
      status: 'ready' as const,
      figure: { label: 'Inversión', value: 185_900, unit: 'currency' as const, currency: 'USD' },
      readAt: '2027-01-04T18:16:00.000Z',
    };
    const board = fixBoardView('es');
    const withClose = {
      ...board,
      changes: board.changes.map((c) =>
        c.moduleId === FIX_MODULE_SPEND ? { ...c, change: { kind: 'new_month' as const, month: '2027-01', closed } } : c,
      ),
    };
    const marks = Parts.callMarksOf({ cards: [], view: viewOf(), actions, board: withClose, live: false });
    render(<div data-testid="spend">{marks.get(FIX_MODULE_SPEND)?.foot}</div>);
    const spend = screen.getByTestId('spend').textContent ?? '';
    expect(spend).toContain('mes nuevo');
    expect(spend).toContain('Diciembre cerró en $185,900 USD.');
    expect(spend).toContain('El 28 dic iba en $6,300 USD.');
    expect(spend).not.toContain('El 28 dic: ');
    cleanup();

    // Not read yet (or it failed): it says so, and still never shows the old value as the month's.
    const later = Parts.callMarksOf({ cards: [], view: viewOf(en), actions, board: fixBoardView('en'), live: false });
    render(<div data-testid="spend">{later.get(FIX_MODULE_SPEND)?.foot}</div>);
    expect(screen.getByTestId('spend').textContent).toContain('How December closed is read with “Update”.');
    expect(screen.getByTestId('spend').textContent).not.toContain('On Dec 28: ');
    cleanup();
    const failed = {
      ...board,
      changes: board.changes.map((c) =>
        c.moduleId === FIX_MODULE_SPEND
          ? { ...c, change: { kind: 'new_month' as const, month: '2027-01', closed: { ...closed, status: 'unavailable' as const, figure: null } } }
          : c,
      ),
    };
    const broken = Parts.callMarksOf({ cards: [], view: viewOf(), actions, board: failed, live: false });
    render(<div data-testid="spend">{broken.get(FIX_MODULE_SPEND)?.foot}</div>);
    expect(screen.getByTestId('spend').textContent).toContain('No se pudo leer cómo cerró diciembre.');
  });

  it('a module whose connection expired offers «Volver a conectar TikTok» and «Volver a leer», not the grid notice', () => {
    const { actions } = spyActions();
    const readAgain: string[] = [];
    const board = fixBoardView('es', {}, { refreshedAt: '2026-12-31T15:00:00.000Z' });
    const expired = {
      ...board,
      changes: board.changes.map((c) =>
        c.moduleId === FIX_MODULE_CHANNELS
          ? {
              ...c,
              status: 'missing' as const,
              after: null,
              change: {
                kind: 'no_new_data' as const,
                reason: 'TikTok pide volver a conectar la cuenta.',
                reconnect: { platform: 'TikTok', href: '/settings?section=integrations&platform=tiktok' },
              },
            }
          : c,
      ),
    };
    const marks = Parts.callMarksOf({
      cards: [],
      view: viewOf(),
      actions,
      board: expired,
      live: false,
      onReadAgain: (moduleId) => readAgain.push(moduleId),
    });
    const mark = marks.get(FIX_MODULE_CHANNELS);
    expect(mark?.failed).toBe(true);
    render(
      <Intl locale="es">
        <div data-testid="channels">
          {mark?.pill}
          {mark?.under}
          {mark?.foot}
        </div>
      </Intl>,
    );
    const channels = screen.getByTestId('channels');
    expect(channels.textContent).toContain('No se pudo leer');
    expect(within(channels).getByTestId('call-failure').textContent).toContain('TikTok pide volver a conectar la cuenta.');
    const reconnect = within(channels).getByTestId('call-module-reconnect');
    expect(reconnect.textContent).toBe('Volver a conectar TikTok');
    expect(reconnect.getAttribute('href')).toContain('/settings?section=integrations&platform=tiktok');
    fireEvent.click(within(channels).getByTestId('call-module-read-again'));
    expect(readAgain).toEqual([FIX_MODULE_CHANNELS]);
    expect(channels.textContent).toContain('sin dato nuevo');
    // A read that failed for another reason keeps the grid's own notice.
    const other = Parts.callMarksOf({
      cards: [],
      view: viewOf(),
      actions,
      board: {
        ...board,
        changes: board.changes.map((c) =>
          c.moduleId === FIX_MODULE_CHANNELS
            ? { ...c, status: 'unavailable' as const, after: null, change: { kind: 'no_new_data' as const, reason: 'Meta no respondió.' } }
            : c,
        ),
      },
      live: false,
    });
    expect(other.get(FIX_MODULE_CHANNELS)?.failed).toBeFalsy();
  });

  it('a cost going down is good, and a note is never read again', () => {
    render(
      <>
        <Parts.ChangeChip change={{ kind: 'delta', percent: -8, good: true }} copy={es} />
        <Parts.ChangeChip change={{ kind: 'no_baseline' }} copy={es} />
        <Parts.ChangeChip change={{ kind: 'reading' }} copy={en} />
        <Parts.KeptNotes board={fixBoardView('es').board} copy={es} live={false} />
      </>,
    );
    const chips = screen.getAllByTestId('call-change');
    expect(chips.map((chip) => chip.textContent)).toEqual(['−8%', 'sin comparación', 'reading…']);
    expect(screen.getByTestId('call-kept-note').textContent).toContain('Las notas no se releen');
  });
});

describe('the start dialog', () => {
  const devices = {
    pickTab: async () => null,
    openMic: async () => null,
    listMics: async () => [],
    meter: () => ({ level: () => 0, stop: () => undefined }),
  };
  it('offers the kept board first, marked and pre-selected, with what was left last time', async () => {
    const started: unknown[] = [];
    const view = fixBoardView('es');
    render(
      <Intl locale="es">
      <Start.CallStartDialog
        copy={es}
        open
        onOpenChange={() => undefined}
        boards={[{ ...view.board, moduleCount: 6 }]}
        openBoard={null}
        leftoverOf={() => view.leftover}
        transcribes
        problem={null}
        starting={false}
        onStart={(input) => started.push(input)}
        devices={devices}
      />
      </Intl>,
    );
    const choices = screen.getAllByTestId('call-start-where');
    expect(choices.map((choice) => choice.getAttribute('data-kind'))).toEqual(['kept', 'new']);
    expect(choices[0]?.textContent).toContain('Conservado');
    expect(choices[0]?.textContent).toContain('De la llamada del lun 28 dic · 6 módulos y 1 nota');
    expect(choices[0]?.textContent).toContain('Al empezar, Live vuelve a leer los 6 módulos.');
    expect((within(choices[0] as HTMLElement).getByRole('radio') as HTMLInputElement).checked).toBe(true);
    const leftover = screen.getByTestId('call-start-leftover');
    expect(leftover.textContent).toContain('1 hechas');
    expect(leftover.textContent).toContain('era para el jue 31 dic');
    expect(screen.getByText('Antes de empezar, avísales a todos en la llamada que Live está escuchando.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('call-start-go'));
    await waitFor(() => expect(started).toHaveLength(1));
    expect(started[0]).toMatchObject({ title: 'Revisión semanal', canvasId: FIX_CANVAS, tab: null, mic: null });
  });

  it('without a kept board: a new board in a select, and no transcriber means no start', () => {
    render(
      <Intl locale="en">
      <Start.CallStartDialog
        copy={en}
        open
        onOpenChange={() => undefined}
        boards={[]}
        openBoard={null}
        leftoverOf={() => null}
        transcribes={false}
        problem={null}
        starting={false}
        onStart={() => undefined}
        devices={devices}
      />
      </Intl>,
    );
    expect(screen.getByTestId('call-start-where-select').textContent).toContain('A new board: “Live · Weekly review”');
    expect((screen.getByTestId('call-start-go') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("This browser can't transcribe speech. Use Chrome or Edge on a computer.")).toBeTruthy();
  });
});

function layerApi(cards: CallCard[], approve: CallLiveApi['approve']) {
  let held: CallCardsResponse = fixCards('es', cards);
  const api = {
    listLive: async () => ({ streams: [fixStream()] }),
    boards: async () => ({ boards: [] }),
    cards: async () => held,
    approve,
    approveAll: async () => ({ approved: [], skipped: [] }),
    press: async () => ({ card: cards[0] }),
  } as unknown as CallLiveApi;
  return {
    api,
    setCards: (next: CallCard[]) => {
      held = fixCards('es', next);
    },
  };
}

function LayerHarness({ api, children }: { api: CallLiveApi; children?: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const session = Session.createCallLiveSession({ api, transcriber: null });
  return (
    <Intl locale="es">
      <QueryClientProvider client={client}>
        <Hooks.CallLiveDeps api={api} session={session}>
          <Layer.CallBoardLayer
            brandId="00000000-0000-4000-8000-0000000000a1"
            canvasId={FIX_CANVAS}
            canvasName="En vivo · Revisión semanal"
            readerId={FIX_MARCO}
            phone={false}
            onOpenCanvas={() => undefined}
          >
            <Slots />
            {children}
          </Layer.CallBoardLayer>
        </Hooks.CallLiveDeps>
      </QueryClientProvider>
    </Intl>
  );
}

function Slots() {
  const slots = Context.useCallCanvasSlots();
  return (
    <>
      <div data-testid="slot-lede">{slots?.lede}</div>
      <div data-testid="slot-after">{slots?.after(new Set())}</div>
    </>
  );
}

describe('the call board on another person’s computer', () => {
  it('a watcher sees the call, and a late tap says who got there first (nothing done twice)', async () => {
    const card = fixNewModule('es');
    const winner = { ...card, status: 'applying' as const, approval: fixApproval('Ana', FIX_ANA, 470) };
    const { api } = layerApi([card], async () => ({ outcome: 'already', card: winner, firstBy: winner.approval, reason: null }));
    render(<LayerHarness api={api} />);
    await waitFor(() => expect(screen.getByTestId('call-board-lede').textContent).toContain('En vivo · Revisión semanal · lun 28 dic'));
    await waitFor(() => expect(screen.getByTestId('call-banner').textContent).toContain('Ana comparte'));
    expect(screen.queryByTestId('call-stop')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('call-card-approve')).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByTestId('call-card-approve'));
    });
    await waitFor(() =>
      expect(toasts.map((toast) => toast.title)).toContain('Tu clic llegó después: ya lo había aprobado Ana. No se agregó dos veces.'),
    );
  });

  it('someone else’s approval reaches everyone, with who approved and from where', async () => {
    const card = fixNewModule('es');
    const { api, setCards } = layerApi([card], async () => {
      throw new Error('not used');
    });
    render(<LayerHarness api={api} />);
    await waitFor(() => expect(screen.getByTestId('call-card-approve')).toBeTruthy());
    setCards([{ ...card, status: 'applying', approval: fixApproval('Ana', FIX_ANA, 470, 'phone') }]);
    await waitFor(() => expect(toasts.map((toast) => toast.title)).toContain('Ana aprobó «Clases de prueba por canal»'), { timeout: 4_000 });
    expect(toasts.find((toast) => toast.title.startsWith('Ana aprobó'))?.description).toBe('desde su celular');
  });
});
