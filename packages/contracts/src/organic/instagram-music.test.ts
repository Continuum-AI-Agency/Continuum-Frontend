import { expect, it } from 'bun:test';
import { publishOptionsSchema, unsupportedPublishOptions } from './publish-body';
import { checkPublishability, resolvePublishPlan } from './publish-plan';

const audio = {
  accountId: 'ig1',
  audioId: '12345678901234567',
  title: 'Music',
  artist: null,
  songVolume: 35,
  videoVolume: 100,
};

it('reserves pinned Instagram music for Reels on the selected account', () => {
  const options = publishOptionsSchema.parse({ audio });
  expect(unsupportedPublishOptions('instagram', 'REEL', options)).toEqual([]);
  expect(unsupportedPublishOptions('instagram', 'POST', options)).toEqual(['audio']);
  expect(unsupportedPublishOptions('tiktok', 'REEL', options)).toEqual(['audio']);
  expect(publishOptionsSchema.safeParse({ audio: { ...audio, songVolume: 0 } }).success).toBe(
    false,
  );
  const plan = resolvePublishPlan({
    draft: {
      id: 'draft',
      formats: ['reel'],
      caption: 'Caption',
      hashtags: null,
      youtubeTitle: null,
      youtubeDescription: null,
      publishingAssets: [],
      mediaSuggestion: null,
      savedPublishOptions: { instagram: { audio } },
    },
    platform: 'instagram',
    account: { boundAccountId: 'ig2', accounts: null },
    publishOptions: { shareToFeed: false },
  });
  expect(plan.options.audio?.audioId).toBe(audio.audioId);
  const invalid = resolvePublishPlan({
    draft: {
      id: 'draft',
      formats: ['reel'],
      caption: 'Caption',
      hashtags: null,
      youtubeTitle: null,
      youtubeDescription: null,
      publishingAssets: [],
      mediaSuggestion: null,
      savedPublishOptions: { instagram: { audio: { ...audio, audioId: null } } },
    },
    platform: 'instagram',
    account: { boundAccountId: 'ig1', accounts: null },
  });
  expect(invalid.unsupportedOptions).toContain('audio');
  expect(checkPublishability(plan).blockers.some((b) => b.fix === 'options')).toBe(true);
});
