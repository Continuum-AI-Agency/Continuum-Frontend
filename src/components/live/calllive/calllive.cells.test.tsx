// A call's card drawn beside the module the call was talking about (screen 12): the card goes right
// after that module, in that module's section, in the grid's own reading order — and a card whose
// module is not on the board stays in «Propuestas de la llamada». Neutral fixtures only.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveModule } from '@continuum/contracts';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { solveLiveStream, streamOrder } from '../layout/solver';
import { liveModule, moduleId } from '../shell/__fixtures__/canvas';
import { fixNewModule, fixNote } from './__fixtures__/calls';
import type { CallCardActions, CallCardsView } from './CallCards';
import { callLiveCopy } from './copy';

let Context: typeof import('./CallCanvasContext');
let Grid: typeof import('../layout/LiveGrid');
let Cards: typeof import('./CallCards');
let dashboard: Record<string, unknown>;
beforeAll(async () => {
  Context = await import('./CallCanvasContext');
  Grid = await import('../layout/LiveGrid');
  Cards = await import('./CallCards');
  dashboard = (await import('../../../../messages/dashboard/en.json')).default;
}, 30_000);

afterEach(cleanup);

// Seeded modules (not a turn's answer), so they sit in their family's section, not the lead.
const seeded = (n: number, patch: Partial<LiveModule> = {}) =>
  liveModule(n, { origin: 'system', turn: 0, archetype: 'table', ...patch });
const A = seeded(1);
const B = seeded(2);
const C = seeded(3);
const D = seeded(4);
const modules = [A, B, C, D];
const order = modules.map((module) => module.id);

describe('a card beside its module', () => {
  it('goes right after the module it is about, in that module’s section, and only when it is there', () => {
    const cells = [
      { cardId: 'note', moduleId: B.id, node: null },
      { cardId: 'gone', moduleId: moduleId(99), node: null },
    ];
    const laid = Context.callCellsInto(modules, cells);
    const cellId = Context.callCellId('note');
    expect([...laid.beside]).toEqual([[cellId, B.id]]);
    expect([...laid.placed]).toEqual(['note']);
    expect(laid.extra.map((module) => module.id)).toEqual([cellId]);
    expect(laid.extra[0]).toMatchObject({ size: 'M', locked: true, pinned: false, turn: 0 });
    expect(laid.cells.get(cellId)?.cardId).toBe('note');

    const stream = solveLiveStream([...modules, ...laid.extra], order, () => null, {
      headline: false,
      beside: laid.beside,
    });
    expect(streamOrder(stream)).toEqual([A.id, B.id, cellId, C.id, D.id]);
    const sectionOf = (id: string) => stream.sections.find((s) => s.placements.some((p) => p.id === id))?.key;
    expect(sectionOf(cellId)).toBe(sectionOf(B.id));
    // Beside it in the same row: A, B and the card are M (4 columns each).
    const placement = (id: string) => stream.sections.flatMap((s) => s.placements).find((p) => p.id === id);
    expect(placement(cellId)?.row).toBe(placement(B.id)?.row);
  });

  it('changes nothing when no card is about a module on the board', () => {
    const laid = Context.callCellsInto(modules, [{ cardId: 'gone', moduleId: moduleId(99), node: null }]);
    expect(laid.extra).toEqual([]);
    expect(laid.beside.size).toBe(0);
    expect(laid.placed.size).toBe(0);
    const plain = solveLiveStream(modules, order, () => null, { headline: false });
    expect(solveLiveStream(modules, order, () => null, { headline: false, beside: laid.beside })).toEqual(plain);
  });

  it('stays with its module in the key figures and among the latest answer’s modules too', () => {
    const figure = liveModule(5, { archetype: 'metric_hero', size: 'S' });
    const answer = liveModule(6, { turn: 7, archetype: 'table' });
    const others = [liveModule(7, { turn: 7, archetype: 'table' }), liveModule(8, { turn: 7, archetype: 'table' })];
    const all = [...modules, figure, answer, ...others];
    const laid = Context.callCellsInto(all, [
      { cardId: 'kpi', moduleId: figure.id, node: null },
      { cardId: 'lead', moduleId: answer.id, node: null },
    ]);
    const ids = all.map((module) => module.id);
    const plain = solveLiveStream(all, ids, () => null, { headline: false });
    const stream = solveLiveStream([...all, ...laid.extra], ids, () => null, { headline: false, beside: laid.beside });
    const keyOf = (s: typeof stream, id: string) => s.sections.find((x) => x.placements.some((p) => p.id === id))?.key;
    expect(keyOf(stream, Context.callCellId('kpi'))).toBe('kpis');
    expect(keyOf(stream, Context.callCellId('lead'))).toBe('lead');
    // The real modules keep the sections they had: a card never pushes one out of the lead.
    for (const id of ids) expect(keyOf(stream, id)).toBe(keyOf(plain, id) as string);
    const reading = streamOrder(stream);
    expect(reading.indexOf(Context.callCellId('lead'))).toBe(reading.indexOf(answer.id) + 1);
  });

  it('draws in the grid next to its module, and leaves the proposals', () => {
    const cellId = Context.callCellId('note');
    const laid = Context.callCellsInto(modules, [
      { cardId: 'note', moduleId: B.id, node: <p data-testid="beside">la nota</p> },
    ]);
    const all = [...modules, ...laid.extra];
    const stream = solveLiveStream(all, order, () => null, { headline: false, beside: laid.beside });
    render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboard }}>
        <Grid.LiveGrid
          stream={stream}
          modules={all}
          renderModule={(module) => laid.cells.get(module.id)?.node ?? <p>{module.title}</p>}
        />
      </NextIntlClientProvider>,
    );
    const cells = screen.getAllByTestId('live-cell');
    const ids = cells.map((cell) => cell.getAttribute('data-module-id'));
    expect(ids.indexOf(cellId)).toBe(ids.indexOf(B.id) + 1);
    const section = cells[ids.indexOf(cellId)]?.closest('[data-testid="live-canvas-section"]') as HTMLElement;
    expect(within(section).getByTestId('beside').textContent).toBe('la nota');
    expect(within(section).getByText(B.title)).toBeTruthy();
  });

  it('«Propuestas de la llamada» leaves out the cards drawn beside a module, and still counts them', () => {
    const copy = callLiveCopy('es');
    const view: CallCardsView = {
      copy,
      locale: 'es',
      me: null,
      canApproveBoard: true,
      canApprovePlatform: true,
      busy: new Set(),
    };
    const actions: CallCardActions = { approve: () => undefined, approveAll: () => undefined, press: () => undefined };
    const note = fixNote('es');
    const module = fixNewModule('es');
    const { rerender } = render(
      <Cards.CallProposals cards={[note, module]} view={view} actions={actions} beside={new Set([note.id])} />,
    );
    expect(screen.getAllByTestId('call-card').map((card) => card.getAttribute('data-card-id'))).toEqual([module.id]);
    expect(screen.getByText('2 por aprobar')).toBeTruthy();
    expect(screen.getByTestId('call-approve-all').textContent).toContain('Agregar todas (2)');
    // Every card beside a module: the header stays (and «Agregar todas»), with no empty hint.
    rerender(
      <Cards.CallProposals cards={[note, module]} view={view} actions={actions} beside={new Set([note.id, module.id])} />,
    );
    expect(screen.queryAllByTestId('call-card')).toHaveLength(0);
    expect(screen.queryByTestId('call-proposals-empty')).toBeNull();
    expect(screen.getByTestId('call-approve-all')).toBeTruthy();
    // On a kept board during a call the header above already offers «Agregar todas»: nothing left here.
    rerender(
      <Cards.CallProposals
        cards={[note, module]}
        view={view}
        actions={actions}
        approveAllHere={false}
        beside={new Set([note.id, module.id])}
      />,
    );
    expect(screen.queryByTestId('call-proposals')).toBeNull();
  });
});
