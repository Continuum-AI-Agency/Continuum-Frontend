import {
  type OrganicAudioSelection,
  type OrganicAudioTrack,
  type OrganicMusicSettings,
  type PublishOptionsByPlatform,
  type PublishPlatform,
  resolvePublishFormat,
} from '@continuum/contracts';

export function selectDraftAudio(
  track: OrganicAudioTrack,
  accountId: string,
  settings: OrganicMusicSettings,
  previous?: OrganicAudioSelection,
): OrganicAudioSelection {
  const sameAccount = previous?.accountId === accountId && previous.provider === track.provider;
  return {
    ...track,
    accountId,
    songVolume: sameAccount ? previous.songVolume : 100,
    videoVolume: sameAccount ? previous.videoVolume : 100,
    unavailablePolicy: sameAccount ? previous.unavailablePolicy : settings.unavailablePolicy,
  };
}

/** A copy has no account yet; music chosen for its source's account cannot follow it. */
export function clearDraftAudio(
  options: PublishOptionsByPlatform | undefined,
): PublishOptionsByPlatform | undefined {
  if (!options) return undefined;
  const next = { ...options };
  for (const platform of Object.keys(next) as PublishPlatform[]) {
    const block = next[platform];
    if (!block?.audio) continue;
    const { audio: _audio, ...rest } = block;
    if (Object.keys(rest).length) next[platform] = rest;
    else delete next[platform];
  }
  return next;
}

export function audioAfterRetarget(
  options: PublishOptionsByPlatform | undefined,
  target: { platform: string; format: string; accountId: string | null | undefined },
): PublishOptionsByPlatform | undefined {
  if (!options) return undefined;
  const next = { ...options };
  for (const platform of Object.keys(next) as PublishPlatform[]) {
    const audio = next[platform]?.audio;
    if (!audio) continue;
    const compatible =
      platform === target.platform &&
      resolvePublishFormat(target.format) === 'REEL' &&
      audio.accountId === target.accountId &&
      audio.provider ===
        (platform === 'instagram' ? 'instagram' : platform === 'tiktok' ? 'tiktok_cml' : null);
    if (compatible) continue;
    const { audio: _audio, ...rest } = next[platform] ?? {};
    if (Object.keys(rest).length) next[platform] = rest;
    else delete next[platform];
  }
  return next;
}

export function audioDurationLabel(durationMs: number | null): string | null {
  if (durationMs === null || durationMs <= 0) return null;
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
