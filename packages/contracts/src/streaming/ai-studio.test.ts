import { describe, expect, it } from 'bun:test';

import {
  aiStudioComposerFrameSchema,
  aiStudioImageResultEventSchema,
  aiStudioReferenceImageSchema,
  aiStudioVideoResultEventSchema,
  CANVAS_NO_CHANGE_WARNING_CODE,
} from './ai-studio';

describe('aiStudioComposerFrameSchema', () => {
  it('accepts an optional server-minted run id on composer.started', () => {
    const parsed = aiStudioComposerFrameSchema.parse({
      type: 'composer.started',
      data: { roomId: 'room-1', runId: 'canvas_run_1' },
    });
    expect(parsed.data).toEqual({ roomId: 'room-1', runId: 'canvas_run_1' });
  });

  it('accepts an optimistic graph patch', () => {
    expect(
      aiStudioComposerFrameSchema.safeParse({
        type: 'composer.patch',
        data: {
          nodes: [{ id: 'prompt', type: 'string', position: { x: 0, y: 0 }, data: {} }],
          edges: [],
        },
      }).success,
    ).toBe(true);
  });
});

describe('aiStudioReferenceImageSchema', () => {
  it('accepts a signed url reference (preferred path)', () => {
    const parsed = aiStudioReferenceImageSchema.safeParse({
      image_url: 'https://project.supabase.co/storage/v1/object/sign/media-library/x.png?token=abc',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.mime_type).toBe('image/png');
  });

  it('accepts a base64 reference (fallback path)', () => {
    const parsed = aiStudioReferenceImageSchema.safeParse({
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCA',",
      mime_type: 'image/jpeg',
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts the url alias for image_url', () => {
    const parsed = aiStudioReferenceImageSchema.safeParse({
      url: 'https://cdn.example.com/a.png',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects a reference with neither data nor a url', () => {
    const parsed = aiStudioReferenceImageSchema.safeParse({ mime_type: 'image/png' });
    expect(parsed.success).toBe(false);
  });
});

describe('aiStudioImageResultEventSchema', () => {
  it('accepts a url-first result with no base64', () => {
    const parsed = aiStudioImageResultEventSchema.safeParse({
      mime_type: 'image/png',
      signed_url:
        'https://project.supabase.co/storage/v1/object/sign/brand-profile-assets/x.png?token=abc',
      bucket: 'brand-profile-assets',
      path: 'brand/canvas-creations/4K/x.png',
      resolution: '4K',
      delivery: 'durable',
      size_bytes: 123,
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts a base64 fallback result', () => {
    const parsed = aiStudioImageResultEventSchema.safeParse({
      mime_type: 'image/png',
      base64: 'iVBORw0KGgo=',
      data_url: 'data:image/png;base64,iVBORw0KGgo=',
    });
    expect(parsed.success).toBe(true);
  });

  it('requires mime_type', () => {
    const parsed = aiStudioImageResultEventSchema.safeParse({ signed_url: 'https://x' });
    expect(parsed.success).toBe(false);
  });
});

describe('aiStudioVideoResultEventSchema', () => {
  it('accepts a url-first video result', () => {
    const parsed = aiStudioVideoResultEventSchema.safeParse({
      mime_type: 'video/mp4',
      signed_url:
        'https://project.supabase.co/storage/v1/object/sign/brand-profile-assets/x.mp4?token=abc',
      download_url: null,
      bytes: 1234,
    });
    expect(parsed.success).toBe(true);
  });
});

// The composer's terminal frame carries whether the turn actually changed the canvas.
// Before 2026-09-16 the composer union reused the shared `responseDoneSchema`, whose
// payload is an open record — so neither `summary` nor `changed` was declared anywhere,
// and a Backend-only field would have crossed the FE↔BE boundary undeclared.
describe('composer response.done', () => {
  it('carries the model’s sentence and whether the canvas changed', () => {
    const parsed = aiStudioComposerFrameSchema.parse({
      type: 'response.done',
      data: { summary: 'Hi! What should we build?', changed: false },
    });

    expect(parsed.data).toEqual({ summary: 'Hi! What should we build?', changed: false });
  });

  it('refuses a completion that stays silent about whether the canvas changed', () => {
    expect(
      aiStudioComposerFrameSchema.safeParse({
        type: 'response.done',
        data: { summary: 'Built it.' },
      }).success,
    ).toBe(false);
  });

  it('carries a warning code beside its message without stripping the detail', () => {
    const parsed = aiStudioComposerFrameSchema.parse({
      type: 'composer.warning',
      data: {
        message: 'Nothing changed.',
        code: CANVAS_NO_CHANGE_WARNING_CODE,
        referenceType: 'trend',
      },
    });

    expect(parsed.data).toMatchObject({ code: 'no_canvas_change', referenceType: 'trend' });
  });
});
