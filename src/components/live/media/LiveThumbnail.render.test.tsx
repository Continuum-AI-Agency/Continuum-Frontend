// A Live thumbnail never shows the browser's broken-image glyph: a missing, expired or failing
// link draws the module's own fallback.

import { afterEach, describe, expect, it } from 'bun:test';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { LiveThumbnail } from './LiveThumbnail';

afterEach(cleanup);

const fallback = <span data-testid="fallback">no preview</span>;
const expiredMeta = 'https://scontent.example-1.fna.fbcdn.net/v/1.jpg?oe=5f5e1000&oh=00_x';

describe('LiveThumbnail', () => {
  it('draws the image for a link that can load', () => {
    const { container, queryByTestId } = render(
      <LiveThumbnail fallback={fallback} src="https://example.com/a.jpg" />,
    );
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://example.com/a.jpg');
    expect(queryByTestId('fallback')).toBeNull();
  });

  it('draws the fallback without asking for a missing or expired link', () => {
    for (const src of [null, undefined, '', expiredMeta]) {
      const { container, getByTestId, unmount } = render(
        <LiveThumbnail fallback={fallback} src={src} />,
      );
      expect(container.querySelector('img')).toBeNull();
      expect(getByTestId('fallback')).toBeTruthy();
      unmount();
    }
  });

  it('swaps to the fallback when the image fails to load', () => {
    const { container, getByTestId } = render(
      <LiveThumbnail fallback={fallback} src="https://example.com/gone.jpg" />,
    );
    const image = container.querySelector('img');
    expect(image).not.toBeNull();
    if (image) fireEvent.error(image);
    expect(container.querySelector('img')).toBeNull();
    expect(getByTestId('fallback')).toBeTruthy();
  });

  it('catches an image that failed before React listened (server-rendered, expired)', async () => {
    const decode = window.HTMLImageElement.prototype.decode;
    window.HTMLImageElement.prototype.decode = () => Promise.reject(new Error('cannot decode'));
    try {
      const { container, findByTestId } = render(
        <LiveThumbnail fallback={fallback} src="https://example.com/dead.jpg" />,
      );
      await act(async () => {});
      expect(await findByTestId('fallback')).toBeTruthy();
      expect(container.querySelector('img')).toBeNull();
    } finally {
      window.HTMLImageElement.prototype.decode = decode;
    }
  });
});
