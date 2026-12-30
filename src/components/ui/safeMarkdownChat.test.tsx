import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { SafeMarkdown } from './SafeMarkdown';
import { changeLabel, encodeChatMarkdown } from './safeMarkdownChat';

afterEach(cleanup);

const renderChat = (content: string) =>
  render(<SafeMarkdown content={content} mode="static" variant="chat" />);

describe('encodeChatMarkdown', () => {
  it('leaves code fences and the model’s own inline code alone', () => {
    const text = 'Uso `Meta Ads` aquí.\n```\n[risk: 1 | +2%] Meta\n```';
    expect(encodeChatMarkdown(text)).toBe(text);
  });

  it('leaves platform names and the window as plain words', () => {
    expect(encodeChatMarkdown('En Meta Ads y TikTok.')).toBe('En Meta Ads y TikTok.');
    expect(encodeChatMarkdown('En [window: últimos 7 días] subió.')).toBe(
      'En últimos 7 días subió.',
    );
  });
});

describe("encodeChatMarkdown — a call's cited minute", () => {
  const href = 'call:00000000-0000-4000-8000-000000000005#1322';

  it('rides as a sentinel the link hardening keeps, with the marks around it still read', () => {
    expect(encodeChatMarkdown(`Lo dijo en el [min 22:02](${href}).`)).toBe(
      `Lo dijo en el \`\uE000cite\uE001min 22:02\uE001${href}\`.`,
    );
    expect(
      encodeChatMarkdown(`En [window: últimos 7 días], [min 1:05](${href}) y [min 2:00](${href})`),
    ).toBe(
      `En últimos 7 días, \`\uE000cite\uE001min 1:05\uE001${href}\` y \`\uE000cite\uE001min 2:00\uE001${href}\``,
    );
  });

  it('leaves other links, and a call link inside code, alone', () => {
    expect(encodeChatMarkdown('[min 22:02](https://example.com)')).toBe(
      '[min 22:02](https://example.com)',
    );
    expect(encodeChatMarkdown('[min 22:02](call:nope)')).toBe('[min 22:02](call:nope)');
    const code = `\`[min 22:02](${href})\``;
    expect(encodeChatMarkdown(code)).toBe(code);
  });
});

describe('changeLabel', () => {
  it('puts the arrow in place of the sign', () => {
    expect(changeLabel('+18%')).toBe('▲ 18%');
    expect(changeLabel('-0.7 pp')).toBe('▼ 0.7 pp');
    expect(changeLabel('0%')).toBe('= 0%');
    expect(changeLabel('sin comparación')).toBe('sin comparación');
  });
});

describe('SafeMarkdown chat variant', () => {
  it('draws a judged figure in its colour with a pill for its change', () => {
    const { container } = renderChat('El costo subió a [risk: $168 MXN | +18%] esta semana.');
    const figure = container.querySelector('[data-chat-figure="risk"]');
    expect(figure?.textContent).toBe('$168 MXN▲ 18%');
    expect(figure?.firstElementChild?.className).toContain('text-destructive-ink');
    const pill = container.querySelector('[data-chat-change]');
    expect(pill?.className).toContain('bg-destructive/10');
    expect(container.textContent).not.toContain('[risk');
  });

  it('a positive figure reads green and a mark with no change has no pill', () => {
    const { container } = renderChat('Bajó a [positive: $98 MXN].');
    expect(
      container.querySelector('[data-chat-figure="positive"]')?.firstElementChild?.className,
    ).toContain('text-success-ink');
    expect(container.querySelector('[data-chat-change]')).toBeNull();
  });

  it('draws no chips: the window and platforms read as words, inside a list item too', () => {
    const { container } = renderChat(
      '- En [window: últimos 7 días] Meta subió [risk: 3% | +1 pp].\n- Google estable.',
    );
    expect(container.querySelector('[data-chat-window]')).toBeNull();
    expect(container.querySelector('[data-chat-platform]')).toBeNull();
    expect(container.querySelector('li')?.textContent).toContain('En últimos 7 días Meta subió');
    expect(container.querySelector('li [data-chat-figure="risk"]')).not.toBeNull();
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });

  it('a backticked name reads bold, not as a chip', () => {
    const { container } = renderChat('La campaña `Prospección Video` se cansó.');
    const name = container.querySelector('[data-chat-name]');
    expect(name?.textContent).toBe('Prospección Video');
    expect(name?.className).toContain('font-semibold');
    expect(container.querySelector('[data-answer-code="entity"]')).toBeNull();
  });

  it('draws the summary headings as coloured sections and leaves other headings alone', () => {
    const { container } = renderChat(
      '## Lo bueno\nA\n\n## Lo malo\nB\n\n## Qué sigue\nC\n\n## Otro\nD',
    );
    const sections = [...container.querySelectorAll('[data-chat-section]')].map((heading) =>
      heading.getAttribute('data-chat-section'),
    );
    expect(sections).toEqual(['good', 'bad', 'next']);
    expect(container.querySelector('[data-streamdown="heading-2"]')?.textContent).toBe('Otro');
  });

  it('a table keeps the figures in its cells', () => {
    const { container } = renderChat(
      '| | Meta | Google |\n|---|---|---|\n| Costo | $156 | [positive: $112] |',
    );
    expect(container.querySelector('table [data-chat-figure="positive"]')?.textContent).toBe(
      '$112',
    );
  });
});
