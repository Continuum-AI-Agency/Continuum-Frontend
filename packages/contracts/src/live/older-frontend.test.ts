// The Backend can ship before the Frontend. What a newer Backend sends must still draw here: a card
// with an unknown button drew nothing, and an action line with an unknown tag printed as raw text.
import { describe, expect, test } from 'bun:test';
import { parseChatActionLine, stripChatActions } from './chat-format';
import { executionCardActionSchema } from './executions';

describe('reads what a newer Backend sends', () => {
  test('a plan card may offer "discard"', () => {
    for (const action of ['approve_and_execute', 'edit', 'discard']) {
      expect(executionCardActionSchema.safeParse(action).success).toBe(true);
    }
  });

  test('an action line may say what it changes, or that it is a task', () => {
    const change = '[action high change meta: Pause two ads | lower cost | why: Tired creative]';
    expect(parseChatActionLine(change)).toMatchObject({ kind: 'change', platform: 'meta' });
    expect(parseChatActionLine('[action low task: Ask for photos | better reach]')).toMatchObject({
      kind: 'task',
    });
    expect(parseChatActionLine('[action high: Pause two ads | lower cost]')).not.toBeNull();
    expect(stripChatActions(change)).not.toContain('[action');
  });
});
