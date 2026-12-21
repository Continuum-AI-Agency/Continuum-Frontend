import { describe, expect, test } from 'bun:test';
import { CAPABILITIES } from './__fixtures__/capabilities';
import {
  type CustomDraft,
  draftFields,
  initialDraft,
  layoutsFor,
  maxTracksFor,
  profilesFor,
  refusalField,
  settleDraft,
  specOfDraft,
  videoCodecsFor,
  videoOptional,
} from './customSpec';

const settle = (draft: CustomDraft) => settleDraft(CAPABILITIES, draft);
const stereo = (codec: string) => ({ codec, layout: 'stereo', sampleRate: 48_000 });

describe('the choices each field offers', () => {
  test('a container offers only the video codecs it can carry', () => {
    expect(videoCodecsFor(CAPABILITIES, 'webm')).toEqual(['vp9', 'av1']);
    expect(videoCodecsFor(CAPABILITIES, 'mxf')).toEqual(['dnxhr', 'xdcam_hd422']);
    expect(videoCodecsFor(CAPABILITIES, 'wav')).toEqual([]);
  });

  test('ProRes and DNxHR offer profiles, other codecs none', () => {
    expect(profilesFor(CAPABILITIES, 'prores')).toEqual([
      'hq',
      'proxy',
      'lt',
      'standard',
      '4444',
      '4444xq',
    ]);
    expect(profilesFor(CAPABILITIES, 'h264')).toEqual([]);
  });

  test('a layout is offered only to a codec with that many channels', () => {
    expect(layoutsFor(CAPABILITIES, 'mp3')).toEqual(['mono', 'stereo']);
    expect(layoutsFor(CAPABILITIES, 'ac3')).toEqual(['mono', 'stereo', '5.1']);
    expect(layoutsFor(CAPABILITIES, 'pcm_s24le')).toEqual(['mono', 'stereo', '5.1', '7.1']);
  });

  test('video may be left out only of an audio-only container or OP-Atom', () => {
    expect(videoOptional(CAPABILITIES, 'wav')).toBe(true);
    expect(videoOptional(CAPABILITIES, 'mxf_opatom')).toBe(true);
    expect(videoOptional(CAPABILITIES, 'mov')).toBe(false);
  });

  test('OP-Atom takes no audio beside video', () => {
    expect(maxTracksFor(CAPABILITIES, 'mxf_opatom', true)).toBe(0);
    expect(maxTracksFor(CAPABILITIES, 'mxf_opatom', false)).toBe(1);
    expect(maxTracksFor(CAPABILITIES, 'mov', true)).toBe(16);
  });
});

describe('settleDraft keeps every later field valid', () => {
  test('the first draft is a MOV with video and one stereo track the container takes', () => {
    expect(initialDraft(CAPABILITIES)).toEqual({
      container: 'mov',
      video: { codec: 'h264', profile: null, bitDepth: 8 },
      tracks: [stereo('aac')],
      loudness: null,
    });
  });

  test('a new container moves the codec, profile, depth and tracks to ones it takes', () => {
    const prores: CustomDraft = {
      container: 'mov',
      video: { codec: 'prores', profile: 'hq', bitDepth: 10 },
      tracks: [stereo('pcm_s24le'), stereo('pcm_s24le')],
      loudness: { targetLufs: -23, truePeakDb: -1 },
    };
    expect(settle({ ...prores, container: 'webm' })).toEqual({
      container: 'webm',
      video: { codec: 'vp9', profile: null, bitDepth: 10 },
      tracks: [stereo('opus')],
      loudness: { targetLufs: -23, truePeakDb: -1 },
    });
  });

  test('a choice still valid is kept: ProRes HQ to DNxHR stays HQ, at DNxHR HQ depth', () => {
    const draft = settle({
      container: 'mov',
      video: { codec: 'dnxhr', profile: 'hq', bitDepth: 10 },
      tracks: [],
      loudness: null,
    });
    expect(draft.video).toEqual({ codec: 'dnxhr', profile: 'hq', bitDepth: 8 });
    expect(
      settle({ ...draft, video: { codec: 'dnxhr', profile: 'hqx', bitDepth: 8 } }).video,
    ).toEqual({ codec: 'dnxhr', profile: 'hqx', bitDepth: 10 });
  });

  test('a layout the codec cannot carry falls back to stereo, a rate it lacks to 48 kHz', () => {
    const draft = settle({
      container: 'mp4',
      video: { codec: 'h264', profile: null, bitDepth: 8 },
      tracks: [{ codec: 'mp3', layout: '5.1', sampleRate: 96_000 }],
      loudness: null,
    });
    expect(draft.tracks).toEqual([stereo('mp3')]);
  });

  test('WAV has no video and at least one track; a still has video and no audio', () => {
    const wav = settle({
      container: 'wav',
      video: { codec: 'h264', profile: null, bitDepth: 8 },
      tracks: [],
      loudness: null,
    });
    expect(wav.video).toBeNull();
    expect(wav.tracks).toEqual([stereo('pcm_s16le')]);
    const png = settle({
      ...initialDraft(CAPABILITIES),
      container: 'png',
      loudness: { targetLufs: -23, truePeakDb: -1 },
    });
    expect(png.video).toEqual({ codec: 'png', profile: null, bitDepth: 8 });
    expect(png.tracks).toEqual([]);
    expect(png.loudness).toBeNull();
  });

  test('OP-Atom is video alone, or one audio track alone', () => {
    const base = initialDraft(CAPABILITIES);
    const video = settle({ ...base, container: 'mxf_opatom' });
    expect(video.video?.codec).toBe('dnxhr');
    expect(video.tracks).toEqual([]);
    const audio = settle({ ...video, video: null });
    expect(audio.video).toBeNull();
    expect(audio.tracks).toEqual([stereo('pcm_s16le')]);
  });
});

describe('specOfDraft', () => {
  test('writes delivery-spec/1 field names, leaving defaults to the renderer', () => {
    expect(
      specOfDraft({
        container: 'mxf',
        video: { codec: 'dnxhr', profile: 'hqx', bitDepth: 10 },
        tracks: [{ codec: 'pcm_s24le', layout: 'mono', sampleRate: 48_000 }],
        loudness: { targetLufs: -24, truePeakDb: -2 },
      }),
    ).toEqual({
      container: 'mxf',
      video: { codec: 'dnxhr', profile: 'hqx', bit_depth: 10 },
      audio: {
        tracks: [{ codec: 'pcm_s24le', sample_rate: 48_000, layout: 'mono' }],
        loudness: { target_lufs: -24, true_peak_db: -2 },
      },
    });
    expect(
      specOfDraft({
        container: 'png',
        video: { codec: 'png', profile: null, bitDepth: 16 },
        tracks: [],
        loudness: null,
      }),
    ).toEqual({ container: 'png', video: { codec: 'png', bit_depth: 16 } });
  });
});

describe('refusalField', () => {
  const fields = draftFields(initialDraft(CAPABILITIES));

  test('names the field the renderer refused, or the closest one holding it', () => {
    expect(refusalField('video.bit_depth', fields)).toBe('video.bit_depth');
    expect(refusalField('audio.tracks[0].layout', fields)).toBe('audio.tracks[0].layout');
    expect(refusalField('audio.loudness.target_lufs', fields)).toBe('audio.loudness');
    expect(refusalField('audio.tracks', fields)).toBe('audio.tracks');
  });

  test('a field the form does not show belongs to the whole form', () => {
    expect(refusalField('video.chroma', fields)).toBeNull();
    expect(refusalField('timecode', fields)).toBeNull();
    expect(refusalField(null, fields)).toBeNull();
  });
});
