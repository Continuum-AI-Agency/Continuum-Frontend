import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import { SettingsPageHeader } from './SettingsPageHeader';

const scrolled: string[] = [];
let scroll: ReturnType<typeof spyOn>;

const page = (title: string) =>
  render(
    <div>
      <SettingsPageHeader title={title} />
      <section id="drive">Drive</section>
    </div>,
  );

describe('SettingsPageHeader', () => {
  beforeEach(() => {
    scrolled.length = 0;
    scroll = spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (
      this: Element,
    ) {
      scrolled.push(this.id);
    });
  });

  afterEach(() => {
    cleanup();
    scroll.mockRestore();
    window.location.hash = '';
  });

  test('scrolls to the card a link names, on load and on a later section', () => {
    window.location.hash = '#drive';
    page('First');
    page('Second');
    expect(scrolled).toEqual(['drive', 'drive']);
  });

  test('moves focus to the heading of a section opened later', () => {
    page('Members');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Members' }));
    expect(scrolled).toEqual([]);
  });

  test('ignores a name no card has', () => {
    window.location.hash = '#nope';
    page('Members');
    expect(scrolled).toEqual([]);
  });
});
