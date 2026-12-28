import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render, waitFor } from '@testing-library/react';
import { SafeMarkdown } from './SafeMarkdown';

afterEach(cleanup);

describe('SafeMarkdown while an answer streams', () => {
  it('keeps the finished blocks on the page when the last token lands', () => {
    const view = render(
      <SafeMarkdown content={'Primero.\n\nSegun'} mode="streaming" variant="chat" />,
    );
    const first = view.container.querySelector('p');
    view.rerender(<SafeMarkdown content={'Primero.\n\nSegundo.'} mode="static" variant="chat" />);
    expect(view.container.querySelector('p')).toBe(first);
    expect(view.container.textContent).toBe('Primero.Segundo.');
  });

  it('repairs unfinished markdown only until the answer is finished', () => {
    const view = render(<SafeMarkdown content="Un **costo" mode="streaming" variant="answer" />);
    expect(view.container.textContent).toBe('Un costo');
    view.rerender(<SafeMarkdown content="Un **costo" mode="static" variant="answer" />);
    expect(view.container.textContent).toBe('Un **costo');
  });

  it('holds a half-delivered mark back instead of showing its markup', () => {
    const view = render(
      <SafeMarkdown content="Subió a [risk: $168 M" mode="streaming" variant="chat" />,
    );
    expect(view.container.textContent?.trim()).toBe('Subió a');
    view.rerender(
      <SafeMarkdown content="Subió a [risk: $168 MXN | +18%]." mode="streaming" variant="chat" />,
    );
    expect(view.container.querySelector('[data-chat-figure="risk"]')?.textContent).toBe(
      '$168 MXN▲ 18%',
    );
  });
});

describe('SafeMarkdown plugins', () => {
  it('shows a formula once its plugin arrives, and money never asks for it', async () => {
    const money = render(<SafeMarkdown content="De $100 a $200" mode="static" />);
    expect(money.container.textContent).toBe('De $100 a $200');
    const { container } = render(<SafeMarkdown content="$$x^2$$" mode="static" />);
    await import('./markdownMath');
    await waitFor(() => expect(container.querySelector('.katex')).not.toBeNull());
  }, 60_000);
});

it('draws two marks that touch as two marks', () => {
  const { container } = render(
    <SafeMarkdown content="[risk: 1.1%][positive: 2.4%]" mode="static" variant="chat" />,
  );
  expect(container.querySelectorAll('[data-chat-figure]')).toHaveLength(2);
});
