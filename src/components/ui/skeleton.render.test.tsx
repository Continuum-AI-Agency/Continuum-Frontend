import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { SkeletonText } from './skeleton';

afterEach(cleanup);

// A placeholder's words size its bar and must never read as page text: a figure in them was
// taken for the account's spend by anything reading the page before the real read landed.
describe('SkeletonText', () => {
  it('keeps plain words out of the text layer and draws them from data-words', () => {
    const { container } = render(
      <p>
        <SkeletonText wrap>The account spent 12,345 MXN in 7 days.</SkeletonText>
      </p>,
    );
    const bar = container.querySelector('[data-slot="skeleton-text"]');
    expect(bar?.getAttribute('data-words')).toBe('The account spent 12,345 MXN in 7 days.');
    expect(bar?.className).toContain('skeleton-words');
    expect(bar?.className).toContain('skeleton-glint-inline');
    expect(bar?.getAttribute('aria-hidden')).toBe('true');
    expect(container.textContent).toBe('');
  });

  it('joins words passed as several parts, numbers included', () => {
    const { container } = render(<SkeletonText>{19598} MXN</SkeletonText>);
    const bar = container.querySelector('[data-slot="skeleton-text"]');
    expect(bar?.getAttribute('data-words')).toBe('19598 MXN');
    expect(container.textContent).toBe('');
  });

  it('renders element children as they are, with no data-words', () => {
    const { container } = render(
      <SkeletonText>
        <span data-testid="inner">x</span>
      </SkeletonText>,
    );
    const bar = container.querySelector('[data-slot="skeleton-text"]');
    expect(bar?.hasAttribute('data-words')).toBe(false);
    expect(bar?.className).not.toContain('skeleton-words');
    expect(container.querySelector('[data-testid="inner"]')?.textContent).toBe('x');
  });

  it('keeps the one-line bar for a label or a figure', () => {
    const { container } = render(<SkeletonText className="text-xs">Review</SkeletonText>);
    const bar = container.querySelector('[data-slot="skeleton-text"]');
    expect(bar?.className).toContain('truncate');
    expect(bar?.className).toContain('text-xs');
    expect(bar?.className).toContain('text-transparent');
  });
});
