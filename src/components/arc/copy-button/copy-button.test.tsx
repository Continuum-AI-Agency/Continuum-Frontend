// The copy button is drawn on the server (Settings → General's brand id), where the reader's
// reduced-motion setting is unknown. The server markup and the first client render must agree
// whatever that setting is, or React warns that the button's attributes did not match
// (`tabindex` and the glyph's style came out different for a reader with reduced motion).

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';

let readerReducesMotion = false;
const motionReact = await import('motion/react');
mock.module('motion/react', () => ({
  ...motionReact,
  useReducedMotion: () => readerReducesMotion,
}));

const { CopyButton } = await import('./copy-button');

afterEach(() => {
  cleanup();
  readerReducesMotion = false;
});

const button = () => <CopyButton value="brand-id" label="Copy ID" variant="plain" />;

describe('CopyButton', () => {
  it('draws the same server markup whether or not the reader reduces motion', () => {
    const neutral = renderToString(button());
    readerReducesMotion = true;
    expect(renderToString(button())).toBe(neutral);
  });

  it('once hydrated, a reader who reduces motion gets the still button', () => {
    readerReducesMotion = true;
    const { container } = render(button());
    expect(container.querySelector('button')?.getAttribute('tabindex')).toBeNull();
  });
});
