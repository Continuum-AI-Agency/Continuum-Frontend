import { afterEach, describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { useStudioStore } from '../stores/useStudioStore';
import { ReferenceTextarea } from './ReferenceTextarea';

function Prompt() {
  const [draft, setDraft] = useState('Use here');
  return <ReferenceTextarea value={draft} onValueChange={setDraft} nodeId="prompt" />;
}

describe('inline reference UI', () => {
  afterEach(cleanup);
  it('inserts a reference at the caret and commits its validated wire', async () => {
    const position = { x: 0, y: 0 };
    useStudioStore.setState({
      brandId: undefined,
      nodes: [
        { id: 'prompt', type: 'string', position, data: { value: 'Use here' } },
        { id: 'art', type: 'image', position, data: { label: 'Hero' } },
      ],
      edges: [],
    });
    const page = render(
      <QueryClientProvider client={new QueryClient()}>
        <Prompt />
      </QueryClientProvider>,
    );
    const textarea = page.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.input(textarea, {
      inputType: 'insertText',
      target: { value: 'Use @here', selectionStart: 5, selectionEnd: 5 },
    });
    const option = await page.findByText('Hero', {}, { timeout: 3000 });
    fireEvent.click(option);
    await waitFor(() => expect(textarea.value).toBe('Use @Hero here'));
    expect(useStudioStore.getState().edges[0]).toMatchObject({
      source: 'art',
      target: 'prompt',
      sourceHandle: 'image',
      targetHandle: 'image',
    });
  });
});
