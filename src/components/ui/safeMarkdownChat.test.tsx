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

  it('chips a platform name, never a sister product or a word that only contains it', () => {
    expect(encodeChatMarkdown('Google Analytics y Metadata')).toBe('Google Analytics y Metadata');
    expect(encodeChatMarkdown('En Meta Ads.')).toContain('platformmetaMeta Ads');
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

  it('draws the window and each platform as a chip, inside a list item too', () => {
    const { container } = renderChat(
      '- En [window: últimos 7 días] Meta subió y TikTok no gastó.\n- Google estable.',
    );
    expect(container.querySelector('[data-chat-window]')?.textContent).toBe('últimos 7 días');
    const platforms = [...container.querySelectorAll('[data-chat-platform]')].map((chip) =>
      chip.getAttribute('data-chat-platform'),
    );
    expect(platforms).toEqual(['meta', 'tiktok', 'google']);
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });

  it('a backticked name is still the entity chip', () => {
    const { container } = renderChat('La campaña `Prospección Video` se cansó.');
    expect(container.querySelector('[data-answer-code="entity"]')?.textContent).toBe(
      'Prospección Video',
    );
  });
});
