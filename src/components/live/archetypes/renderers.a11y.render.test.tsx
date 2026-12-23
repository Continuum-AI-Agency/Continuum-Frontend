// What axe found on real modules drawn by the renderers (fix wave 2026-12-16): a table's action
// column had an empty header, and a media tile's link named itself "Open original" over the words
// it shows. Also two fits the forms-fit bench found: a handle with no spaces widened its table
// past the card, and "not measured yet" sat on the dash of an unmeasured hero figure. Invented
// payloads only.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveArchetype, LiveModule } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { GALLERY_NOW, galleryModule } from '../__gallery__/fixtures';
import { ArchetypeBody } from './ArchetypeBody';
import { preloadArchetypes } from './registry';

beforeAll(() => preloadArchetypes());
afterEach(cleanup);

function moduleWith(archetype: LiveArchetype, data: unknown): LiveModule {
  return galleryModule(
    { key: `a11y-${archetype}`, archetype, size: 'L', title: 'Test', data },
    { status: 'ready', data, asOf: GALLERY_NOW, source: { surface: 'http' } },
    'ready',
  );
}

function draw(module: LiveModule, locale: 'en' | 'es' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      <ArchetypeBody module={module} size="L" view="data" />
    </NextIntlClientProvider>,
  );
}

describe('table renderer', () => {
  const table = moduleWith('table', {
    columns: [
      { key: 'account', label: 'Account', kind: 'text' },
      { key: 'kind', label: 'Kind', kind: 'text' },
    ],
    rows: [
      {
        key: 'r1',
        cells: {
          account: { text: 'northstudio_officialaccountlatam' },
          kind: { text: 'meta instagram account' },
        },
        action: { label: 'Open', kind: 'href', value: 'https://example.com/r1' },
      },
    ],
  });

  it('names its action column for screen readers instead of leaving the header empty', () => {
    const view = draw(table, 'es');
    const headers = [...view.container.querySelectorAll('th')];
    expect(headers.length).toBe(3);
    for (const header of headers) expect(header.textContent?.trim().length).toBeGreaterThan(0);
    expect(headers[2]?.querySelector('.sr-only')?.textContent).toBe('Acciones');
  });

  it('breaks a text cell inside a word with no spaces', () => {
    const view = draw(table);
    const cell = view.container.querySelector('[data-table-text]');
    expect(cell?.textContent).toBe('northstudio_officialaccountlatam');
    expect(cell?.className).toContain('[overflow-wrap:anywhere]');
  });
});

describe('media grid renderer', () => {
  it('names a tile link by its content, starting with what it does, with no aria-label', () => {
    const view = draw(
      moduleWith('media_grid', {
        items: [
          {
            id: 'm1',
            kind: 'image',
            caption: 'Creative 1',
            mediaUrl: 'https://example.com/m1',
            // Past its signed end (`oe` is in 2020): the tile draws its placeholder.
            thumbnailUrl: 'https://scontent.example.fbcdn.net/v/m1.jpg?oe=5F000000',
            badge: { label: 'Scale', tone: 'good' },
          },
        ],
      }),
    );
    const link = view.container.querySelector('a[href="https://example.com/m1"]');
    expect(link).not.toBeNull();
    expect(link?.hasAttribute('aria-label')).toBe(false);
    // The visible badge is part of the name, after the action's own words.
    expect(link?.textContent?.startsWith('Open original:')).toBe(true);
    expect(link?.textContent).toContain('Scale');
  });
});

describe('metric hero renderer', () => {
  it('puts "not measured yet" on its own line, clear of the figure', () => {
    const view = draw(
      moduleWith('metric_hero', {
        figure: { label: 'Cost per purchase', value: null, unit: 'currency', currency: 'USD' },
      }),
    );
    const note = view.container.querySelector('[data-not-measured]');
    expect(note?.textContent).toContain('Not measured yet');
    expect(note?.className).toContain('mt-1.5');
  });
});
