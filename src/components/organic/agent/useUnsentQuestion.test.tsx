// The studio composer around a question refused for an expired session: the real PromptInput and
// the hook the panel wires to it, with an attachments controller that keeps its chips in state as
// useChatAttachments does. Shape fixtures only.

import { afterEach, describe, expect, it } from 'bun:test';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { Attachment } from '@/components/chat/attachments';
import { PASTED_TEXT_ONLY_PROMPT, PromptInput } from '@/components/chat/prompt-input';
import type { ChatAttachmentsController } from '@/components/chat/useChatAttachments';
import { render } from '@/i18n/__tests__/render';
import { AGENT_NOTICE_TEXT } from './agentNotices';
import { keepUnsentDraft, takeUnsentDraft } from './unsentDraft';
import { useUnsentQuestion } from './useUnsentQuestion';

class TestResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= TestResizeObserver as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

const BRAND = 'brand-1';
const THREAD = 'thread-1';
const pasted = (text: string): Attachment => ({
  id: `sent-${text}`,
  kind: 'inline-text',
  name: 'pasted-text.txt',
  type: 'text/plain',
  status: 'ready',
  text,
});

type Api = ReturnType<typeof useUnsentQuestion> & { files: Attachment[] };

function Studio({ api }: { api: { current: Api | null } }) {
  const [files, setFiles] = useState<Attachment[]>([]);
  const counter = useRef(0);
  const addInlineText = useCallback((text: string) => {
    counter.current += 1;
    const id = `chip-${counter.current}`;
    setFiles((previous) => [...previous, { ...pasted(text), id }]);
  }, []);
  const remove = useCallback((id: string) => {
    setFiles((previous) => previous.filter((file) => file.id !== id));
  }, []);
  const attachments = useMemo<ChatAttachmentsController>(
    () => ({
      files,
      add: () => {},
      addInlineText,
      remove,
      clear: () => setFiles([]),
      retry: async () => {},
      isUploading: false,
      hasErrors: false,
      scopeKey: 'test-scope',
    }),
    [files, addInlineText, remove],
  );
  const [queued, setQueued] = useState<string | null>(null);
  const unsent = useUnsentQuestion({
    brandId: BRAND,
    sessionId: THREAD,
    attachments,
    putText: setQueued,
  });
  api.current = { ...unsent, files };
  return (
    <PromptInput
      attachments={attachments}
      inlinePastedText
      onSubmit={() => {}}
      queuedText={queued}
      onQueuedTextConsumed={() => setQueued(null)}
      withdrawText={unsent.withdrawText}
      onWithdrawTextConsumed={unsent.withdrawn}
    />
  );
}

function open() {
  const api: { current: Api | null } = { current: null };
  render(<Studio api={api} />);
  const current = () => {
    if (!api.current) throw new Error('not rendered');
    return api.current;
  };
  return { current, editor: screen.getByRole('textbox') };
}

describe('a question refused for an expired session, in the studio composer', () => {
  it('comes back with its pasted text, and leaves the box once «Reintentar» sends it', async () => {
    const { current, editor } = open();
    act(() => current().refused(THREAD, 'Resume esto', [pasted('Bloque A')]));
    await waitFor(() => expect(editor.textContent).toBe('Resume esto'));
    expect(current().files.map((file) => file.text)).toEqual(['Bloque A']);

    const draft = current().retrying(THREAD, 'Resume esto');
    expect(draft).toEqual({ text: 'Resume esto', pasted: ['Bloque A'] });
    act(() => current().retried(THREAD, draft, {}));
    await waitFor(() => expect(editor.textContent).toBe(''));
    expect(current().files).toEqual([]);
    expect(takeUnsentDraft(BRAND, THREAD)).toBeNull();
  });

  it('keeps what the person typed since, and takes the pasted copy all the same', async () => {
    const { current, editor } = open();
    act(() => current().refused(THREAD, 'Resume esto', [pasted('Bloque A')]));
    await waitFor(() => expect(editor.textContent).toBe('Resume esto'));
    editor.textContent = 'Resume esto, más corto';
    fireEvent.input(editor);

    act(() => current().retried(THREAD, current().retrying(THREAD, 'Resume esto'), {}));
    await waitFor(() => expect(current().files).toEqual([]));
    expect(editor.textContent).toBe('Resume esto, más corto');
  });

  it('stays in the box and in the tab when «Reintentar» is refused again', async () => {
    const { current, editor } = open();
    act(() => current().refused(THREAD, 'Resume esto', [pasted('Bloque A')]));
    await waitFor(() => expect(editor.textContent).toBe('Resume esto'));

    const draft = current().retrying(THREAD, 'Resume esto');
    act(() => current().retried(THREAD, draft, { error: AGENT_NOTICE_TEXT.turn_signed_out }));
    expect(editor.textContent).toBe('Resume esto');
    expect(current().files).toHaveLength(1);
    expect(takeUnsentDraft(BRAND, THREAD)).toEqual({ text: 'Resume esto', pasted: ['Bloque A'] });
  });

  it('stays in the box when «Reintentar» fails for another reason', async () => {
    const { current, editor } = open();
    act(() => current().refused(THREAD, 'Resume esto', []));
    await waitFor(() => expect(editor.textContent).toBe('Resume esto'));
    act(() =>
      current().retried(THREAD, current().retrying(THREAD, 'Resume esto'), {
        error: AGENT_NOTICE_TEXT.turn_busy,
      }),
    );
    expect(editor.textContent).toBe('Resume esto');
  });

  it('brings a paste sent with nothing typed back as the paste alone', async () => {
    const { current, editor } = open();
    act(() => current().refused(THREAD, PASTED_TEXT_ONLY_PROMPT, [pasted('Bloque A')]));
    await waitFor(() => expect(current().files).toHaveLength(1));
    expect(editor.textContent).toBe('');
  });

  it('is in the box again, pasted text included, back from signing in', async () => {
    keepUnsentDraft(BRAND, THREAD, { text: 'Resume esto', pasted: ['Bloque A', 'Bloque B'] });
    const { current, editor } = open();
    await waitFor(() => expect(editor.textContent).toBe('Resume esto'));
    expect(current().files.map((file) => file.text)).toEqual(['Bloque A', 'Bloque B']);
    // Read once: the tab no longer holds it.
    expect(takeUnsentDraft(BRAND, THREAD)).toBeNull();
  });

  it('forgets the copy put back once a new question is sent from the box', async () => {
    const { current, editor } = open();
    act(() => current().refused(THREAD, 'Resume esto', []));
    await waitFor(() => expect(editor.textContent).toBe('Resume esto'));
    act(() => current().sending(THREAD));
    expect(takeUnsentDraft(BRAND, THREAD)).toBeNull();
    // A later Retry of an older turn has no copy to take back.
    act(() => current().retried(THREAD, current().retrying(THREAD, 'Otra'), {}));
    expect(editor.textContent).toBe('Resume esto');
  });
});
