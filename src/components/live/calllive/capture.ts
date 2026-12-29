'use client';

// Where the call's sound comes from: the call's own tab, picked in Chrome's tab picker
// (getDisplayMedia, «Cliente»), and the microphone (getUserMedia, «Agencia»). Each source has a
// level meter (the bars in the banner and the start dialog). «Solo te oigo a ti» (screen 8) is
// read from the sources themselves: what was shared came with no sound (a window on a Mac never
// brings audio), or the tab stays silent while the microphone hears speech.

export type CallTab = {
  stream: MediaStream;
  track: MediaStreamTrack | null;
  /** The tab's title as Chrome names it ("Revisión semanal – Meet"). */
  label: string;
  surface: 'browser' | 'window' | 'monitor' | 'unknown';
};

export type CallMic = { stream: MediaStream; track: MediaStreamTrack; label: string; deviceId: string };

export type MicDevice = { deviceId: string; label: string };

/** Why Live hears only the microphone: nothing shared had sound, or the tab stays silent. */
export type OnlyYouReason = 'no_tab_audio' | 'tab_silent';

const SPEAKING = 0.08;
/** The microphone heard this much speech while the tab said nothing: the tab is not the call. */
const SILENT_TAB_AFTER_MS = 8_000;

type MediaDevicesLike = Pick<MediaDevices, 'getDisplayMedia' | 'getUserMedia' | 'enumerateDevices'>;

const devicesOf = (devices?: MediaDevicesLike): MediaDevicesLike | null =>
  devices ?? (typeof navigator !== 'undefined' ? (navigator.mediaDevices ?? null) : null);

function surfaceOf(track: MediaStreamTrack | undefined): CallTab['surface'] {
  const surface = (track?.getSettings() as { displaySurface?: string } | undefined)?.displaySurface;
  return surface === 'browser' || surface === 'window' || surface === 'monitor' ? surface : 'unknown';
}

/** Chrome's own picker, set to offer tabs first with their sound. Null when the person cancels. */
export async function pickCallTab(devices?: MediaDevicesLike): Promise<CallTab | null> {
  const media = devicesOf(devices);
  if (!media?.getDisplayMedia) return null;
  try {
    const stream = await media.getDisplayMedia({
      video: true,
      audio: { suppressLocalAudioPlayback: false } as MediaTrackConstraints,
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'include',
    } as DisplayMediaStreamOptions);
    const video = stream.getVideoTracks()[0];
    return {
      stream,
      track: stream.getAudioTracks()[0] ?? null,
      label: video?.label || '',
      surface: surfaceOf(video),
    };
  } catch {
    // The person closed the picker (NotAllowedError): no tab, nothing to report.
    return null;
  }
}

export async function openMic(deviceId?: string, devices?: MediaDevicesLike): Promise<CallMic | null> {
  const media = devicesOf(devices);
  if (!media?.getUserMedia) return null;
  try {
    const stream = await media.getUserMedia({
      audio: deviceId ? { deviceId: { exact: deviceId } } : true,
    });
    const track = stream.getAudioTracks()[0];
    if (!track) return null;
    return {
      stream,
      track,
      label: track.label,
      deviceId: (track.getSettings().deviceId as string | undefined) ?? deviceId ?? '',
    };
  } catch {
    return null;
  }
}

export async function listMics(devices?: MediaDevicesLike): Promise<MicDevice[]> {
  const media = devicesOf(devices);
  if (!media?.enumerateDevices) return [];
  const all = await media.enumerateDevices().catch(() => []);
  return all
    .filter((device) => device.kind === 'audioinput' && device.deviceId)
    .map((device) => ({ deviceId: device.deviceId, label: device.label }));
}

export function stopStream(stream: MediaStream | null | undefined): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

export type LevelMeter = { level(): number; stop(): void };

/** The loudness of a track, 0..1, read from an analyser (no sound leaves the page). */
export function levelMeter(track: MediaStreamTrack | null): LevelMeter {
  const Context =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!track || !Context) return { level: () => 0, stop: () => undefined };
  const context = new Context();
  const source = context.createMediaStreamSource(new MediaStream([track]));
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  return {
    level() {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        const centred = (sample - 128) / 128;
        sum += centred * centred;
      }
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    },
    stop() {
      source.disconnect();
      void context.close().catch(() => undefined);
    },
  };
}

/**
 * Watches the two levels for «Solo te oigo a ti»: `tick` with each pair of readings and the time
 * between them; it answers the reason once the microphone has heard SILENT_TAB_AFTER_MS of speech
 * while the tab stayed quiet, and forgets as soon as the tab is heard.
 */
export function createOnlyYouWatch(hasTabAudio: boolean) {
  let micSpeech = 0;
  let tabHeard = false;
  return {
    tick(levels: { tab: number; mic: number }, elapsedMs: number): OnlyYouReason | null {
      if (!hasTabAudio) return 'no_tab_audio';
      if (levels.tab >= SPEAKING) {
        tabHeard = true;
        micSpeech = 0;
        return null;
      }
      if (tabHeard) return null;
      if (levels.mic >= SPEAKING) micSpeech += elapsedMs;
      return micSpeech >= SILENT_TAB_AFTER_MS ? 'tab_silent' : null;
    },
  };
}

/** A Mac running Chrome: the desktop Zoom/Teams app's window never shares its sound there. */
export function isMac(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /Macintosh|Mac OS X/.test(userAgent) && !/iPhone|iPad|Mobile/.test(userAgent);
}

/** Chrome or Edge on a computer: the only browsers that transcribe a track. */
export function isChromium(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /Chrome\/|Edg\//.test(userAgent) && !/Mobile/.test(userAgent);
}
