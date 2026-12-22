// A module's content size, from its envelope: shape → the form that draws it → what that form
// needs. Run against the recorded payloads, so it covers what the canvas really draws.

import { describe, expect, it } from 'bun:test';
import { moduleOf, pendingModuleOf, RECORDED, recordedOf } from '../archetypes/__fixtures__';
import { candidatesFor, chooseForm, shapeOfModule } from './choose';
import { FORM_SPANS } from './prefers';
import { contentSizeOf } from './size';

const ready = RECORDED.filter((entry) => entry.envelope.status === 'ready').map((entry) =>
  moduleOf(entry),
);

describe('contentSizeOf', () => {
  it('is what the chosen form declares for the module shape', () => {
    let checked = 0;
    for (const module of ready) {
      const shape = shapeOfModule(module);
      const form = shape ? chooseForm(shape) : null;
      if (!shape || !form?.prefers) continue;
      expect(contentSizeOf(module)).toEqual(form.prefers(shape));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('follows the form the canvas drew the module with', () => {
    const module = ready.find((candidate) => {
      const shape = shapeOfModule(candidate);
      return shape !== null && candidatesFor(shape).filter((form) => form.prefers).length >= 2;
    });
    if (!module) throw new Error('no module with two sized forms');
    const shape = shapeOfModule(module);
    if (!shape) throw new Error('no shape');
    const second = candidatesFor(shape).filter((form) => form.prefers)[1];
    if (!second?.prefers) throw new Error('no second form');
    expect(contentSizeOf(module, second.id)).toEqual(second.prefers(shape));
    // A form that does not draw this shape is ignored for the best one.
    expect(contentSizeOf(module, 'not-a-form')).toEqual(contentSizeOf(module));
  });

  it('is unknown while a read is pending, and for content no rule covers', () => {
    expect(contentSizeOf(pendingModuleOf('timeseries'))).toBeNull();
    const narrative = recordedOf('narrative', 'ready')[0];
    if (!narrative) throw new Error('no recorded narrative');
    expect(contentSizeOf(moduleOf(narrative))).toBeNull();
  });

  it('sizes a table no form draws by its columns', () => {
    const tables = recordedOf('table', 'ready')
      .map((entry) => moduleOf(entry))
      .filter((module) => shapeOfModule(module) === null);
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(contentSizeOf(table)).toMatchObject({ grows: 'x', minCols: 4 });
    }
  });

  it('every recorded content size is in canvas spans and deterministic', () => {
    const spans = new Set<number>(FORM_SPANS);
    for (const module of ready) {
      const need = contentSizeOf(module);
      expect(contentSizeOf(module)).toEqual(need);
      if (!need) continue;
      expect(spans.has(need.minCols)).toBe(true);
      expect(spans.has(need.idealCols)).toBe(true);
      expect(need.idealCols).toBeGreaterThanOrEqual(need.minCols);
    }
  });
});
