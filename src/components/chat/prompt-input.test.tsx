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

describe('PromptInput recognised names', () => {
  const campaign: AgentMentionSuggestion = {
    key: 'campaign:c1',
    label: 'Summer Sale',
    type: 'campaign',
    source: 'jaina',
    reference: {
      id: 'c1',
      type: 'campaign',
      label: 'Summer Sale',
      source: 'jaina',
      metadata: { campaignId: 'c1', platform: 'meta' },
    },
    dataPreview: {
      window: 'Last 7 days',
      stats: [
        { label: 'Spend', value: '$1,200', change: 12.5 },
        { label: 'ROAS', value: '3.10', change: null },
      ],
      series: [3, 5, 4],
    },
  };
  const reach: AgentMentionSuggestion = {
    key: 'kpi:reach',
    label: 'Reach',
    type: 'kpi',
    source: 'jaina',
    reference: { id: 'reach', type: 'kpi', label: 'Reach', source: 'jaina' },
  };
  const provider: AgentMentionProvider = {
    getSuggestions: () => [],
    getRecognizable: async () => [campaign, reach],
  };

  // Stands in for a keystroke: the draft becomes `text` with the caret at its end.
  function type(editor: HTMLElement, text: string) {
    const node = document.createTextNode(text);
    editor.replaceChildren(node);
    const range = document.createRange();
    range.setStart(node, text.length);
    range.collapse(true);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    fireEvent.input(editor, { inputType: 'insertText', data: text.at(-1) });
  }

  const chips = (editor: HTMLElement) => editor.querySelectorAll('[data-mention-chip]');

  it('tags a typed campaign name when the word ends and pulls up its figures', async () => {
    const onSubmit = mock();
    render(<PromptInput mentionProvider={provider} mentionSource="jaina" onSubmit={onSubmit} />);
    const editor = screen.getByRole('textbox');

    await waitFor(() => {
      type(editor, 'how is Summer Sale ');
      expect(chips(editor)).toHaveLength(1);
    });
    expect(chips(editor)[0]?.getAttribute('data-mention-tone')).toBe('meta');
    expect(screen.getByText('$1,200')).toBeDefined();
    expect(screen.getByText('+12.5%')).toBeDefined();

    fireEvent.submit(editor.closest('form') as HTMLFormElement);
    expect(onSubmit.mock.calls[0]?.[2]).toEqual([campaign.reference]);
  });

  it('turns the tag back into text on Escape and leaves that name alone after', async () => {
    render(<PromptInput mentionProvider={provider} onSubmit={mock()} />);
    const editor = screen.getByRole('textbox');
    await waitFor(() => {
      type(editor, 'how is Summer Sale ');
      expect(chips(editor)).toHaveLength(1);
    });

    fireEvent.keyDown(editor, { key: 'Escape' });
    expect(chips(editor)).toHaveLength(0);
    expect(editor.textContent).toBe('how is Summer Sale ');

    type(editor, 'and Summer Sale ');
    expect(chips(editor)).toHaveLength(0);
  });

  it('only highlights a metric word until Tab tags it', async () => {
    render(<PromptInput mentionProvider={provider} onSubmit={mock()} />);
    const editor = screen.getByRole('textbox');
    // The campaign proves the catalog has loaded; the metric beside it must stay text.
    await waitFor(() => {
      type(editor, 'Summer Sale ');
      expect(chips(editor)).toHaveLength(1);
    });
    type(editor, 'grow Reach ');
    expect(chips(editor)).toHaveLength(0);

    fireEvent.keyDown(editor, { key: 'Tab' });
    expect(chips(editor)).toHaveLength(1);
    expect(chips(editor)[0]?.getAttribute('data-mention-tone')).toBe('metric');
  });
});
