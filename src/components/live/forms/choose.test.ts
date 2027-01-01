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

  it('never repeats a form on one canvas while another candidate fits, pictures aside', () => {
    const assigned = assignForms(modules);
    const used = new Map<string, number>();
    for (const module of modules) {
      const id = assigned.get(module.id);
      if (!id) continue;
      // Creatives are always shown as their pictures, however many galleries the canvas holds.
      if (id === 'gallery') continue;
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

  it('keeps every chart as it was when a newer module arrives or another leaves', () => {
    const dated = modules.map((module, index) => ({
      ...module,
      id: `m${index}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    }));
    const [newest, ...older] = [...dated].reverse();
    if (!newest) throw new Error('no recorded module');
    const before = assignForms(older);
    const after = assignForms([newest, ...older]);
    for (const [id, form] of before) expect(after.get(id)).toBe(form);

    const without = older.slice(0, -1);
    const left = assignForms(without, before);
    for (const module of without) expect(left.get(module.id)).toBe(before.get(module.id));
  });

  it('changes a form only when its own data no longer fits it', () => {
    const module = modules.find((candidate) => {
      const shape = shapeOfModule(candidate);
      return shape !== null && candidatesFor(shape).length > 0;
    });
    if (!module) throw new Error('no drawable module');
    const misfit = LIVE_FORMS.find((form) => form.kind !== shapeOfModule(module)?.kind);
    if (!misfit) throw new Error('one form kind only');
    expect(assignForms([module], new Map([[module.id, misfit.id]])).get(module.id)).not.toBe(
      misfit.id,
    );
  });
});

describe('a ranking of ads that carries their pictures', () => {
  // Owner, 2026-12-17: a creative reference or analysis always shows the creatives themselves.
  it('draws as the gallery of creatives, not as bars', () => {
    const recorded = RECORDED.find(
      (entry) =>
        entry.envelope.status === 'ready' &&
        Array.isArray((entry.envelope.data as { items?: unknown })?.items) &&
        typeof (entry.envelope.data as { rankedBy?: unknown }).rankedBy === 'string' &&
        ((entry.envelope.data as { items: unknown[] }).items.length ?? 0) >= 3,
    );
    if (!recorded) throw new Error('no recorded ranking');
    const module = moduleOf(recorded);
    const data = module.envelope.data as { items: Array<Record<string, unknown>> };
    const pictured = {
      ...module,
      envelope: {
        ...module.envelope,
        data: {
          ...data,
          items: data.items.map((item, index) => ({
            ...item,
            thumbnailUrl: `https://img.example/ad-${index}.jpg`,
          })),
        },
      },
    } as typeof module;
    const shape = shapeOfModule(pictured);
    if (!shape) throw new Error('the ranking has no shape');
    expect(chooseForm(shape)?.id).toBe('gallery');
    // A second pictured ranking on the same canvas still shows its pictures.
    expect(chooseForm(shape, new Set(['gallery']))?.id).toBe('gallery');
  });

  it('draws a table of two pictured rows with its pictures (QE-23)', () => {
    const row = (key: string, value: number) => ({
      key,
      cells: {
        name: { text: `Ad ${key}` },
        spend: { figure: { label: 'Spend', value, unit: 'currency', currency: 'USD' } },
      },
      thumbnailUrl: `https://img.example/${key}.jpg`,
    });
    const module = {
      id: 'pictured-table',
      archetype: 'table',
      envelope: {
        status: 'ready',
        data: {
          columns: [
            { key: 'name', label: 'Ad', kind: 'text' },
            { key: 'spend', label: 'Spend', kind: 'figure' },
          ],
          rows: [row('a', 500), row('b', 300)],
        },
        source: { surface: 'http' },
      },
    } as Parameters<typeof shapeOfModule>[0];
    const shape = shapeOfModule(module);
    if (!shape) throw new Error('the table has no shape');
    expect(chooseForm(shape)?.id).toBe('gallery');
  });
});
