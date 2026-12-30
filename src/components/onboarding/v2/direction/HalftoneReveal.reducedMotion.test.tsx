// On its own because motion reads the preference once and keeps it for the whole file.
import { afterEach, expect, test } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import { HalftoneReveal } from './HalftoneReveal';

const original = window.matchMedia;
afterEach(() => {
  cleanup();
  window.matchMedia = original;
});

test('with reduced motion the picture is whole as soon as it is there', () => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as unknown as typeof window.matchMedia;
  render(
    <HalftoneReveal shown>
      <button type="button">Post</button>
    </HalftoneReveal>,
  );
  expect(screen.getByRole('button').parentElement?.dataset.reveal).toBe('whole');
});
