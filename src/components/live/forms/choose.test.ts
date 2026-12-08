// The chooser: every form that fits a shape is a candidate, the best-ranked wins, and on one
// canvas no form repeats while another candidate is free — so two rankings side by side draw two
// different ways. Run against the recorded payloads, it also says how much of the recorded catalog
// draws as a form at all.

import { describe, expect, it } from 'bun:test';
import { moduleOf, RECORDED } from '../archetypes/__fixtures__';
import { assignForms, candidatesFor, chooseForm, LIVE_FORMS, shapeOfModule } from './choose';

describe('the form registry', () => {
  it('has unique ids', () => {
    const ids = LIVE_FORMS.map((form) => form.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('chooseForm', () => {
  const modules = RECORDED.filter((entry) => entry.envelope.status === 'ready').map((entry) =>
    moduleOf(entry),
  );

  it('finds a form for every recorded module that has a shape', () => {
    // A lone figure with no trend, target or change is already a big number: its own renderer
    // (metric hero) draws it, so no form is required there.
    for (const module of modules) {
      const shape = shapeOfModule(module);
      if (!shape || shape.kind === 'figure') continue;
      expect({ type: module.type, form: chooseForm(shape)?.id ?? null }).not.toEqual({
        type: module.type,
        form: null,
      });
    }
  });

  it('never repeats a form on one canvas while another candidate fits', () => {
    const assigned = assignForms(modules);
    const used = new Map<string, number>();
    for (const module of modules) {
      const id = assigned.get(module.id);
      if (!id) continue;
      const shape = shapeOfModule(module);
      if (!shape) continue;
      const free = candidatesFor(shape).some((form) => !used.has(form.id));
      if ((used.get(id) ?? 0) > 0) expect(free).toBe(false);
      used.set(id, (used.get(id) ?? 0) + 1);
    }
  });

  it('is deterministic for the same canvas', () => {
    expect([...assignForms(modules)]).toEqual([...assignForms(modules)]);
  });
});
