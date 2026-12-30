import { describe, expect, it } from 'bun:test';
import { renderHook } from '@/i18n/__tests__/render';
import type { ConversationMessage } from './types';
import { useTranscriptShape } from './useTranscriptShape';

const asked: ConversationMessage = { id: 'u1', role: 'user', content: 'Plan my week' };
const answer = (content: string, over: Partial<ConversationMessage> = {}): ConversationMessage => ({
  id: 'a1',
  role: 'assistant',
  content,
  ...over,
});

const mount = (messages: ConversationMessage[], streaming: string | null) =>
  renderHook(
    (props: { messages: ConversationMessage[]; streaming: string | null }) =>
      useTranscriptShape(props.messages, props.streaming),
    { initialProps: { messages, streaming } },
  );

describe('useTranscriptShape', () => {
  it('is the same array while only the answer being written grows', () => {
    const view = mount([asked, answer('He')], 'a1');
    const first = view.result.current;
    view.rerender({ messages: [asked, answer('Hello')], streaming: 'a1' });
    expect(view.result.current).toBe(first);
  });

  it('changes when that answer calls a tool, and when the turn ends', () => {
    const view = mount([asked, answer('He')], 'a1');
    const first = view.result.current;
    const toolCalls = [{ toolCallId: 'c1', toolName: 'getDraft', args: {} }];
    view.rerender({ messages: [asked, answer('He', { toolCalls })], streaming: 'a1' });
    const second = view.result.current;
    expect(second).not.toBe(first);
    expect(second[1]?.toolCalls).toBe(toolCalls);
    view.rerender({ messages: [asked, answer('Hello', { toolCalls })], streaming: null });
    expect(view.result.current[1]?.content).toBe('Hello');
  });
});
