// The frame rate a video file actually has, read from its own packet timing with
// Mediabunny — the same reader in the browser (player frame-stepping) and on the
// server (marker export). Nothing stores a frame rate on media.assets, and a
// guessed 30 fps puts every marker of a 25 fps edit on the wrong frame.

import { type FrameRate, snapFrameRate } from './commentExport';

const SAMPLED_PACKETS = 240;

export async function measureFrameRate(url: string): Promise<FrameRate | null> {
  // Loaded on first use so Mediabunny stays out of the library detail chunk (AGENTS.md).
  const { ALL_FORMATS, Input, UrlSource } = await import('mediabunny');
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const stats = await track.computePacketStats(SAMPLED_PACKETS);
    return stats.averagePacketRate > 0 ? snapFrameRate(stats.averagePacketRate) : null;
  } finally {
    input.dispose();
  }
}
