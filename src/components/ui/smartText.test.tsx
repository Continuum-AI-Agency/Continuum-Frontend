import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { SafeMarkdown } from './SafeMarkdown';
import { SmartText } from './smartText';

afterEach(cleanup);

const markdown = (content: string, variant: 'default' | 'answer' | 'chat' = 'answer') =>
  render(<SafeMarkdown content={content} mode="static" variant={variant} />).container;

const tokens = (container: HTMLElement, kind: string) =>
  [...container.querySelectorAll(`[data-smart-text="${kind}"]`)].map((node) => node.textContent);

describe('colours', () => {
  it('draws a hex code in prose, in bold, in a list, in a table and in inline code', () => {
    const container = markdown(
      'Usa #5A48F9 y **#ff4f00**.\n\n- `#0a0`\n\n| Tono |\n|---|\n| #FFFFFF |',
    );
    expect(tokens(container, 'colour')).toEqual(['#5A48F9', '#ff4f00', '#0a0', '#FFFFFF']);
  });

  it('leaves hashtags, order numbers and anchors as they are', () => {
    const plain =
      '#2025 #104523 #100 #1 #decada #facade #abc #VeranoCali #100diasdemadrid a#fff000 x/#ff0000';
    const { container } = render(<SmartText>{plain}</SmartText>);
    expect(tokens(container, 'colour')).toEqual([]);
    expect(container.textContent).toBe(plain);
  });

  it('knows the all-digit and all-letter codes only a colour has', () => {
    const { container } = render(<SmartText>#000 #333333 #112233 #ffaabb #FACADE #fff</SmartText>);
    expect(tokens(container, 'colour')).toHaveLength(6);
  });
});

describe('keys', () => {
  it('draws shortcuts and bracketed keys', () => {
    const { container } = render(<SmartText>Pulsa Cmd+K, Ctrl+Shift+P, ⌘⇧4 o [Enter].</SmartText>);
    expect(tokens(container, 'keys')).toEqual(['Cmd+K', 'Ctrl+Shift+P', '⌘⇧4', '[Enter]']);
  });

  it('does not take marketing words for keys', () => {
    const plain = 'Meta+Google en F1, [Home], Option A, Shift+Kill y C++';
    const { container } = render(<SmartText>{plain}</SmartText>);
    expect(tokens(container, 'keys')).toEqual([]);
    expect(container.textContent).toBe(plain);
  });
});

describe('trends', () => {
  it('draws bars from zero and keeps the real values for reading and copying', () => {
    for (const variant of ['default', 'answer', 'chat'] as const) {
      const container = markdown('Los clics subieron: [trend: 0, 50, 100].', variant);
      const [trend] = container.querySelectorAll('[data-smart-text="trend"]');
      expect(trend?.querySelector('.sr-only')?.textContent).toBe('0, 50, 100');
      expect(trend?.querySelector('[aria-hidden="true"]')?.textContent).toBe('[0,5,9]');
      expect(trend?.querySelector('[aria-hidden="true"]')?.className).toContain('select-none');
      cleanup();
    }
  });

  it('shows a body that is not a series as its text, never as markup or a wrong chart', () => {
    const { container } = render(<SmartText>{'[trend: 1,5, 2,3, 4] y [trend: 1, 2]'}</SmartText>);
    expect(tokens(container, 'trend')).toEqual([]);
    expect(container.textContent).toBe('1,5, 2,3, 4 y 1, 2');
  });

  it('does not chart a list of source numbers', () => {
    expect(tokens(markdown('Según las fuentes [1, 2, 3].'), 'trend')).toEqual([]);
  });
});

it('leaves code blocks and link text alone', () => {
  const container = markdown('```css\ncolor: #5a48f9;\n```\n\n[#5a48f9](https://example.com)');
  expect(container.querySelector('[data-smart-text]')).toBeNull();
});
