import { describe, expect, it } from 'bun:test';
import {
  MARCA_ROSA_PORTFOLIOS,
  MARCA_UNO_PORTFOLIOS,
  portfolioWith,
} from '../opps/__fixtures__/portfolios';
import {
  MARCA_ROSA_RECOMMENDATIONS,
  MARCA_UNO_SIZED_AND_UNSIZED,
} from './__fixtures__/recommendations';
import {
  CHECKLIST_MISSING,
  checklistCsv,
  checklistFileName,
  checklistItemsOf,
  checklistViewOf,
} from './checklistModel';

const [PINK] = MARCA_ROSA_PORTFOLIOS;
if (!PINK) throw new Error('fixture lost Marca Rosa');
const MARCA_UNO_AUTOPILOT = MARCA_UNO_PORTFOLIOS[1];
if (!MARCA_UNO_AUTOPILOT) throw new Error('fixture lost Marca Uno');

describe('checklistViewOf', () => {
  it('counts the pending recommendations of the portfolios the client applies', () => {
    const view = checklistViewOf(MARCA_ROSA_PORTFOLIOS);
    expect(view).toMatchObject({ state: 'ready', open: 9 });
    if (view.state !== 'ready') return;
    expect(view.portfolios.map((portfolio) => portfolio.name)).toEqual([
      'Evento Webinar 29 Octubre',
    ]);
  });

  it('leaves out portfolios Continuum writes itself, observing ones and inactive ones', () => {
    const rows = [
      ...MARCA_UNO_PORTFOLIOS,
      portfolioWith(PINK, { id: crypto.randomUUID(), apply_mode: 'observe' }),
      portfolioWith(PINK, { id: crypto.randomUUID(), status: 'paused' }),
      PINK,
    ];
    const view = checklistViewOf(rows);
    expect(view).toMatchObject({ state: 'ready', open: 9 });
  });

  it('is ready at zero when the client portfolio has nothing pending', () => {
    expect(checklistViewOf([portfolioWith(PINK, { pending_recommendations: 0 })])).toMatchObject({
      state: 'ready',
      open: 0,
    });
  });

  it('is missing when no portfolio recommends changes for the client', () => {
    expect(checklistViewOf(MARCA_UNO_PORTFOLIOS)).toEqual({ state: 'missing' });
    expect(checklistViewOf([])).toEqual({ state: 'missing' });
    expect(CHECKLIST_MISSING).toContain('Optimizer');
  });
});

describe('checklistItemsOf', () => {
  it('turns each pending recommendation into an item with its stored words', () => {
    const items = checklistItemsOf(MARCA_ROSA_RECOMMENDATIONS, PINK, null);
    expect(items).toHaveLength(9);
    const checklist = items.find((item) => item.id === 'ec958978-0128-4b67-98a0-524da567d762');
    expect(checklist).toMatchObject({
      portfolioName: 'Evento Webinar 29 Octubre',
      detail:
        "Of the 3 actions agreed with the client, 2 show in Google's change history and 1 does not yet. The client runs this account: this is a recommendation to hand over, nothing here changes it.",
      impact: null,
    });
    expect(checklist?.title.length).toBeGreaterThan(0);
    for (const item of items) expect(item.title.trim()).not.toBe('');
  });

  it('shows impact only where the row carries it, in money per day', () => {
    const items = checklistItemsOf(MARCA_UNO_SIZED_AND_UNSIZED, MARCA_UNO_AUTOPILOT, null);
    expect(items.map((item) => item.impact)).toEqual(['$2,260 MXN/day', null]);
  });

  it('leaves out a recommendation already decided', () => {
    const [first, ...rest] = MARCA_ROSA_RECOMMENDATIONS;
    if (!first) throw new Error('fixture empty');
    const items = checklistItemsOf([{ ...first, status: 'approved' }, ...rest], PINK, null);
    expect(items).toHaveLength(8);
  });
});

describe('the exported checklist', () => {
  it('is a CSV with one row per item: portfolio, item, why and impact as stored', () => {
    const items = checklistItemsOf(MARCA_UNO_SIZED_AND_UNSIZED, MARCA_UNO_AUTOPILOT, null);
    const lines = checklistCsv(items).trimEnd().split('\r\n');
    expect(lines[0]).toBe('Portfolio,Item,Why,Impact per day,Raised');
    expect(lines).toHaveLength(3);
    expect(lines[1]?.startsWith('Conversaciones Whatsapp,')).toBe(true);
    expect(lines[1]).toContain(
      '"Efficiency mode left $2,260 MXN of the $3,159 MXN pool unallocated (72%)',
    );
    expect(lines[1]).toContain(',"$2,260 MXN/day",2026-11-03');
    expect(lines[2]?.endsWith(',,2026-11-03')).toBe(true);
  });

  it('quotes commas, quotes and line breaks so the file opens as written', () => {
    const csv = checklistCsv([
      {
        id: '1',
        portfolioName: 'A, "B"',
        title: 'Line\nbreak',
        detail: null,
        impact: null,
        raisedOn: null,
      },
    ]);
    expect(csv.split('\r\n')[1]).toBe('"A, ""B""","Line\nbreak",,,');
  });

  it('names the file after the brand and the day', () => {
    expect(checklistFileName('Marca Rosa', new Date('2026-11-03T20:00:00Z'))).toBe(
      'marca-rosa-client-checklist-2026-11-03.csv',
    );
    expect(checklistFileName(null, new Date('2026-11-03T20:00:00Z'))).toBe(
      'client-checklist-2026-11-03.csv',
    );
  });
});

// The exported checklist goes to the client: a Spanish brand's file is in Spanish (2026-12-30).
describe('the exported checklist in the brand language', () => {
  it('heads and names a Spanish brand’s file in Spanish', () => {
    expect(checklistCsv([], 'es')).toBe('Cartera,Acción,Por qué,Impacto por día,Propuesta el\r\n');
    expect(checklistFileName('Marca Rosa', new Date('2026-11-03T20:00:00Z'), 'es')).toBe(
      'marca-rosa-lista-del-cliente-2026-11-03.csv',
    );
  });
});
