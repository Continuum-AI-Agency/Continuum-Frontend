// Two default-panel bodies (owner, 2026-12-17): "Canales de un vistazo" draws one card per
// connected channel, however many there are; a grouped media grid ("Escalar" / "Apagar") draws
// each group under its own heading with its pictures, and says so when a group is empty, and the
// forms layer leaves a grouped grid to it. Invented names and figures only.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveModule, MediaGridData, TableData } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { MediaGridView } from '../archetypes/renderers/MediaGrid';
import { shapeOf } from '../forms/shape';
import { ChannelsGlance, channelsGlanceDataOf } from './ChannelsGlance';

afterEach(cleanup);

const money = (label: string, value: number) =>
  ({ label, value, unit: 'currency', currency: 'USD' }) as const;

const channel = (key: string, name: string, spend: number) => ({
  key,
  cells: {
    platform: { text: name },
    spend: { figure: money('Spend', spend) },
    results: { figure: { label: 'Leads', value: 40, unit: 'count' as const } },
    cpr: { figure: money('Cost per lead', spend / 40) },
  },
});

const table = (rows: ReturnType<typeof channel>[]): TableData => ({
  columns: [
    { key: 'platform', label: 'Channel', kind: 'text' },
    { key: 'spend', label: 'Spend', kind: 'figure' },
  ],
  rows,
});

const wrap = (node: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );

describe('ChannelsGlance', () => {
  it('draws a card per connected channel, in the order the read gives', () => {
    for (const rows of [
      [channel('meta', 'Meta', 1200)],
      [channel('meta', 'Meta', 1200), channel('google', 'Google Ads', 600)],
      [
        channel('meta', 'Meta', 1200),
        channel('google', 'Google Ads', 600),
        channel('tiktok', 'TikTok', 300),
      ],
    ]) {
      const view = wrap(<ChannelsGlance data={table(rows)} />);
      const cards = [...view.container.querySelectorAll('[data-channel]')];
      expect(cards.map((card) => card.getAttribute('data-channel'))).toEqual(
        rows.map((r) => r.key),
      );
      expect(cards[0]?.textContent).toContain('$1,200');
      cleanup();
    }
  });

  it('is only used for a table whose rows carry a spend', () => {
    expect(channelsGlanceDataOf(table([channel('meta', 'Meta', 1)]))).not.toBeNull();
    expect(channelsGlanceDataOf(table([]))).toBeNull();
    expect(channelsGlanceDataOf({ rows: 'nope' })).toBeNull();
  });
});

const tile = (id: string, group: string) => ({
  id,
  kind: 'image' as const,
  thumbnailUrl: `https://cdn.example/${id}.jpg`,
  caption: `Ad ${id}`,
  group,
  figures: [money('Cost per lead', 12)],
});

const grouped: MediaGridData = {
  groups: [
    { key: 'scale', label: 'Scale', tone: 'good' },
    { key: 'pause', label: 'Pause', tone: 'bad', empty: 'No ad to pause.' },
  ],
  items: [tile('a', 'scale'), tile('b', 'scale')],
};

const MODULE = {
  id: '00000000-0000-4000-8000-0000000000b1',
  archetype: 'media_grid',
} as LiveModule;

describe('grouped media grid', () => {
  it('draws each group under its heading with its pictures, and says when one is empty', () => {
    const view = wrap(<MediaGridView data={grouped} module={MODULE} size="L" />);
    const sections = [...view.container.querySelectorAll('[data-media-group]')];
    expect(sections.map((s) => s.getAttribute('data-media-group'))).toEqual(['scale', 'pause']);
    expect(sections[0]?.querySelectorAll('[data-media-id]')).toHaveLength(2);
    expect(sections[0]?.querySelectorAll('img')).toHaveLength(2);
    expect(sections[1]?.textContent).toContain('No ad to pause.');
  });

  it('is left to the grid: no single-ranking form draws a grouped grid', () => {
    expect(shapeOf('media_grid', grouped)).toBeNull();
    const { groups: _groups, ...flat } = grouped;
    expect(shapeOf('media_grid', flat)).not.toBeNull();
  });
});
