// A feed of posts or ads shows the picture of each post or ad beside its row (cq 2026-W53 B36):
// loaded lazily in a fixed box, an empty box for a row with no picture, and no picture column at
// all for a feed with none, or at the smallest size. Invented rows and text-free data-URI images.

import { afterEach, describe, expect, it } from 'bun:test';
import type { FeedData, LiveModule } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ArchetypeSize } from '../types';
import { FeedView } from './Feed';

afterEach(cleanup);

const picture = (hue: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="hsl(${hue} 60% 60%)"/></svg>`,
  )}`;

const POSTS: FeedData = {
  items: [
    {
      id: 'p1',
      at: '2026-12-01T09:40:00.000Z',
      title: 'Studio One · Reel',
      thumbnailUrl: picture(150),
    },
    { id: 'p2', at: '2026-11-30T18:05:00.000Z', title: 'Studio Two · Post' },
    {
      id: 'p3',
      at: '2026-11-29T15:20:00.000Z',
      title: 'Studio One · Carousel',
      thumbnailUrl: picture(30),
    },
  ],
};

const EVENTS: FeedData = {
  items: [
    { id: 'e1', at: '2026-12-01T09:40:00.000Z', title: 'Budget raised on Campaign A' },
    { id: 'e2', at: '2026-11-30T18:05:00.000Z', title: 'Campaign B paused' },
  ],
};

const MODULE = {
  id: '00000000-0000-4000-8000-0000000000f1',
  archetype: 'feed',
} as LiveModule;

function draw(data: FeedData, size: ArchetypeSize = 'M') {
  return render(
    <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
      <FeedView data={data} module={MODULE} size={size} />
    </NextIntlClientProvider>,
  );
}

const rowsOf = (container: HTMLElement) => [...container.querySelectorAll('li')];

describe('FeedView pictures', () => {
  it('draws each post picture, lazily, in a fixed box beside its row', () => {
    const { container } = draw(POSTS);
    const rows = rowsOf(container);
    expect(rows).toHaveLength(3);
    const first = rows[0]?.querySelector('[data-feed-picture] img');
    expect(first?.getAttribute('src')).toBe(picture(150));
    expect(first?.getAttribute('loading')).toBe('lazy');
    expect(first?.getAttribute('alt')).toBe('');
    expect(rows[0]?.querySelector('[data-feed-picture]')?.className).toContain('size-9');
    expect(rows[0]?.querySelector('[data-feed-picture]')?.className).toContain('shrink-0');
    expect(rows[2]?.querySelector('[data-feed-picture] img')?.getAttribute('src')).toBe(
      picture(30),
    );
  });

  it('keeps the column straight with an empty box for a row with no picture', () => {
    const { container } = draw(POSTS);
    const second = rowsOf(container)[1];
    expect(second?.querySelector('[data-feed-picture]')).not.toBeNull();
    expect(second?.querySelector('[data-feed-picture] img')).toBeNull();
    expect(second?.querySelector('[data-feed-picture] [data-no-thumbnail]')).not.toBeNull();
  });

  it('draws no picture column for a feed of events with no pictures', () => {
    const { container } = draw(EVENTS);
    expect(rowsOf(container)).toHaveLength(2);
    expect(container.querySelector('[data-feed-picture]')).toBeNull();
  });

  it('draws no pictures at the smallest size', () => {
    const { container } = draw(POSTS, 'S');
    expect(rowsOf(container).length).toBeGreaterThan(0);
    expect(container.querySelector('[data-feed-picture]')).toBeNull();
  });

  it('shows the placeholder instead of a picture link the platform let expire', () => {
    const expired = 'https://scontent.example.fbcdn.net/v/t1/1.jpg?oe=5F5E1000&oh=x';
    const { container } = draw({
      items: [{ id: 'x', at: '2026-12-01T09:40:00.000Z', title: 'Ad', thumbnailUrl: expired }],
    });
    expect(container.querySelector('[data-feed-picture] img')).toBeNull();
    expect(container.querySelector('[data-feed-picture] [data-no-thumbnail]')).not.toBeNull();
  });
});

// The "N more" line under a feed sat past the bottom of a card its rows overfilled, cut in half by
// the cell's edge (cq 2026-W53). The feed now takes the card's height: its rows scroll inside, and
// the line stays under them, whole.
describe('FeedView in a card it overfills', () => {
  const LONG: FeedData = { ...POSTS, more: 6 };

  it('takes the card height, lets its rows scroll and keeps the "more" line under them', () => {
    const { container } = draw(LONG);
    const root = container.querySelector('[data-archetype="feed"]');
    expect(root?.className).toContain('h-full');
    const list = container.querySelector('ol');
    expect(list?.className).toContain('min-h-0');
    expect(list?.className).toContain('overflow-y-auto');
    const more = container.querySelector('[data-more]');
    expect(more?.getAttribute('data-more')).toBe('6');
    expect(more?.className).toContain('shrink-0');
    expect(list?.nextElementSibling).toBe(more);
  });

  it('a list that does not scroll is no extra tab stop', () => {
    const { container } = draw(LONG);
    expect(container.querySelector('ol')?.hasAttribute('tabindex')).toBe(false);
  });
});
