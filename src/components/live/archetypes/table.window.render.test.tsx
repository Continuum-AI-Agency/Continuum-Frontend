// A long table opened in full draws only the rows in view, and stays a table: the whole read is
// still sortable, a screen reader still hears how many rows there are and where each drawn row
// sits, and a short table draws every row as before. The rows are generated here (numbered text
// cells, no figure from any brand); the module around them is a recorded table read.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveModule, TableData } from '@continuum/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType } from 'react';
import { LiveSelectionProvider } from '../ask';
import { moduleOf, RECORDED } from './__fixtures__';
import type { ArchetypeBodyProps } from './ArchetypeBody';
import { VIRTUALIZE_AFTER } from './renderers/Table';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

let ArchetypeBody: ComponentType<ArchetypeBodyProps>;
beforeAll(async () => {
  ({ ArchetypeBody } = await import('./ArchetypeBody'));
  await (await import('./registry')).preloadArchetypes(['table']);
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const label = (index: number) => `Row ${String(index).padStart(3, '0')}`;

function tableOf(count: number): TableData {
  return {
    columns: [
      { key: 'name', label: 'Name', kind: 'text' },
      { key: 'day', label: 'Day', kind: 'date' },
    ],
    rows: Array.from({ length: count }, (_, index) => ({
      key: `row-${index + 1}`,
      cells: {
        name: { text: label(index + 1) },
        day: { date: `2026-01-${String((index % 28) + 1).padStart(2, '0')}` },
      },
    })),
  };
}

function moduleWith(data: TableData): LiveModule {
  const carrier = RECORDED.find(
    (entry) => entry.archetype === 'table' && entry.envelope.status === 'ready',
  );
  if (!carrier) throw new Error('no recorded table read; re-record the fixtures');
  const module = moduleOf(carrier);
  return { ...module, envelope: { ...module.envelope, status: 'ready', data } };
}

function drawOpen(count: number) {
  const view = render(
    <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
      <LiveSelectionProvider>
        <ArchetypeBody module={moduleWith(tableOf(count))} size="XL" view="data" />
      </LiveSelectionProvider>
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
  return view.container;
}

const drawnRows = (root: Element) => Array.from(root.querySelectorAll('tbody tr[data-row-key]'));

describe('a long table draws only a window of its rows', () => {
  it('500 rows opened in full draw a window, with the whole count for screen readers', () => {
    const root = drawOpen(500);
    const rows = drawnRows(root);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(VIRTUALIZE_AFTER);
    expect(root.querySelector('table')?.getAttribute('aria-rowcount')).toBe('501');
    expect(rows[0]?.getAttribute('aria-rowindex')).toBe('2');
    expect(rows[0]?.textContent).toContain(label(1));
    // The rest of the read is held by a spacer, never drawn.
    expect(root.querySelector('tbody tr[data-table-spacer]')).not.toBeNull();
    expect(root.querySelector('[data-table-windowed]')).not.toBeNull();
  });

  it('sorting reorders the whole read, not just the drawn rows', () => {
    const root = drawOpen(500);
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Name' }));
    expect(drawnRows(root)[0]?.textContent).toContain(label(1));
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Name' }));
    const rows = drawnRows(root);
    expect(rows[0]?.textContent).toContain(label(500));
    expect(rows.length).toBeLessThan(VIRTUALIZE_AFTER);
    expect(root.querySelector('th[aria-sort="descending"]')?.textContent?.includes('Name')).toBe(
      true,
    );
  });

  it('drawn rows stay reachable and pressable from the keyboard', () => {
    const root = drawOpen(500);
    const rows = drawnRows(root);
    for (const row of rows) expect(row.getAttribute('tabindex')).toBe('0');
    const third = rows[2];
    if (!third) throw new Error('the window drew fewer than three rows');
    fireEvent.keyDown(third, { key: 'Enter' });
    expect(third.getAttribute('aria-selected')).toBe('true');
  });

  it(`a table of ${VIRTUALIZE_AFTER} rows or fewer draws every row, with no window`, () => {
    const root = drawOpen(VIRTUALIZE_AFTER);
    expect(drawnRows(root)).toHaveLength(VIRTUALIZE_AFTER);
    expect(root.querySelector('table')?.hasAttribute('aria-rowcount')).toBe(false);
    expect(root.querySelector('[data-table-spacer]')).toBeNull();
  });
});
