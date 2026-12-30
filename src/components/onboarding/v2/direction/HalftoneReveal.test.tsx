import { afterEach, expect, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HalftoneReveal, halftoneScreen } from './HalftoneReveal';

afterEach(cleanup);

const cellOf = (progress: number) => Number.parseFloat(halftoneScreen(progress).maskSize);
const radiusOf = (progress: number) =>
  Number(/#000 ([\d.]+)px/.exec(halftoneScreen(progress).maskImage)?.[1]);

test('the screen goes from coarse to fine until its dots cover everything', () => {
  expect(cellOf(0)).toBeGreaterThan(cellOf(0.5));
  expect(cellOf(0.5)).toBeGreaterThan(cellOf(1));
  expect(radiusOf(0)).toBe(0);
  // Two grids half a cell apart leave no point further than half a cell from a dot.
  expect(radiusOf(1)).toBeGreaterThanOrEqual(cellOf(1) / 2);
});

const reveal = (shown: boolean) => (
  <HalftoneReveal shown={shown}>
    <button type="button">Post</button>
  </HalftoneReveal>
);
const state = () => screen.getByRole('button').parentElement?.dataset.reveal;

test('it waits for the picture, then ends with no mask on it', async () => {
  const view = render(reveal(false));
  expect(state()).toBe('waiting');
  view.rerender(reveal(true));
  await waitFor(() => expect(state()).toBe('whole'));
  await waitFor(() =>
    expect(screen.getByRole('button').parentElement?.getAttribute('style')).toContain(
      'mask-image: none',
    ),
  );
});

test('touching or focusing it shows the picture whole at once', () => {
  render(reveal(true));
  expect(state()).toBe('resolving');
  fireEvent.pointerDown(screen.getByRole('button'));
  expect(state()).toBe('whole');
});
