import type { DeliveryCapabilities } from '@continuum/contracts';

// micro-render's `delivery_spec::capabilities()` (crates/delivery-spec, micro-render#38): every
// container, codec and layout as the renderer lists them, and a few of its presets.

const RATES = [48_000, 44_100, 32_000, 96_000];
const video = (
  codec: string,
  profile: string | null,
  chroma: string[],
  bit_depth: number[],
  alpha = false,
  interlace = false,
  crf_max: number | null = null,
) => ({ codec, profile, chroma, bit_depth, alpha, interlace, crf_max });
const container = (
  name: string,
  ext: string,
  mime: string,
  videoCodecs: string[],
  audio: string[],
  max_audio_tracks: number,
  { still = false, timecode = false } = {},
) => ({
  container: name,
  ext,
  mime,
  still,
  video: videoCodecs,
  audio,
  max_audio_tracks,
  timecode,
});
const PCM = ['pcm_s16le', 'pcm_s24le', 'pcm_s32le'];
const hash = (digit: string) => digit.repeat(64);

export const CAPABILITIES: DeliveryCapabilities = {
  schema: 'delivery-spec/1',
  containers: [
    container(
      'mp4',
      'mp4',
      'video/mp4',
      ['h264', 'hevc', 'av1'],
      ['aac', 'ac3', 'eac3', 'opus', 'mp3'],
      8,
      { timecode: true },
    ),
    container(
      'mov',
      'mov',
      'video/quicktime',
      ['h264', 'hevc', 'prores', 'dnxhr'],
      ['aac', ...PCM],
      16,
      { timecode: true },
    ),
    container(
      'mxf',
      'mxf',
      'application/mxf',
      ['dnxhr', 'xdcam_hd422'],
      ['pcm_s16le', 'pcm_s24le'],
      16,
      { timecode: true },
    ),
    container('mxf_opatom', 'mxf', 'application/mxf', ['dnxhr'], ['pcm_s16le', 'pcm_s24le'], 1, {
      timecode: true,
    }),
    container(
      'mkv',
      'mkv',
      'video/x-matroska',
      ['h264', 'hevc', 'av1', 'vp9', 'prores', 'dnxhr', 'ffv1'],
      ['aac', ...PCM, 'opus', 'ac3', 'eac3', 'flac', 'mp3'],
      16,
    ),
    container('webm', 'webm', 'video/webm', ['vp9', 'av1'], ['opus'], 1),
    container('gif', 'gif', 'image/gif', ['gif'], [], 0),
    container('wav', 'wav', 'audio/wav', [], PCM, 1),
    container('png', 'png', 'image/png', ['png'], [], 0, { still: true }),
    container('jpg', 'jpg', 'image/jpeg', ['jpeg'], [], 0, { still: true }),
    container('tiff', 'tiff', 'image/tiff', ['tiff'], [], 0, { still: true }),
  ],
  video: [
    video('h264', null, ['420', '422', '444'], [8, 10], false, true, 51),
    video('hevc', null, ['420', '422', '444'], [8, 10, 12], false, false, 51),
    video('av1', null, ['420', '444'], [8, 10], false, false, 63),
    video('vp9', null, ['420', '422', '444'], [8, 10], true, false, 63),
    ...['hq', 'proxy', 'lt', 'standard'].map((profile) =>
      video('prores', profile, ['422'], [10], false, true),
    ),
    ...['4444', '4444xq'].map((profile) => video('prores', profile, ['444'], [10], true, true)),
    ...['hq', 'lb', 'sq'].map((profile) => video('dnxhr', profile, ['422'], [8], false, true)),
    video('dnxhr', 'hqx', ['422'], [10], false, true),
    video('dnxhr', '444', ['444'], [10], false, true),
    video('xdcam_hd422', null, ['422'], [8], false, true),
    video('ffv1', null, ['rgb', '420', '422', '444'], [8, 10, 12, 16], true),
    video('gif', null, ['rgb'], [8], true),
    video('png', null, ['rgb'], [8, 16], true),
    video('jpeg', null, ['444', '422', '420'], [8]),
    video('tiff', null, ['rgb'], [8, 16], true),
  ],
  audio: [
    { codec: 'aac', sample_rates: RATES, max_channels: 8, lossy: true },
    ...PCM.map((codec) => ({ codec, sample_rates: RATES, max_channels: 8, lossy: false })),
    { codec: 'opus', sample_rates: [48_000], max_channels: 8, lossy: true },
    { codec: 'ac3', sample_rates: [48_000, 44_100, 32_000], max_channels: 6, lossy: true },
    { codec: 'eac3', sample_rates: [48_000, 44_100, 32_000], max_channels: 6, lossy: true },
    { codec: 'flac', sample_rates: RATES, max_channels: 8, lossy: false },
    { codec: 'mp3', sample_rates: [48_000, 44_100, 32_000], max_channels: 2, lossy: true },
  ],
  layouts: ['mono', 'stereo', '5.1', '7.1'],
  presets: [
    {
      id: 'web-h264',
      label: 'H.264 MP4 (web)',
      group: 'web',
      spec: { container: 'mp4', video: { codec: 'h264' } },
      hash: hash('1'),
    },
    {
      id: 'webm-vp9',
      label: 'VP9 WebM',
      group: 'web',
      spec: { container: 'webm', video: { codec: 'vp9' } },
      hash: hash('2'),
    },
    {
      id: 'prores-422-hq',
      label: 'ProRes 422 HQ (MOV)',
      group: 'post',
      spec: { container: 'mov', video: { codec: 'prores', profile: 'hq' } },
      hash: hash('3'),
    },
    {
      id: 'xdcam-hd422-1080i5994',
      label: 'XDCAM HD422 1080i59.94 (MXF)',
      group: 'broadcast',
      spec: { container: 'mxf', video: { codec: 'xdcam_hd422' } },
      hash: hash('4'),
    },
    {
      id: 'dnxhr-hqx-mxf-4ch',
      label: 'DNxHR HQX 10-bit (MXF OP1a, L/R/L/R)',
      group: 'post',
      spec: { container: 'mxf', video: { codec: 'dnxhr', profile: 'hqx' } },
      hash: hash('5'),
    },
    {
      id: 'wav-48k-24',
      label: 'WAV 48 kHz 24-bit',
      group: 'audio',
      spec: { container: 'wav' },
      hash: hash('6'),
    },
    {
      id: 'png',
      label: 'PNG still',
      group: 'stills',
      spec: { container: 'png', video: { codec: 'png' } },
      hash: hash('7'),
    },
  ],
};
