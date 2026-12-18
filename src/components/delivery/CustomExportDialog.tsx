'use client';

import type { DeliveryCapabilities } from '@continuum/contracts';
import { Loader2, Plus, X } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  audioCodecsFor,
  bitDepthsFor,
  type CustomDraft,
  draftFields,
  initialDraft,
  LOUDNESS_TARGETS,
  type LoudnessTarget,
  layoutsFor,
  maxTracksFor,
  profilesFor,
  refusalField,
  sampleRatesFor,
  settleDraft,
  specOfDraft,
  videoCodecsFor,
  videoOptional,
} from '@/lib/delivery/customSpec';
import type { DeliveryExports } from './useDeliveryExports';

// The Custom… form: container, then video codec, then profile and bit depth, then audio tracks
// (codec, channels, rate), then loudness. Each list offers only what the renderer's capabilities
// allow after the choices above it; a refusal the renderer still makes is shown on its field.

// Codec and container names are the formats' own (H.264, ProRes, PCM), the same in every language.
const NAMES: Record<string, string> = {
  mp4: 'MP4',
  mov: 'MOV',
  mxf: 'MXF OP1a',
  mxf_opatom: 'MXF OP-Atom',
  mkv: 'MKV',
  webm: 'WebM',
  gif: 'GIF',
  wav: 'WAV',
  png: 'PNG',
  jpg: 'JPEG',
  tiff: 'TIFF',
  h264: 'H.264',
  hevc: 'HEVC (H.265)',
  av1: 'AV1',
  vp9: 'VP9',
  prores: 'ProRes',
  dnxhr: 'DNxHR',
  xdcam_hd422: 'XDCAM HD422',
  ffv1: 'FFV1',
  jpeg: 'JPEG',
  aac: 'AAC',
  pcm_s16le: 'PCM 16-bit',
  pcm_s24le: 'PCM 24-bit',
  pcm_s32le: 'PCM 32-bit',
  opus: 'Opus',
  ac3: 'AC-3',
  eac3: 'E-AC-3',
  flac: 'FLAC',
  mp3: 'MP3',
  proxy: 'Proxy',
  lt: 'LT',
  standard: '422',
  hq: 'HQ',
  '4444': '4444',
  '4444xq': '4444 XQ',
  lb: 'LB',
  sq: 'SQ',
  hqx: 'HQX',
  '444': '444',
  mono: 'Mono',
  stereo: 'Stereo',
  '5.1': '5.1',
  '7.1': '7.1',
};
const nameOf = (value: string) => NAMES[value] ?? value;
const NO_VIDEO = '__none__';
const LOUDNESS_OFF = 'off';

function Choice({
  id,
  label,
  value,
  options,
  onChange,
  error,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  error?: string | null;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <Select value={value} onValueChange={onChange} disabled={options.length < 2}>
        <SelectTrigger id={id} size="sm" className="w-full" aria-invalid={Boolean(error)}>
          <SelectValue
            items={Object.fromEntries(options.map((option) => [option.value, option.label]))}
          />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error ? (
        <p role="alert" data-refusal-at={id} className="m-0 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const loudnessOf = (draft: CustomDraft): string =>
  (Object.entries(LOUDNESS_TARGETS).find(
    ([, target]) =>
      target.targetLufs === draft.loudness?.targetLufs &&
      target.truePeakDb === draft.loudness?.truePeakDb,
  )?.[0] as LoudnessTarget | undefined) ?? LOUDNESS_OFF;

export function CustomExportForm({
  capabilities,
  exports,
}: {
  capabilities: DeliveryCapabilities;
  exports: DeliveryExports;
}) {
  const translateUi = useUiTranslations('library');
  const [draft, setDraft] = useState(() => initialDraft(capabilities));
  const change = (next: CustomDraft) => {
    exports.clearRefusal();
    setDraft(settleDraft(capabilities, next));
  };

  const refusal = exports.refusal;
  const refusedAt = refusal ? refusalField(refusal.at, draftFields(draft)) : null;
  const refusalText = refusal
    ? translateUi('deliveryRefused', { detail: refusal.detail ?? refusal.refused })
    : null;
  const errorAt = (field: string) => (refusedAt === field ? refusalText : null);

  const codecs = videoCodecsFor(capabilities, draft.container);
  const profiles = draft.video ? profilesFor(capabilities, draft.video.codec) : [];
  const depths = draft.video
    ? bitDepthsFor(capabilities, draft.video.codec, draft.video.profile)
    : [];
  const maxTracks = maxTracksFor(capabilities, draft.container, draft.video !== null);
  const audioCodecs = audioCodecsFor(capabilities, draft.container);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void exports.request({ spec: specOfDraft(draft) }).then((made) => {
          if (made) exports.setCustomOpen(false);
        });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Choice
          id="container"
          label={translateUi('deliveryFieldContainer')}
          value={draft.container}
          options={capabilities.containers.map((entry) => ({
            value: entry.container,
            label: nameOf(entry.container),
          }))}
          onChange={(container) => change({ ...draft, container })}
          error={errorAt('container')}
        />
        {codecs.length ? (
          <Choice
            id="video.codec"
            label={translateUi('deliveryFieldVideoCodec')}
            value={draft.video?.codec ?? NO_VIDEO}
            options={[
              ...codecs.map((codec) => ({ value: codec, label: nameOf(codec) })),
              ...(videoOptional(capabilities, draft.container)
                ? [{ value: NO_VIDEO, label: translateUi('deliveryNoVideo') }]
                : []),
            ]}
            onChange={(codec) =>
              change({
                ...draft,
                video:
                  codec === NO_VIDEO
                    ? null
                    : {
                        codec,
                        profile: draft.video?.profile ?? null,
                        bitDepth: draft.video?.bitDepth ?? 8,
                      },
              })
            }
            error={errorAt('video.codec')}
          />
        ) : null}
        {draft.video && profiles.length ? (
          <Choice
            id="video.profile"
            label={translateUi('deliveryFieldProfile')}
            value={draft.video.profile ?? ''}
            options={profiles.map((profile) => ({ value: profile, label: nameOf(profile) }))}
            onChange={(profile) =>
              draft.video && change({ ...draft, video: { ...draft.video, profile } })
            }
            error={errorAt('video.profile')}
          />
        ) : null}
        {draft.video ? (
          <Choice
            id="video.bit_depth"
            label={translateUi('deliveryFieldBitDepth')}
            value={String(draft.video.bitDepth)}
            options={depths.map((depth) => ({
              value: String(depth),
              label: translateUi('deliveryBitDepthValue', { depth }),
            }))}
            onChange={(depth) =>
              draft.video &&
              change({ ...draft, video: { ...draft.video, bitDepth: Number(depth) } })
            }
            error={errorAt('video.bit_depth')}
          />
        ) : null}
      </div>

      {maxTracks > 0 && audioCodecs.length ? (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1 text-xs font-medium">{translateUi('deliveryFieldAudio')}</legend>
          {draft.tracks.map((track, index) => {
            const field = (name: string) => `audio.tracks[${index}].${name}`;
            const update = (next: Partial<typeof track>) =>
              change({
                ...draft,
                tracks: draft.tracks.map((item, at) =>
                  at === index ? { ...item, ...next } : item,
                ),
              });
            return (
              <div
                // Tracks have no identity beyond their place: track 2 is the second track.
                // biome-ignore lint/suspicious/noArrayIndexKey: a track IS its index in the file.
                key={index}
                data-testid={`custom-track-${index}`}
                className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2"
              >
                <Choice
                  id={field('codec')}
                  label={translateUi('deliveryTrackCodec', { number: index + 1 })}
                  value={track.codec}
                  options={audioCodecs.map((codec) => ({ value: codec, label: nameOf(codec) }))}
                  onChange={(codec) => update({ codec })}
                  error={errorAt(field('codec'))}
                />
                <Choice
                  id={field('layout')}
                  label={translateUi('deliveryFieldLayout')}
                  value={track.layout}
                  options={layoutsFor(capabilities, track.codec).map((layout) => ({
                    value: layout,
                    label: nameOf(layout),
                  }))}
                  onChange={(layout) => update({ layout })}
                  error={errorAt(field('layout'))}
                />
                <Choice
                  id={field('sample_rate')}
                  label={translateUi('deliveryFieldSampleRate')}
                  value={String(track.sampleRate)}
                  options={sampleRatesFor(capabilities, track.codec).map((rate) => ({
                    value: String(rate),
                    label: translateUi('deliverySampleRateValue', { khz: rate / 1000 }),
                  }))}
                  onChange={(rate) => update({ sampleRate: Number(rate) })}
                  error={errorAt(field('sample_rate'))}
                />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={translateUi('deliveryRemoveTrack', { number: index + 1 })}
                  onClick={() =>
                    change({ ...draft, tracks: draft.tracks.filter((_, at) => at !== index) })
                  }
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
              </div>
            );
          })}
          {draft.tracks.length < maxTracks ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1.5 self-start"
              onClick={() =>
                change({
                  ...draft,
                  tracks: [
                    ...draft.tracks,
                    draft.tracks.at(-1) ?? { codec: '', layout: 'stereo', sampleRate: 48_000 },
                  ],
                })
              }
            >
              <Plus className="size-3.5" aria-hidden /> {translateUi('deliveryAddTrack')}
            </Button>
          ) : null}
          {errorAt('audio.tracks') ? (
            <p role="alert" className="m-0 text-xs text-destructive">
              {errorAt('audio.tracks')}
            </p>
          ) : null}
          {draft.tracks.length ? (
            <Choice
              id="audio.loudness"
              label={translateUi('deliveryFieldLoudness')}
              value={loudnessOf(draft)}
              options={[
                { value: LOUDNESS_OFF, label: translateUi('deliveryLoudnessOff') },
                ...(Object.keys(LOUDNESS_TARGETS) as LoudnessTarget[]).map((target) => ({
                  value: target,
                  label: translateUi('deliveryLoudnessTarget', { target }),
                })),
              ]}
              onChange={(target) =>
                change({
                  ...draft,
                  loudness:
                    target === LOUDNESS_OFF
                      ? null
                      : { ...LOUDNESS_TARGETS[target as LoudnessTarget] },
                })
              }
              error={errorAt('audio.loudness')}
            />
          ) : null}
        </fieldset>
      ) : null}

      {refusal && refusedAt === null ? (
        <p role="alert" data-refusal-at="form" className="m-0 text-xs text-destructive">
          {refusalText}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="submit" size="sm" disabled={exports.requesting} className="gap-1.5">
          {exports.requesting ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {translateUi('deliveryExport')}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CustomExportDialog({ exports }: { exports: DeliveryExports }) {
  const translateUi = useUiTranslations('library');
  const capabilities = exports.capabilities.data;
  return (
    <Dialog
      open={exports.customOpen && capabilities !== undefined}
      onOpenChange={(open) => {
        exports.setCustomOpen(open);
        if (!open) exports.clearRefusal();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogTitle>{translateUi('deliveryCustomTitle')}</DialogTitle>
        <DialogDescription>{translateUi('deliveryCustomDescription')}</DialogDescription>
        {capabilities ? <CustomExportForm capabilities={capabilities} exports={exports} /> : null}
      </DialogContent>
    </Dialog>
  );
}
