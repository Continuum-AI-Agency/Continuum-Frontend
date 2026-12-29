import { describe, expect, it } from 'bun:test';
import { checkPublishability, resolvePublishPlan } from '@continuum/contracts';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import {
  publishPlanDraftFromCalendarDraft,
  publishPlanSource,
  withPickedFormat,
} from './publishPlan';

const base: OrganicCalendarDraft = {
  id: 'fe-1',
  backendDraftId: 'be-1',
  title: 'Leg day',
  summary: '',
  timeLabel: '10:00',
  dateLabel: '',
  status: 'draft',
  platforms: ['instagram'],
  format: 'Carousel',
  objective: '',
  captionPreview: 'Lunch-break leg day.',
  tags: [],
  mediaCount: 0,
};

const image = (storagePath: string, slideIndex?: number, role = 'slide') => ({
  role,
  kind: 'image' as const,
  slideIndex,
  bucket: 'brand-profile-assets',
  storagePath,
  storageUrl: `https://cdn.test/${storagePath}`,
  width: 1080,
  height: 1350,
});

const plan = (draft: OrganicCalendarDraft) =>
  resolvePublishPlan({
    draft: publishPlanDraftFromCalendarDraft(draft),
    platform: 'instagram',
    account: { requestedAccountId: null, boundAccountId: 'acct-1', accounts: null },
    publishOptions: null,
    mediaGenerated: null,
  });

describe('publishPlanDraftFromCalendarDraft', () => {
  it('keys the plan by the backend row id', () => {
    expect(publishPlanDraftFromCalendarDraft(base).id).toBe('be-1');
    expect(publishPlanDraftFromCalendarDraft({ ...base, backendDraftId: undefined }).id).toBe(
      'fe-1',
    );
  });

  it('sends slides in slideIndex order, unindexed last, never the cover', () => {
    const result = plan({
      ...base,
      publishingAssets: [
        image('c.png'),
        image('b.png', 1),
        image('cover.png', 0, 'cover'),
        image('a.png', 0),
      ],
    });
    expect(result.verb).toBe('carousel');
    expect(result.media.map((media) => media.storagePath)).toEqual(['a.png', 'b.png', 'c.png']);
  });

  it('carries the hashtags into the caption exactly as sent', () => {
    const result = plan({
      ...base,
      publishingAssets: [image('a.png', 0), image('b.png', 1)],
      hashtags: { high: ['#legday'], medium: ['#homeworkout'] },
    });
    expect(result.caption.text).toContain('#legday');
    expect(result.caption.text).toContain('#homeworkout');
    expect(result.caption.text?.startsWith('Lunch-break leg day.')).toBe(true);
  });

  it('sends no caption on a story and still lets it publish', () => {
    const result = plan({
      ...base,
      format: 'Story',
      captionPreview: '',
      publishingAssets: [image('a.png', 0)],
    });
    expect(result.caption.text).toBeNull();
    expect(checkPublishability(result).publishable).toBe(true);
  });

  it('counts a hyperframe only once its mp4 is ready', () => {
    const rendering = plan({
      ...base,
      format: 'hyperframe',
      mediaSuggestion: {
        mediaStatus: 'ready',
        hyperframe: { mp4Status: 'pending', mp4Path: 'hf/a.mp4', coverPath: 'hf/a.png' },
      },
    });
    expect(rendering.media).toEqual([]);
    expect(rendering.mediaPending).toBe('hyperframe_rendering');
    expect(checkPublishability(rendering).blockers.map((issue) => issue.reason)).toContain(
      'hyperframe_mp4_not_ready',
    );
  });

  // The dimensions must reach the resolver for it to see the aspect: an Instagram feed image
  // outside 4:5 to 1.91:1 stops the post (Instagram refuses it), and nothing crops it.
  it('carries asset dimensions so an out-of-range aspect blocks the post', () => {
    const result = plan({
      ...base,
      format: 'Post',
      publishingAssets: [{ ...image('tall.png', 0, 'primary'), width: 1080, height: 2400 }],
    });
    expect(result.media[0]?.height).toBe(2400);
    expect(checkPublishability(result).blockers.map((issue) => issue.reason)).toContain(
      'media_aspect_out_of_range',
    );
  });

  it('reads the saved per-platform options block', () => {
    const result = plan({
      ...base,
      publishingAssets: [image('a.png', 0), image('b.png', 1)],
      publishOptions: { instagram: { firstComment: 'Save this for Thursday' } },
    });
    expect(result.options.firstComment).toBe('Save this for Thursday');
  });
});

// The publisher reads a draft's format from four keys and pauses when they disagree, so a format
// change has to restate all of them, never just win the freshest slot.
describe('a format choice restates every stored key', () => {
  const row = (content_json: unknown, slot_data: unknown) => ({
    id: 'be-1',
    content_json,
    slot_data,
  });
  const formatBlockers = (draft: OrganicCalendarDraft) =>
    checkPublishability(plan(draft)).blockers.filter((blocker) => blocker.fix === 'format');

  it('previews a media-driven format change with no conflict', () => {
    const stored = { ...base, format: 'Reel' };
    const source = publishPlanSource(
      row({ content: { format: 'Reel' } }, { format: 'Reel', draftSnapshot: { format: 'Reel' } }),
      stored,
    );
    const result = plan({
      ...stored,
      planSource: source,
      format: 'Post',
      publishingAssets: [image('a.png', 0, 'primary')],
    });
    expect(result.formatConflict).toBeNull();
    expect(result.format).toBe('POST');
  });

  it('clears a Story-or-Post conflict whichever the user picks, even the one on screen', () => {
    const stored = { ...base, format: 'Story' };
    const draft = {
      ...stored,
      planSource: publishPlanSource(
        row({ content: { format: 'Post' } }, { draftSnapshot: { format: 'Story' } }),
        stored,
      ),
    };
    expect(formatBlockers(draft)[0]?.message).toContain('Story or Post');
    for (const [pick, format] of [
      ['Story', 'STORY'],
      ['Post', 'POST'],
    ] as const) {
      const picked = { ...draft, ...withPickedFormat(draft, pick) };
      expect(formatBlockers(picked)).toEqual([]);
      expect(plan(picked).format).toBe(format);
    }
  });
});
