import { afterEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { ChatPreview, DocumentPreviewCard, SourcePreviewCard } from './ChatPreview';

afterEach(cleanup);

function renderPreview(onClick: () => void) {
  return render(
    <ChatPreview
      trigger={
        <button type="button" onClick={onClick}>
          brief.pdf
        </button>
      }
    >
      <p>Preview body</p>
    </ChatPreview>,
  );
}

const card = () => document.querySelector('[data-testid="chat-preview"]');

describe('ChatPreview', () => {
  it('previews on the first touch tap without acting, and acts on the second', async () => {
    const onClick = mock(() => undefined);
    const { getByRole } = renderPreview(onClick);
    const trigger = getByRole('button', { name: 'brief.pdf' });

    act(() => {
      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.click(trigger);
    });

    await waitFor(() => expect(card()).not.toBeNull());
    expect(onClick).not.toHaveBeenCalled();
    // Open, the card describes its trigger for a screen reader.
    expect(trigger.getAttribute('aria-describedby')).toBe(card()?.id ?? null);

    act(() => {
      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.click(trigger);
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('acts at once on a mouse click and on a keyboard press', () => {
    const onClick = mock(() => undefined);
    const { getByRole } = renderPreview(onClick);
    const trigger = getByRole('button', { name: 'brief.pdf' });

    act(() => {
      fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
      fireEvent.click(trigger);
    });
    // A keyboard activation is a click with no pointer before it.
    act(() => {
      fireEvent.click(trigger);
    });

    expect(onClick).toHaveBeenCalledTimes(2);
    expect(card()).toBeNull();
  });

  it('preserves the original description while a media card opens and closes', async () => {
    const { getByRole, findByTestId } = render(
      <ChatPreview
        media
        trigger={
          <button type="button" aria-describedby="credit">
            Post
          </button>
        }
      >
        <p>Cover</p>
      </ChatPreview>,
    );
    const trigger = getByRole('button', { name: 'Post' });
    fireEvent.pointerDown(trigger, { pointerType: 'touch' });
    fireEvent.click(trigger);
    const preview = await findByTestId('chat-preview');
    expect(trigger.getAttribute('aria-describedby')).toBe('credit ' + preview.id);
    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => expect(trigger.getAttribute('aria-describedby')).toBe('credit'));
  });

  it('closes on Escape', async () => {
    const { getByRole } = renderPreview(() => undefined);
    const trigger = getByRole('button', { name: 'brief.pdf' });

    act(() => {
      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.click(trigger);
    });
    await waitFor(() => expect(card()).not.toBeNull());

    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    });
    await waitFor(() => expect(trigger.getAttribute('aria-describedby')).toBeNull());
  });
});

describe('preview cards', () => {
  it('says where a link goes before the reader goes there', () => {
    const { getByText } = render(<SourcePreviewCard href="http://www.example.com/pricing?a=1" />);

    expect(getByText('example.com')).toBeTruthy();
    expect(getByText('/pricing?a=1')).toBeTruthy();
    expect(getByText('example.com (opens in a new tab)')).toBeTruthy();
  });

  it('names a document, its format and its status, with pasted text as the excerpt', () => {
    const { getByText } = render(
      <DocumentPreviewCard
        name="notes.md"
        mediaType=""
        status="Temporary · 14d"
        excerpt={'First line\nSecond line'}
      />,
    );

    expect(getByText('notes.md')).toBeTruthy();
    expect(getByText('MD · Temporary · 14d')).toBeTruthy();
    expect(getByText(/First line/)).toBeTruthy();
  });
});
