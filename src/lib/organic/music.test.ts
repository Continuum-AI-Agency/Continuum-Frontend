import { describe, expect, it } from 'bun:test';
import type { OrganicAudioSelection, OrganicAudioTrack } from '@continuum/contracts';
import { audioAfterRetarget, audioDurationLabel, clearDraftAudio, selectDraftAudio } from './music';

const track: OrganicAudioTrack = {
  provider: 'instagram',
  audioId: '123',
  title: 'Song',
  artist: 'Artist',
  coverUrl: null,
  previewUrl: null,
  durationMs: 90_000,
};
const audio: OrganicAudioSelection = {
  ...track,
  accountId: 'ig-1',
  songVolume: 30,
  videoVolume: 100,
  unavailablePolicy: 'publish_without',
  selectedBy: '11111111-1111-4111-8111-111111111111',
  selectedAt: '2026-11-10T12:00:00Z',
};

describe('planner music choices', () => {
  it('defaults to explicit 100/100 levels and snapshots the brand fallback policy', () => {
    expect(
      selectDraftAudio(track, 'ig-1', { enabled: true, unavailablePolicy: 'block' }),
    ).toMatchObject({
      accountId: 'ig-1',
      songVolume: 100,
      videoVolume: 100,
      unavailablePolicy: 'block',
    });
  });
  it('preserves a mix for the same account but never copies a previous user/time stamp', () => {
    const selected = selectDraftAudio(
      { ...track, audioId: '456' },
      'ig-1',
      { enabled: true, unavailablePolicy: 'block' },
      audio,
    );
    expect(selected).toMatchObject({
      audioId: '456',
      songVolume: 30,
      videoVolume: 100,
      unavailablePolicy: 'publish_without',
    });
    expect(selected).not.toHaveProperty('selectedAt');
    expect(selected).not.toHaveProperty('selectedBy');
  });
  it('resets mix and fallback after changing the target account', () => {
    expect(
      selectDraftAudio(track, 'ig-2', { enabled: true, unavailablePolicy: 'block' }, audio),
    ).toMatchObject({
      accountId: 'ig-2',
      songVolume: 100,
      videoVolume: 100,
      unavailablePolicy: 'block',
    });
  });
  it('clears account-bound audio on duplication without dropping other options', () => {
    expect(
      clearDraftAudio({
        instagram: { audio, firstComment: 'Keep this' },
        tiktok: { aiGenerated: true },
      }),
    ).toEqual({
      instagram: { firstComment: 'Keep this' },
      tiktok: { aiGenerated: true },
    });
    expect(clearDraftAudio({ instagram: { audio } })).toEqual({});
  });
  it('retains music only for its exact account, platform and Reel format', () => {
    const options = { instagram: { audio, firstComment: 'Keep this' } };
    expect(
      audioAfterRetarget(options, { platform: 'instagram', format: 'Reel', accountId: 'ig-1' }),
    ).toEqual(options);
    for (const target of [
      { platform: 'instagram', format: 'Carousel', accountId: 'ig-1' },
      { platform: 'instagram', format: 'Reel', accountId: 'ig-2' },
      { platform: 'tiktok', format: 'Reel', accountId: 'ig-1' },
    ])
      expect(audioAfterRetarget(options, target)).toEqual({
        instagram: { firstComment: 'Keep this' },
      });
  });
  it('renders an unknown duration honestly and converts milliseconds for known tracks', () => {
    expect(audioDurationLabel(null)).toBeNull();
    expect(audioDurationLabel(0)).toBeNull();
    expect(audioDurationLabel(90_000)).toBe('1:30');
  });
});
