import type { DeliveryCapabilities, DeliverySpec } from '@continuum/contracts';

/**
 * The Custom export form's model: a draft spec that is valid by construction. Every choice is
 * offered from micro-render's capabilities (`GET /api/ai-studio/delivery/capabilities`), and
 * `settleDraft` moves each later field to a valid value when an earlier one changes, so the form
 * can only send a combination the renderer lists. The renderer still validates the spec; its
 * refusal names a field (`at`), which `refusalField` maps back to the form.
 */

export type TrackDraft = { codec: string; layout: string; sampleRate: number };
export type VideoDraft = { codec: string; profile: string | null; bitDepth: number };
export type LoudnessDraft = { targetLufs: number; truePeakDb: number };
export type CustomDraft = {
  container: string;
  /** null: no video stream (an audio-only file). */
  video: VideoDraft | null;
  tracks: TrackDraft[];
  /** null: the programme is left at its own loudness. */
  loudness: LoudnessDraft | null;
};

/** Delivery loudness targets: EBU R128, ATSC A/85, and the streaming platforms' -14. */
export const LOUDNESS_TARGETS = {
  ebu_r128: { targetLufs: -23, truePeakDb: -1 },
  atsc_a85: { targetLufs: -24, truePeakDb: -2 },
  streaming: { targetLufs: -14, truePeakDb: -1 },
} as const satisfies Record<string, LoudnessDraft>;
export type LoudnessTarget = keyof typeof LOUDNESS_TARGETS;

const LAYOUT_CHANNELS: Record<string, number> = { mono: 1, stereo: 2, '5.1': 6, '7.1': 8 };

/**
 * MXF OP-Atom carries exactly one essence (delivery-spec `opatom_single_essence`): video, or
 * one audio track. The capabilities list its codecs but not that rule.
 */
const SINGLE_ESSENCE = new Set(['mxf_opatom']);

type Capabilities = Pick<DeliveryCapabilities, 'containers' | 'video' | 'audio' | 'layouts'>;

const containerOf = (caps: Capabilities, container: string) =>
  caps.containers.find((candidate) => candidate.container === container);

const pick = <T>(options: readonly T[], wanted: T | undefined, fallback?: T): T | undefined =>
  wanted !== undefined && options.includes(wanted)
    ? wanted
    : fallback !== undefined && options.includes(fallback)
      ? fallback
      : options[0];

export function videoCodecsFor(caps: Capabilities, container: string): string[] {
  const known = new Set(caps.video.map((entry) => entry.codec));
  return (containerOf(caps, container)?.video ?? []).filter((codec) => known.has(codec));
}

/** A codec's profiles, the first its default; empty for a codec that takes none. */
export function profilesFor(caps: Capabilities, codec: string): string[] {
  return caps.video.flatMap((entry) =>
    entry.codec === codec && entry.profile !== null ? [entry.profile] : [],
  );
}

export function bitDepthsFor(caps: Capabilities, codec: string, profile: string | null): number[] {
  return (
    caps.video.find((entry) => entry.codec === codec && entry.profile === profile)?.bit_depth ?? []
  );
}

/** Whether a file of this container may have no video: audio-only containers, and OP-Atom. */
export function videoOptional(caps: Capabilities, container: string): boolean {
  return videoCodecsFor(caps, container).length === 0 || SINGLE_ESSENCE.has(container);
}

export function audioCodecsFor(caps: Capabilities, container: string): string[] {
  const known = new Set(caps.audio.map((entry) => entry.codec));
  return (containerOf(caps, container)?.audio ?? []).filter((codec) => known.has(codec));
}

/** How many audio tracks this container takes beside this video choice. */
export function maxTracksFor(caps: Capabilities, container: string, hasVideo: boolean): number {
  if (SINGLE_ESSENCE.has(container) && hasVideo) return 0;
  return containerOf(caps, container)?.max_audio_tracks ?? 0;
}

/** The layouts a codec can carry: no more channels than it takes. */
export function layoutsFor(caps: Capabilities, codec: string): string[] {
  const max = caps.audio.find((entry) => entry.codec === codec)?.max_channels ?? 0;
  return caps.layouts.filter((layout) => (LAYOUT_CHANNELS[layout] ?? Infinity) <= max);
}

export function sampleRatesFor(caps: Capabilities, codec: string): number[] {
  return caps.audio.find((entry) => entry.codec === codec)?.sample_rates ?? [];
}

/** Whether a container needs at least one audio track: one that carries nothing else. */
const audioRequired = (caps: Capabilities, container: string, hasVideo: boolean) =>
  !hasVideo && audioCodecsFor(caps, container).length > 0;

function settleTrack(caps: Capabilities, container: string, track: Partial<TrackDraft>) {
  const codec = pick(audioCodecsFor(caps, container), track.codec) ?? '';
  return {
    codec,
    layout: pick(layoutsFor(caps, codec), track.layout, 'stereo') ?? 'mono',
    sampleRate: pick(sampleRatesFor(caps, codec), track.sampleRate, 48_000) ?? 48_000,
  };
}

/**
 * The same draft with every field valid for the fields before it, in the form's order:
 * container, video codec, profile, bit depth, audio tracks (codec, layout, rate), loudness.
 * A field that is still valid is kept.
 */
export function settleDraft(caps: Capabilities, draft: CustomDraft): CustomDraft {
  const container =
    pick(
      caps.containers.map((entry) => entry.container),
      draft.container,
    ) ?? draft.container;
  const codecs = videoCodecsFor(caps, container);
  let video: VideoDraft | null = null;
  if (codecs.length && (draft.video || !videoOptional(caps, container))) {
    const codec = pick(codecs, draft.video?.codec) as string;
    const profile = pick(profilesFor(caps, codec), draft.video?.profile ?? undefined) ?? null;
    const bitDepth = pick(bitDepthsFor(caps, codec, profile), draft.video?.bitDepth) ?? 8;
    video = { codec, profile, bitDepth };
  }
  const max = maxTracksFor(caps, container, video !== null);
  let tracks = draft.tracks.slice(0, max).map((track) => settleTrack(caps, container, track));
  if (tracks.length === 0 && audioRequired(caps, container, video !== null))
    tracks = [settleTrack(caps, container, {})];
  return { container, video, tracks, loudness: tracks.length ? draft.loudness : null };
}

/** A first draft: the first container (MOV when offered), its default video, one stereo track. */
export function initialDraft(caps: Capabilities): CustomDraft {
  const container =
    pick(
      caps.containers.map((entry) => entry.container),
      'mov',
    ) ?? '';
  return settleDraft(caps, {
    container,
    video: null,
    tracks: [{ codec: '', layout: 'stereo', sampleRate: 48_000 }],
    loudness: null,
  });
}

/** The `delivery-spec/1` document a draft asks for; the renderer fills in every default. */
export function specOfDraft(draft: CustomDraft): DeliverySpec {
  return {
    container: draft.container,
    ...(draft.video
      ? {
          video: {
            codec: draft.video.codec,
            ...(draft.video.profile ? { profile: draft.video.profile } : {}),
            bit_depth: draft.video.bitDepth,
          },
        }
      : {}),
    ...(draft.tracks.length
      ? {
          audio: {
            tracks: draft.tracks.map((track) => ({
              codec: track.codec,
              sample_rate: track.sampleRate,
              layout: track.layout,
            })),
            ...(draft.loudness
              ? {
                  loudness: {
                    target_lufs: draft.loudness.targetLufs,
                    true_peak_db: draft.loudness.truePeakDb,
                  },
                }
              : {}),
          },
        }
      : {}),
  };
}

/**
 * The form field a refusal's `at` names (`video.codec`, `audio.tracks[1].layout`), or the
 * closest field that contains it (`audio.loudness.target_lufs` → `audio.loudness`); null when
 * the form has no such field and the refusal belongs to the whole form.
 */
export function refusalField(at: string | null | undefined, fields: readonly string[]) {
  if (!at) return null;
  return (
    [...fields]
      .filter((field) => at === field || at.startsWith(`${field}.`) || at.startsWith(`${field}[`))
      .sort((a, b) => b.length - a.length)[0] ?? null
  );
}

/** The form's field names for a draft, as a refusal's `at` spells them. */
export function draftFields(draft: CustomDraft): string[] {
  return [
    'container',
    ...(draft.video ? ['video.codec', 'video.profile', 'video.bit_depth'] : []),
    'audio.tracks',
    ...draft.tracks.flatMap((_, index) => [
      `audio.tracks[${index}].codec`,
      `audio.tracks[${index}].layout`,
      `audio.tracks[${index}].sample_rate`,
    ]),
    ...(draft.tracks.length ? ['audio.loudness'] : []),
  ];
}
