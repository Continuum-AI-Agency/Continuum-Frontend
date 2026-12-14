import { describe, expect, it } from 'bun:test';
import { mediaCostLine, mediaCostPlan } from '../headless-content/costPlan';
import { organicStreamFrameSchema } from '../streaming/organic';
import {
  DRAFT_MEDIA_MAX_DRAFTS,
  draftMediaProgressSchema,
  draftMediaQuoteSchema,
  GENERATE_DRAFT_MEDIA_TOOL,
} from './draft-media';

const plan = mediaCostPlan([mediaCostLine('image', 'Image (1K)', 'nano-banana-2@1k', 1)], 0.21);

const quote = {
  items: [
    {
      draftId: 'd-1',
      platform: 'instagram',
      format: 'image' as const,
      label: 'Tres ideas para una sala pequeña',
      scheduledAt: '2036-12-01T15:00:00.000Z',
      images: 1,
      needsPreview: true,
      expectedUsd: 0.11,
      capUsd: 0.25,
      billedExpectedUsd: 0.13,
      billedCapUsd: 0.29,
      billedCapCredits: 29,
    },
  ],
  skipped: [{ draftId: 'd-2', reason: 'video' as const, label: null }],
  costPlan: plan,
  totalBilledCapCredits: 29,
};

describe('draft media contracts', () => {
  it('a quote rides the approval frame of generate_draft_media', () => {
    const frame = organicStreamFrameSchema.parse({
      type: 'tool.approval_required',
      data: {
        approvalId: 'a-1',
        toolCallId: 'c-1',
        toolName: GENERATE_DRAFT_MEDIA_TOOL,
        input: { draftIds: ['d-1'] },
        draftMediaQuote: quote,
        costPlan: plan,
      },
    });
    expect(frame.type).toBe('tool.approval_required');
  });

  it('separates preview-only video approval from a priced render with scenes', () => {
    const video = { ...quote.items[0], format: 'video', images: 0, needsPreview: false };
    expect(draftMediaQuoteSchema.safeParse({ ...quote, items: [video] }).success).toBe(false);
    expect(
      draftMediaQuoteSchema.safeParse({ ...quote, items: [{ ...video, scenes: 3 }] }).success,
    ).toBe(true);
    expect(
      draftMediaQuoteSchema.safeParse({
        ...quote,
        items: [{ ...video, format: 'video_preview', needsPreview: true }],
      }).success,
    ).toBe(true);
  });
  it('a quote is strict: no URL or unknown field rides along', () => {
    const withUrl = { ...quote, items: [{ ...quote.items[0], imageUrl: 'https://x/y.png' }] };
    expect(draftMediaQuoteSchema.safeParse(withUrl).success).toBe(false);
  });

  it('progress is one card per tool call, bounded by the batch', () => {
    const items = Array.from({ length: DRAFT_MEDIA_MAX_DRAFTS + 1 }, (_, i) => ({
      draftId: `d-${i}`,
      label: null,
      format: 'image' as const,
      state: 'queued' as const,
    }));
    expect(
      draftMediaProgressSchema.safeParse({ toolCallId: 'c', items, done: false }).success,
    ).toBe(false);
    const frame = organicStreamFrameSchema.parse({
      type: 'ui.draft_media',
      data: { toolCallId: 'c', items: items.slice(0, 1), done: false },
    });
    expect(frame.type).toBe('ui.draft_media');
  });
});
