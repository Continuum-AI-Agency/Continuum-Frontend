import { describe, expect, it } from 'bun:test';
import { publishOptionsSchema, resolvePublishFormat } from './publish-body';
import { publishPlanDraftFromRow, publishPlanSchema, resolvePublishPlan } from './publish-plan';

function plan(options: unknown = null) {
  return resolvePublishPlan({
    draft: publishPlanDraftFromRow({
      id: 'youtube-draft',
      slot_data: {},
      content_json: {
        content: { format: 'Short' },
        copy: { caption: 'Caption-derived title' },
        publishOptions: options ? { youtube: options } : {},
        publishingAssets: [
          { role: 'primary', kind: 'video', storageUrl: 'https://example.com/short.mp4' },
        ],
      },
    }),
    platform: 'youtube',
    account: { boundAccountId: 'channel-account', accounts: null },
    publishOptions: null,
    mediaGenerated: false,
  });
}

describe('YouTube posting options', () => {
  it('treats Short and Shorts as videos throughout the shared format resolver', () => {
    for (const format of ['Short', 'shorts', 'YouTube Short', 'YouTube Shorts']) {
      expect(resolvePublishFormat(format)).toBe('REEL');
    }
    expect(plan().format).toBe('REEL');
  });

  it('keeps the exact title, privacy, audience and disclosure the user saved', () => {
    const options = {
      title: 'My reviewed title',
      privacyStatus: 'unlisted',
      selfDeclaredMadeForKids: true,
      containsSyntheticMedia: false,
    };
    expect(publishOptionsSchema.parse(options)).toEqual(options);
    expect(plan(options).options.youtube).toEqual(options);
    expect(publishPlanSchema.safeParse(plan(options)).success).toBe(true);
  });

  it('preserves legacy defaults and explicit false audience/disclosure choices', () => {
    expect(plan().options.youtube).toEqual({
      title: 'Caption-derived title',
      privacyStatus: 'public',
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: false,
    });
    expect(
      plan({
        title: 'A title',
        privacyStatus: 'private',
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: false,
      }).options.youtube,
    ).toMatchObject({
      privacyStatus: 'private',
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: false,
    });
  });

  it('refuses invalid titles and privacy instead of silently replacing saved metadata', () => {
    for (const options of [
      { title: '' },
      { title: 'x'.repeat(101) },
      { title: '<unsafe>' },
      { privacyStatus: 'everyone' },
    ]) {
      expect(publishOptionsSchema.safeParse(options).success).toBe(false);
    }
  });
});
