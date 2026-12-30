import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { act, cleanup, render } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { NoFlashScript } from './no-flash-script';

const root = document.documentElement;
/** What the layout renders on <html>, and puts back whenever it mounts again. */
const lightDefaults = () => {
  root.className = 'geist light';
  root.setAttribute('data-theme', 'light');
  root.style.colorScheme = 'light';
};
const theme = () => [
  root.getAttribute('data-theme'),
  root.style.colorScheme,
  root.classList.contains('dark'),
  root.classList.contains('light'),
];
const DARK = ['dark', 'dark', true, false];
const LIGHT = ['light', 'light', false, true];

let errors: ReturnType<typeof spyOn>;
beforeEach(() => {
  window.localStorage.clear();
  lightDefaults();
  errors = spyOn(console, 'error');
});
afterEach(() => {
  cleanup();
  errors.mockRestore();
  window.localStorage.clear();
  lightDefaults();
});

test('the server script sets the stored theme, and hydration keeps it without an error', async () => {
  window.localStorage.setItem('theme', '"dark"');
  const host = document.createElement('div');
  host.innerHTML = renderToString(<NoFlashScript />);
  document.body.append(host);
  new Function(host.querySelector('script')?.textContent ?? '')();
  expect(theme()).toEqual(DARK); // before React has run at all

  let hydrated: Root | undefined;
  await act(async () => {
    hydrated = hydrateRoot(host, <NoFlashScript />);
  });
  expect(theme()).toEqual(DARK);
  expect(host.querySelector('script')).toBeNull();
  expect(errors).not.toHaveBeenCalled();
  await act(async () => hydrated?.unmount());
  host.remove();
});

test('a mount in the browser, as on a language change, has the theme back and no script', () => {
  window.localStorage.setItem('theme', '"dark"');
  const { container } = render(<NoFlashScript />);
  expect(container.querySelector('script')).toBeNull();
  expect(theme()).toEqual(DARK);
  expect(root.classList.contains('geist')).toBe(true);
  expect(errors).not.toHaveBeenCalled();
});

test('without a stored theme the page stays light', () => {
  render(<NoFlashScript />);
  expect(theme()).toEqual(LIGHT);
});
