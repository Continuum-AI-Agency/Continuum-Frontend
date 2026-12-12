import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { SafeMarkdown } from './SafeMarkdown';
import { keepAnswerLines, looksLikeEntity } from './safeMarkdownAnswer';

afterEach(cleanup);

const renderAnswer = (content: string, className?: string) =>
  render(<SafeMarkdown content={content} mode="static" variant="answer" className={className} />);

describe('SafeMarkdown answer variant', () => {
  it('sets inline code as plain text, with no box and no monospace', () => {
    const { container } = renderAnswer('Run `fetch_rows(id)` again.');
    const code = container.querySelector('[data-streamdown="inline-code"]');
    expect(code?.tagName).toBe('SPAN');
    expect(code?.getAttribute('data-answer-code')).toBe('plain');
    expect(code?.className ?? '').not.toContain('bg-muted');
    expect(code?.className ?? '').not.toContain('font-mono');
    expect(container.querySelector('code')).toBeNull();
  });

  it('sets a backticked name as a quiet chip in ink', () => {
    const { container } = renderAnswer('The best campaign is `Spring Sale 2026`.');
    const chip = container.querySelector('[data-answer-code="entity"]');
    expect(chip?.textContent).toBe('Spring Sale 2026');
    expect(chip?.className).toContain('bg-violet-500/[0.06]');
    expect(chip?.className).toContain('rounded-md');
    expect(chip?.className).toContain('px-1.5');
    expect(chip?.className).toContain('font-medium');
    expect(chip?.className).toContain('text-foreground');
    expect(chip?.className).not.toContain('font-mono');
  });

  it('sets h1 and h2 as a 14px semibold section label, not a 24-30px heading', () => {
    const { container } = renderAnswer('# Summary\n\n## Detail\n\nBody text.');
    for (const selector of ['h1', 'h2']) {
      const heading = container.querySelector(selector);
      expect(heading?.className).toContain('text-sm');
      expect(heading?.className).toContain('font-semibold');
      expect(heading?.className).not.toMatch(/text-(?:xl|2xl|3xl)/u);
    }
  });

  it('sets h3 and below as a 12px uppercase muted label', () => {
    const { container } = renderAnswer('### Method\n\nBody text.');
    const heading = container.querySelector('h3');
    expect(heading?.className).toContain('text-xs');
    expect(heading?.className).toContain('uppercase');
    expect(heading?.className).toContain('tracking-wide');
    expect(heading?.className).toContain('text-muted-foreground');
    expect(heading?.className).not.toContain('text-xl');
  });

  it('sets bold at medium weight in ink, never semibold', () => {
    const { container } = renderAnswer('Spend fell to **120 USD** this week.');
    const strong = container.querySelector('[data-streamdown="strong"]');
    expect(strong?.textContent).toBe('120 USD');
    expect(strong?.className).toContain('font-medium');
    expect(strong?.className).toContain('text-foreground');
    expect(strong?.className).not.toContain('font-semibold');
  });

  it('sets the body at 14px with a 1.6 line height, under the caller class', () => {
    const { container } = renderAnswer('Body text.', 'text-foreground');
    const root = container.firstElementChild;
    expect(root?.className).toContain('text-sm');
    expect(root?.className).toContain('leading-[1.6]');
    expect(root?.className).toContain('text-foreground');
  });

  it('lets a caller size override the body size', () => {
    const { container } = renderAnswer('Body text.', 'text-md leading-6');
    const root = container.firstElementChild;
    expect(root?.className).toContain('text-md');
    expect(root?.className).not.toContain('text-sm');
  });

  it('keeps links and lists working', () => {
    const { container } = renderAnswer(
      '- first item\n- second item\n\n[the docs](https://example.com/docs)',
    );
    expect(container.querySelectorAll('li').length).toBe(2);
    expect(container.querySelector('a')?.getAttribute('href')).toBe('https://example.com/docs');
  });
});

describe('SafeMarkdown default variant', () => {
  it('keeps Streamdown typography for every other surface', () => {
    const { container } = render(
      <SafeMarkdown content={'## Heading\n\nUse `code` and **bold**.'} mode="static" />,
    );
    expect(container.querySelector('h2')?.className).toContain('text-2xl');
    expect(container.querySelector('code')?.className).toContain('font-mono');
    expect(container.querySelector('[data-streamdown="strong"]')?.className).toContain(
      'font-semibold',
    );
  });
});

describe('looksLikeEntity', () => {
  it('reads names as names', () => {
    expect(looksLikeEntity('Spring Sale 2026')).toBe(true);
    expect(looksLikeEntity('BRAND // LEADS // MAY')).toBe(true);
    expect(looksLikeEntity('Campaña Otoño')).toBe(true);
  });

  it('reads code as code', () => {
    expect(looksLikeEntity('fetch_rows(id)')).toBe(false);
    expect(looksLikeEntity('cost_per_result')).toBe(false);
    expect(looksLikeEntity('costPerResult')).toBe(false);
    expect(looksLikeEntity('a => b')).toBe(false);
    expect(looksLikeEntity('./path/file.ts')).toBe(false);
    expect(looksLikeEntity('{ id: 1 }')).toBe(false);
  });

  it('reads a bare number or an empty run as neither', () => {
    expect(looksLikeEntity('1234')).toBe(false);
    expect(looksLikeEntity('  ')).toBe(false);
  });
});

describe('keepAnswerLines', () => {
  it('breaks consecutive plain lines, so key figures stay one per line', () => {
    expect(keepAnswerLines('Cost: $295\nTours: 117\nSpend: $34,488')).toBe(
      'Cost: $295  \nTours: 117  \nSpend: $34,488',
    );
  });

  it('leaves lists, tables, headings and paragraph breaks to Markdown', () => {
    const text = 'Intro line\n\n- one\n- two\n\n| a | b |\n|---|---|\n### Label\nBody';
    expect(keepAnswerLines(text)).toBe(text);
  });
});
