// A Live card is a title, its chart or figures and one "why" chip (the demo's piece). These pin the
// renderers' half of that on envelopes the Backend's own Live mappers answered
// (__fixtures__/recorded.json): what a read is over (its ranking, window, dimension, basis or
// ordering) is never a visible caption line, and a prose field the Backend writes — a ranked
// item's sublabel, a media caption, a table's text cell, an alert's or a feed item's body — holds
// one line, with the whole text in its tooltip. Figures are never clipped or dropped.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveArchetype } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType } from 'react';
import { moduleOf, RECORDED } from './__fixtures__';
import type { ArchetypeBodyProps } from './ArchetypeBody';
import { readContextOf } from './readContext';
import { readingLine } from './states';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

let ArchetypeBody: ComponentType<ArchetypeBodyProps>;
beforeAll(async () => {
  ({ ArchetypeBody } = await import('./ArchetypeBody'));
  // The heavy renderers (table among them) are their own chunks: load them so every draw is
  // synchronous, as the canvas does once a body is on screen.
  await (await import('./registry')).preloadArchetypes();
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

function draw(archetype: LiveArchetype) {
  return RECORDED.filter(
    (entry) => entry.archetype === archetype && entry.envelope.status === 'ready',
  ).map((entry) => {
    const module = moduleOf(entry);
    const view = render(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <ArchetypeBody view="data" module={module} size={entry.size} />
      </NextIntlClientProvider>,
    );
    return { module, container: view.container };
  });
}

/** Text a person sees: everything outside the screen-reader-only elements. */
function visibleText(root: Element): string {
  const clone = root.cloneNode(true) as Element;
  for (const hidden of Array.from(clone.querySelectorAll('.sr-only'))) hidden.remove();
  return clone.textContent ?? '';
}

describe('what a read is over is never a caption line', () => {
  const CONTEXTUAL: readonly LiveArchetype[] = [
    'ranked_list',
    'kpi_strip',
    'breakdown',
    'comparison',
    'media_grid',
  ];
  for (const archetype of CONTEXTUAL) {
    it(`${archetype}: the context stays for screen readers only`, () => {
      const drawn = draw(archetype);
      expect(drawn.length).toBeGreaterThan(0);
      for (const { module, container } of drawn) {
        const context = readContextOf(module);
        if (!context) continue;
        const node = container.querySelector('[data-archetype-context]');
        expect(node?.textContent).toBe(context);
        expect(node?.classList.contains('sr-only')).toBe(true);
        // No visible element says it as a line of its own.
        const said = Array.from(container.querySelectorAll('*')).filter(
          (element) => !element.closest('.sr-only') && element.textContent?.trim() === context,
        );
        expect(said).toHaveLength(0);
      }
    });
  }
});

describe('a prose field holds one line, the whole text in its tooltip', () => {
  const CLAMPED = [
    { archetype: 'ranked_list', selector: '[data-ranked-sublabel]', line: 'truncate' },
    { archetype: 'media_grid', selector: '[data-media-caption]', line: 'truncate' },
    { archetype: 'table', selector: '[data-table-text]', line: 'line-clamp-1' },
    { archetype: 'alert', selector: '[data-alert-body]', line: 'line-clamp-1' },
    { archetype: 'feed', selector: '[data-feed-body]', line: 'line-clamp-1' },
  ] as const;
  for (const { archetype, selector, line } of CLAMPED) {
    it(`${archetype}: ${selector}`, () => {
      const fields = draw(archetype).flatMap(({ container }) =>
        Array.from(container.querySelectorAll(selector)),
      );
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        expect(field.classList.contains(line)).toBe(true);
        expect(field.getAttribute('title')).toBe(field.textContent);
      }
    });
  }

  it('a ranked list names its ranked figure once when every row is ranked by the same one', () => {
    for (const { module, container } of draw('ranked_list')) {
      const data = module.envelope.data as { items: { figure: { label: string } }[] };
      const labels = new Set(data.items.map((item) => item.figure.label));
      const rows = container.querySelectorAll('[data-rank]');
      if (labels.size !== 1 || rows.length < 2 || module.size === 'S') continue;
      const [label] = [...labels];
      const naming = Array.from(rows).filter((row) =>
        Array.from(row.querySelectorAll('span')).some((span) => span.textContent === label),
      );
      expect(naming.map((row) => row.getAttribute('data-rank'))).toEqual(['1']);
    }
  });

  it('a tile with no thumbnail draws an icon; its sentence is the tooltip', () => {
    for (const { container } of draw('media_grid')) {
      for (const tile of Array.from(container.querySelectorAll('[data-no-thumbnail]'))) {
        expect(tile.getAttribute('title')).toBeTruthy();
        expect(visibleText(tile).trim()).toBe('');
      }
    }
  });
});

describe('readingLine — the skeleton never shows a tool id', () => {
  it('falls back to "Reading…" for a tool, an action or a route', () => {
    for (const reason of [
      'get_top_adsets',
      'analytics_query · top_ads',
      '/api/home/reads/opportunities',
      'edge_function_error:502',
      '',
      undefined,
    ]) {
      expect(readingLine(reason, 'Leyendo…')).toBe('Leyendo…');
    }
  });

  it('keeps a sentence the Backend wrote for a person', () => {
    expect(readingLine('Preparando las campañas de la semana', 'Leyendo…')).toBe(
      'Preparando las campañas de la semana',
    );
  });
});
