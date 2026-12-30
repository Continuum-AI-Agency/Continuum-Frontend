import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { render } from '@/i18n/__tests__/render';
import type { AgentMentionProvider, AgentMentionSuggestion } from '@/lib/agent-references';
import { PromptInput } from './prompt-input';
import { MENTION_DRAG_TYPE } from './SessionContentTray';
import type { ChatAttachmentsController } from './useChatAttachments';

class TestResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver ??= TestResizeObserver as unknown as typeof ResizeObserver;

afterEach(cleanup);

function attachmentController(add = mock(), addInlineText = mock()): ChatAttachmentsController {
  return {
    files: [],
    add,
    addInlineText,
    remove: mock(),
    clear: mock(),
    retry: mock(async () => {}),
    isUploading: false,
    hasErrors: false,
    scopeKey: 'test-scope',
  };
}

function pasteText(editor: HTMLElement, text: string): boolean {
  return fireEvent.paste(editor, {
    clipboardData: {
      files: [],
      getData: (type: string) => (type === 'text/plain' ? text : ''),
    },
  });
}

describe('PromptInput pasted text attachments', () => {
  it.each([
    ['multiline text', 'First line\nSecond line'],
    ['text over 280 characters', 'a'.repeat(281)],
  ])('adds %s as ready inline context instead of uploading a document', (_label, text) => {
    const add = mock();
    const addInlineText = mock();
    render(
      <PromptInput
        attachments={attachmentController(add, addInlineText)}
        inlinePastedText
        onSubmit={mock()}
      />,
    );

    const editor = screen.getByRole('textbox');
    expect(pasteText(editor, text)).toBe(false);

    expect(editor.textContent).toBe('');
    expect(addInlineText).toHaveBeenCalledWith(text);
    expect(add).not.toHaveBeenCalled();
  });

  it('leaves a short single-line paste editable', () => {
    const add = mock();
    render(<PromptInput attachments={attachmentController(add)} onSubmit={mock()} />);

    expect(pasteText(screen.getByRole('textbox'), 'Move budget to the strongest campaign')).toBe(
      true,
    );
    expect(add).not.toHaveBeenCalled();
  });
});

describe('PromptInput queued text', () => {
  // The campaign canvas opens the chat and queues its prompt in the same render, so the composer
  // MOUNTS holding queued text — and StrictMode runs a mount effect twice. The prompt went to Jaina
  // doubled (~1,400 characters of canvas said twice) until the insertion was made idempotent.
  it('inserts queued text once, even when its mount effect runs twice', () => {
    const queued = 'Propose the campaign on my canvas.';
    render(
      <StrictMode>
        <PromptInput
          attachments={attachmentController()}
          onSubmit={mock()}
          queuedText={queued}
          onQueuedTextConsumed={() => {}}
        />
      </StrictMode>,
    );

    expect(screen.getByRole('textbox').textContent).toBe(queued);
  });

  // The 09-28 recording: two "Propose via Jaina" clicks left the request in the composer twice.
  it('replaces the draft with a host prefill instead of appending a second copy', () => {
    const queued = 'Propose the campaign on my canvas.';
    const props = {
      attachments: attachmentController(),
      onSubmit: mock(),
      queuedTextMode: 'replace' as const,
    };
    const { rerender } = render(<PromptInput {...props} queuedText={queued} />);
    rerender(<PromptInput {...props} queuedText={null} />);
    rerender(<PromptInput {...props} queuedText={queued} />);

    expect(screen.getByRole('textbox').textContent).toBe(queued);
  });
});

// A question put back after a refused turn, then sent by «Reintentar»: the host takes the copy back.
describe('PromptInput text the host takes back', () => {
  const type = (editor: HTMLElement, text: string) => {
    editor.textContent = text;
    fireEvent.input(editor);
  };

  it('empties the box while it still holds exactly that text', async () => {
    const consumed = mock();
    const props = { attachments: attachmentController(), onSubmit: mock() };
    const { rerender } = render(<PromptInput {...props} queuedText="Resume esto" />);
    const editor = screen.getByRole('textbox');
    expect(editor.textContent).toBe('Resume esto');

    rerender(
      <PromptInput {...props} queuedText={null} withdrawText="Resume esto" onWithdrawTextConsumed={consumed} />,
    );
    await waitFor(() => expect(editor.textContent).toBe(''));
    expect(consumed).toHaveBeenCalledTimes(1);
  });

  it('leaves what the person typed since', async () => {
    const consumed = mock();
    const props = { attachments: attachmentController(), onSubmit: mock() };
    const { rerender } = render(<PromptInput {...props} queuedText="Resume esto" />);
    const editor = screen.getByRole('textbox');
    type(editor, 'Resume esto y tradúcelo');

    rerender(
      <PromptInput {...props} queuedText={null} withdrawText="Resume esto" onWithdrawTextConsumed={consumed} />,
    );
    await waitFor(() => expect(consumed).toHaveBeenCalledTimes(1));
    expect(editor.textContent).toBe('Resume esto y tradúcelo');
  });
});

describe('PromptInput length limit', () => {
  const limit = (max: number, extra = 0) => ({
    max,
    measure: (text: string) => text.length + extra,
    notice: (length: number, of: number) => `Too long (${length} of ${of})`,
  });
  const type = (editor: HTMLElement, text: string) => {
    editor.textContent = text;
    fireEvent.input(editor);
  };

  it('keeps an over-long draft in the box with its count, and sends nothing', () => {
    const onSubmit = mock();
    render(<PromptInput attachments={attachmentController()} limit={limit(10)} onSubmit={onSubmit} />);
    const editor = screen.getByRole('textbox');
    type(editor, 'a'.repeat(12));

    expect(screen.getByTestId('prompt-input-limit').textContent).toBe('Too long (12 of 10)');
    expect(editor.getAttribute('aria-invalid')).toBe('true');
    expect(editor.getAttribute('aria-describedby')).toBe(
      screen.getByTestId('prompt-input-limit').id,
    );
    expect(screen.getByRole('button', { name: 'Send message' })).toHaveProperty('disabled', true);
    fireEvent.keyDown(editor, { key: 'Enter' });
    fireEvent.submit(editor.closest('form') as HTMLFormElement);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(editor.textContent).toBe('a'.repeat(12));
  });

  it('counts what the host adds to the typed text, and sends again once it fits', () => {
    const onSubmit = mock();
    render(<PromptInput attachments={attachmentController()} limit={limit(10, 5)} onSubmit={onSubmit} />);
    const editor = screen.getByRole('textbox');
    type(editor, 'abcdefgh');
    expect(screen.getByTestId('prompt-input-limit').textContent).toBe('Too long (13 of 10)');

    type(editor, 'abcde');
    expect(screen.queryByTestId('prompt-input-limit')).toBeNull();
    expect(editor.hasAttribute('aria-invalid')).toBe(false);
    fireEvent.submit(editor.closest('form') as HTMLFormElement);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toBe('abcde');
  });
});

describe('workspace reference cards', () => {
  it('shows two distinct cards for same-name nodes, deduplicates repeated drops and keeps a KPI in the turn', () => {
    const onSubmit = mock();
    const refs = [
      {
        id: 'first',
        type: 'canvas_node' as const,
        label: 'Hero',
        source: 'organic' as const,
        metadata: { roomId: 'r', text: 'Blue' },
      },
      {
        id: 'second',
        type: 'canvas_node' as const,
        label: 'Hero',
        source: 'organic' as const,
        metadata: { roomId: 'r', text: 'Green' },
      },
      {
        id: 'reach',
        type: 'kpi' as const,
        label: 'Reach',
        source: 'organic' as const,
        metadata: { value: 52, metricKey: 'reach' },
      },
    ];
    const queued = [...refs, refs[0]!].map((reference) => ({
      key: reference.id,
      ...reference,
      reference,
    }));
    render(
      <PromptInput
        attachments={attachmentController()}
        queuedMentionSuggestions={queued}
        onSubmit={onSubmit}
      />,
    );
    const editor = screen.getByRole('textbox');
    expect(
      [...editor.querySelectorAll('[data-reference-id]')].map((el) =>
        el.getAttribute('data-reference-id'),
      ),
    ).toEqual(['first', 'second', 'reach']);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.submit(editor.closest('form') as HTMLFormElement);
    expect(onSubmit.mock.calls[0]?.[2]).toEqual(refs);
    expect(editor.textContent).toBe('');
  });
});

describe('PromptInput dropped references', () => {
  it('turns a dragged session item into a chip the turn carries as a reference', () => {
    const onSubmit = mock();
    render(<PromptInput attachments={attachmentController()} onSubmit={onSubmit} />);
    const reference = {
      id: 'draft-1',
      type: 'draft' as const,
      label: 'Summer launch',
      source: 'organic' as const,
      metadata: { draftId: 'draft-1' },
    };
    const payload = JSON.stringify({ key: 'draft:draft-1', ...reference, reference });
    const dataTransfer = {
      types: [MENTION_DRAG_TYPE],
      files: [],
      getData: (type: string) => (type === MENTION_DRAG_TYPE ? payload : ''),
    };

    const form = screen.getByRole('textbox').closest('form') as HTMLFormElement;
    expect(fireEvent.dragOver(form, { dataTransfer })).toBe(false);
    fireEvent.drop(form, { dataTransfer });
    expect(screen.getByRole('textbox').textContent).toContain('Summer launch');

    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[2]).toEqual([reference]);
  });

  it('ignores a malformed payload under the reference type', () => {
    const onSubmit = mock();
    render(<PromptInput attachments={attachmentController()} onSubmit={onSubmit} />);
    const form = screen.getByRole('textbox').closest('form') as HTMLFormElement;
    fireEvent.drop(form, {
      dataTransfer: { types: [MENTION_DRAG_TYPE], files: [], getData: () => '{not json' },
    });
    expect(screen.getByRole('textbox').textContent).toBe('');
  });
});

describe('PromptInput mention search', () => {
  type Search = { query: string; signal: AbortSignal | undefined };
  const folder: AgentMentionSuggestion = {
    key: 'folder:media',
    label: 'Media library',
    type: 'media_asset',
    source: 'organic',
    childrenLabel: 'Your files',
    isFolder: true,
  };

  /** Types like a person: one input and one keyup per character, with no pause between them. */
  function type(editor: HTMLElement, text: string) {
    for (let end = 1; end <= text.length; end += 1) {
      editor.textContent = text.slice(0, end);
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      fireEvent.input(editor);
      fireEvent.keyUp(editor, { key: text[end - 1] });
    }
  }

  function renderSearching(answer: (search: Search) => Promise<AgentMentionSuggestion[]>) {
    const searches: Search[] = [];
    const opened: string[] = [];
    const provider: AgentMentionProvider = {
      getSuggestions: ({ query, signal }) => {
        const search = { query, signal };
        searches.push(search);
        return answer(search);
      },
      getChildSuggestions: (parent, query) => {
        opened.push(`${parent.key}:${query}`);
        return [];
      },
    };
    render(<PromptInput mentionProvider={provider} onSubmit={mock()} />);
    return { editor: screen.getByRole('textbox'), searches, opened };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 450));

  it('opens on @ at once, then searches one time for a word typed in one go', async () => {
    const { editor, searches } = renderSearching(async () => [folder]);
    type(editor, '@');
    expect(searches.map((search) => search.query)).toEqual(['']);

    type(editor, '@summer_shoot');
    await settle();
    expect(searches.map((search) => search.query)).toEqual(['', 'summer_shoot']);
  });

  it('does not search again for a key or a click that leaves the word as it was', async () => {
    const { editor, searches } = renderSearching(async () => [folder]);
    type(editor, '@hero');
    await settle();
    const before = searches.length;
    fireEvent.keyUp(editor, { key: 'ArrowDown' });
    fireEvent.keyUp(editor, { key: 'Shift' });
    fireEvent.mouseUp(editor);
    await settle();
    expect(searches).toHaveLength(before);
  });

  it('cancels the search it no longer needs and never shows its late answer', async () => {
    const answers = new Map<string, (items: AgentMentionSuggestion[]) => void>();
    const { editor, searches } = renderSearching(
      ({ query }) => new Promise((resolve) => answers.set(query, resolve)),
    );
    type(editor, '@her');
    await settle();
    type(editor, '@hero');
    await settle();
    const [her, hero] = ['her', 'hero'].map((word) => searches.find((s) => s.query === word));
    expect(her?.signal?.aborted).toBe(true);
    expect(hero?.signal?.aborted).toBe(false);

    answers.get('hero')?.([{ ...folder, key: 'new', label: 'Hero packshot' }]);
    answers.get('her')?.([{ ...folder, key: 'old', label: 'Herbs flatlay' }]);
    await waitFor(() => expect(screen.getByText('Hero packshot')).toBeTruthy());
    expect(screen.queryByText('Herbs flatlay')).toBeNull();
  });

  it('opens a folder at once: only typing waits', async () => {
    const { editor, opened } = renderSearching(async () => [folder]);
    type(editor, '@me');
    fireEvent.click(await screen.findByText('Media library'));
    expect(opened).toEqual(['folder:media:me']);
  });
});
