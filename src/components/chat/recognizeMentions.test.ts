import { describe, expect, it } from 'bun:test';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import { createMentionRecognizer, mentionTone } from './recognizeMentions';

function item(
  label: string,
  type: AgentMentionSuggestion['type'],
  id = label,
): AgentMentionSuggestion {
  return {
    key: `${type}:${id}`,
    label,
    type,
    source: 'jaina',
    reference: { id, type, label, source: 'jaina' },
  };
}

describe('createMentionRecognizer', () => {
  const recognize = createMentionRecognizer([
    item('Summer Sale', 'campaign'),
    item('Summer Sale Retargeting', 'campaign'),
    item('Reach', 'kpi'),
    item('Brand Voice', 'skill', 'a'),
    item('Brand Voice', 'pipeline', 'b'),
    item('ad', 'campaign'),
    { ...item('Ad sets in Summer Sale', 'campaign', 'x'), childrenLabel: 'Choose an ad set' },
  ]);

  it('finds names case-insensitively across a typed no-break space', () => {
    const text = 'how is summer sale doing';
    expect(recognize(text).map((m) => text.slice(m.start, m.end))).toEqual(['summer sale']);
  });

  it('prefers the longest name and only matches whole words', () => {
    const text = 'Summer Sale Retargeting vs Summer Sales';
    const found = recognize(text);
    expect(found.map((m) => m.suggestion.label)).toEqual(['Summer Sale Retargeting']);
  });

  it('auto-tags unique named items but only highlights metrics and shared names', () => {
    const found = recognize('Reach for Summer Sale with Brand Voice');
    expect(found.map((m) => [m.suggestion.label, m.autoTag])).toEqual([
      ['Reach', false],
      ['Summer Sale', true],
      ['Brand Voice', false],
    ]);
  });

  it('skips short names, folders and an @query being typed', () => {
    expect(recognize('ad spend for @Summer Sale')).toEqual([]);
  });

  it('matches nothing over an empty catalog', () => {
    expect(createMentionRecognizer([])('Summer Sale')).toEqual([]);
  });
});

describe('mentionTone', () => {
  it('uses the platform first, then the kind', () => {
    expect(mentionTone('campaign', { platform: 'meta' })).toBe('meta');
    expect(mentionTone('organic_post', { platform: 'Instagram' })).toBe('meta');
    expect(mentionTone('kpi')).toBe('metric');
    expect(mentionTone('pipeline')).toBe('agent');
    expect(mentionTone('document')).toBeNull();
  });
});
