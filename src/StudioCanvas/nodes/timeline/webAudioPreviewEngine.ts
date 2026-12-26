import { editorAudioFadeGainAt } from '@continuum/contracts';
import { audioGainAt } from '../../utils/splice/timelineAudioEnvelope';
import type {
  TimelinePreviewAudioEvent,
  TimelinePreviewAudioPlan,
} from './timelineAudioPreviewPlan';

const WINDOW_SEC = 5;
const SCHEDULE_LEAD_SEC = 0.03;
const EPSILON_SEC = 0.000_001;
/** Spacing of the gain points a keyed volume is ramped through (linear between them). */
const VOLUME_STEP_SEC = 0.02;

export interface DecodedPreviewAudioChunk {
  buffer: AudioBuffer;
  timestampSec: number;
  durationSec: number;
}

export interface DecodedPreviewAudioAsset {
  chunks: DecodedPreviewAudioChunk[];
}

export interface ScheduledPreviewAudioChunk {
  event: TimelinePreviewAudioEvent;
  chunk: DecodedPreviewAudioChunk;
  whenSec: number;
  offsetSec: number;
  sourceDurationSec: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function fadeInGainAt(event: TimelinePreviewAudioEvent, timelineSec: number): number {
  const localSec = timelineSec - event.outputStartSec;
  return Math.min(
    editorAudioFadeGainAt(
      { ...event, durationSec: event.outputEndSec - event.outputStartSec },
      localSec,
      'in',
    ),
    (event.transitionFadeInSec ?? 0) > 0 ? clamp01(localSec / event.transitionFadeInSec!) : 1,
  );
}

export function fadeOutGainAt(event: TimelinePreviewAudioEvent, timelineSec: number): number {
  const localSec = timelineSec - event.outputStartSec;
  return Math.min(
    editorAudioFadeGainAt(
      { ...event, durationSec: event.outputEndSec - event.outputStartSec },
      localSec,
      'out',
    ),
    (event.transitionFadeOutSec ?? 0) > 0
      ? clamp01((event.outputEndSec - timelineSec) / event.transitionFadeOutSec!)
      : 1,
  );
}

/**
 * The gain points (timeline seconds) that play an event's `audio.volume` keyframes from
 * `fromTimelineSec`: every key inside the window plus a 20 ms grid, each valued by the
 * same sampler the export mixer uses, so ramping linearly through them follows the curve.
 */
export function volumeAutomation(
  event: TimelinePreviewAudioEvent,
  fromTimelineSec: number,
  untilTimelineSec = event.outputEndSec,
): { timelineSec: number; value: number }[] {
  const keys = event.volumeKeyframes;
  if (!keys?.length && !event.groupVolumeKeyframes?.length) return [];
  const start = Math.max(fromTimelineSec, event.outputStartSec);
  const end = Math.min(untilTimelineSec, event.outputEndSec);
  if (end <= start) return [];
  const times = new Set<number>([start, end]);
  for (let at = start + VOLUME_STEP_SEC; at < end; at += VOLUME_STEP_SEC) times.add(at);
  for (const [track, offset] of [
    [keys, event.keyframeOffsetSec],
    [event.groupVolumeKeyframes, event.groupKeyframeOffsetSec],
  ] as const)
    for (const key of track ?? []) {
      const at = event.outputStartSec + key.timeSec - (offset ?? 0);
      if (at > start && at < end) times.add(at);
    }
  return [...times]
    .sort((left, right) => left - right)
    .map((timelineSec) => ({
      timelineSec,
      value: audioGainAt(event, timelineSec - event.outputStartSec),
    }));
}

export function buildPreviewAudioSchedule(input: {
  plan: TimelinePreviewAudioPlan;
  decodedBySource: ReadonlyMap<string, DecodedPreviewAudioAsset>;
  fromTimelineSec: number;
  contextStartSec: number;
  untilTimelineSec?: number;
}): ScheduledPreviewAudioChunk[] {
  const scheduled: ScheduledPreviewAudioChunk[] = [];
  const fromTimelineSec = Math.max(0, input.fromTimelineSec);

  const until = input.untilTimelineSec ?? input.plan.totalDurationSec;
  for (const event of input.plan.events) {
    if (event.outputEndSec <= fromTimelineSec || event.outputStartSec >= until) continue;
    const decoded = input.decodedBySource.get(event.sourceKey);
    if (!decoded) continue;

    const activeOutputStart = Math.max(fromTimelineSec, event.outputStartSec);
    const sourceAtActiveStart =
      event.sourceStartSec + (activeOutputStart - event.outputStartSec) * event.playbackRate;

    for (const chunk of decoded.chunks) {
      const chunkEndSec = chunk.timestampSec + chunk.durationSec;
      const intersectionStartSec = Math.max(
        chunk.timestampSec,
        sourceAtActiveStart,
        event.sourceStartSec,
      );
      const intersectionEndSec = Math.min(
        chunkEndSec,
        event.sourceEndSec,
        event.sourceStartSec +
          (Math.min(until, event.outputEndSec) - event.outputStartSec) * event.playbackRate,
      );
      if (intersectionEndSec - intersectionStartSec <= EPSILON_SEC) continue;

      const timelineChunkStart =
        event.outputStartSec + (intersectionStartSec - event.sourceStartSec) / event.playbackRate;
      scheduled.push({
        event,
        chunk,
        whenSec: input.contextStartSec + Math.max(0, timelineChunkStart - fromTimelineSec),
        offsetSec: intersectionStartSec - chunk.timestampSec,
        sourceDurationSec: intersectionEndSec - intersectionStartSec,
      });
    }
  }

  return scheduled.sort(
    (left, right) => left.whenSec - right.whenSec || left.event.id.localeCompare(right.event.id),
  );
}

export interface PreviewAudioSource {
  media: Blob | string;
  startSec: number;
  endSec: number;
  /** What the decoded audio is cached under: a URL by its range, a blob by its identity too. */
  cacheKey: string;
}

/** One decode per source, spanning every event of the plan that plays from it. */
export function previewAudioSources(
  plan: TimelinePreviewAudioPlan,
  from = 0,
  until = plan.totalDurationSec,
): Map<string, PreviewAudioSource> {
  const sources = new Map<string, PreviewAudioSource>();
  for (const event of plan.events) {
    if (event.outputEndSec <= from || event.outputStartSec >= until) continue;
    const known = sources.get(event.sourceKey);
    const startSec = Math.min(
      known?.startSec ?? Infinity,
      event.sourceStartSec + Math.max(0, from - event.outputStartSec) * event.playbackRate,
    );
    const endSec = Math.max(
      known?.endSec ?? 0,
      Math.min(
        event.sourceEndSec,
        event.sourceStartSec + (until - event.outputStartSec) * event.playbackRate,
      ),
    );
    if (endSec <= startSec) continue;
    const identity =
      typeof event.media === 'string'
        ? event.media
        : `${event.sourceKey}:${event.media.type}:${event.media.size}`;
    sources.set(event.sourceKey, {
      media: event.media,
      startSec,
      endSec,
      cacheKey: `${identity}#${startSec}-${endSec}`,
    });
  }
  return sources;
}

// A URL is read by HTTP range: the header, then only the audio packets of the span. A file with
// no audio track costs its header alone.
async function decodeAudioAsset(source: PreviewAudioSource): Promise<DecodedPreviewAudioAsset> {
  const { ALL_FORMATS, AudioBufferSink, BlobSource, Input, UrlSource } = await import('mediabunny');
  const input = new Input({
    source:
      typeof source.media === 'string' ? new UrlSource(source.media) : new BlobSource(source.media),
    formats: ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return { chunks: [] };
    const sink = new AudioBufferSink(track);
    const chunks: DecodedPreviewAudioChunk[] = [];
    for await (const wrapped of sink.buffers(source.startSec, source.endSec)) {
      chunks.push({
        buffer: wrapped.buffer,
        timestampSec: wrapped.timestamp,
        durationSec: wrapped.duration,
      });
    }
    return { chunks };
  } finally {
    input.dispose();
  }
}

function scheduleLinearEnvelope(input: {
  param: AudioParam;
  event: TimelinePreviewAudioEvent;
  fromTimelineSec: number;
  contextStartSec: number;
  edge: 'in' | 'out';
}): void {
  const { param, event, fromTimelineSec, contextStartSec, edge } = input;
  const activeStart = Math.max(fromTimelineSec, event.outputStartSec);
  const activeEnd = event.outputEndSec;
  const toContextTime = (timelineSec: number) =>
    contextStartSec + Math.max(0, timelineSec - fromTimelineSec);

  const duration = activeEnd - event.outputStartSec;
  const offset = event.audioFadeClock?.offsetSec ?? 0;
  const originalDuration = event.audioFadeClock?.durationSec ?? duration;
  const manual = edge === 'in' ? event.fadeInSec : event.fadeOutSec;
  const transition = (edge === 'in' ? event.transitionFadeInSec : event.transitionFadeOutSec) ?? 0;
  const localTimes =
    edge === 'in'
      ? [
          -offset,
          manual - offset,
          transition,
          manual !== transition ? (-offset * transition) / (transition - manual) : 0,
        ]
      : [
          originalDuration - offset - manual,
          originalDuration - offset,
          duration - transition,
          manual !== transition
            ? (manual * duration - transition * (originalDuration - offset)) / (manual - transition)
            : 0,
        ];
  const times = [
    ...new Set([
      activeStart,
      activeEnd,
      ...localTimes
        .map((time) => event.outputStartSec + time)
        .filter((time) => time > activeStart && time < activeEnd),
    ]),
  ].sort((a, b) => a - b);
  const sample = edge === 'in' ? fadeInGainAt : fadeOutGainAt;
  param.cancelScheduledValues(contextStartSec);
  for (const [index, time] of times.entries()) {
    const gain = sample(event, time);
    if (index === 0) param.setValueAtTime(gain, toContextTime(time));
    else param.linearRampToValueAtTime(gain, toContextTime(time));
  }
}

export class TimelineWebAudioPreviewEngine {
  private context: AudioContext | OfflineAudioContext | null;
  private masterGain: GainNode | null = null;
  private readonly decodedCache = new Map<string, Promise<DecodedPreviewAudioAsset>>();
  private readonly activeSources = new Set<AudioBufferSourceNode>();
  private nextWindow?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private playing = false;
  private timelineEpochSec = 0;
  private contextEpochSec = 0;
  private totalDurationSec = 0;

  constructor(context?: AudioContext | OfflineAudioContext) {
    this.context = context ?? null;
  }

  isSupported(): boolean {
    return this.context !== null || typeof globalThis.AudioContext !== 'undefined';
  }

  isPlaying(): boolean {
    return this.playing;
  }

  private ensureContext(): AudioContext | OfflineAudioContext {
    if (this.context && this.masterGain) return this.context;
    const context = this.context ?? new AudioContext({ latencyHint: 'interactive' });
    const masterGain = context.createGain();
    masterGain.connect(context.destination);
    this.context = context;
    this.masterGain = masterGain;
    return context;
  }

  private stopSources(): void {
    clearTimeout(this.nextWindow);
    for (const source of this.activeSources) {
      try {
        source.stop();
      } catch {
        // The source may already have ended.
      }
      source.disconnect();
    }
    this.activeSources.clear();
  }

  private decode(source: PreviewAudioSource): Promise<DecodedPreviewAudioAsset> {
    const cached = this.decodedCache.get(source.cacheKey);
    if (cached) return cached;
    const pending = decodeAudioAsset(source);
    this.decodedCache.set(source.cacheKey, pending);
    // A failed read is not an answer: the next play asks again.
    pending.catch(() => {
      if (this.decodedCache.get(source.cacheKey) === pending)
        this.decodedCache.delete(source.cacheKey);
    });
    return pending;
  }

  async play(
    plan: TimelinePreviewAudioPlan,
    fromTimelineSec: number,
    onFailure?: (cause: unknown) => void,
  ): Promise<boolean> {
    if (!this.isSupported()) return false;
    const generation = ++this.generation;
    this.stopSources();
    this.playing = false;

    const context = this.ensureContext();
    if ('baseLatency' in context && context.state === 'suspended') await context.resume();

    const start = Math.max(0, Math.min(fromTimelineSec, plan.totalDurationSec));
    if (generation !== this.generation || !plan.events.some((event) => event.outputEndSec > start))
      return false;
    // Offline rendering runs without timers. For realtime playback, prime only one window.
    const realtime = 'baseLatency' in context;
    const enqueue = async (from: number): Promise<boolean> => {
      if (generation !== this.generation) return false;
      const until = realtime
        ? Math.min(from + WINDOW_SEC, plan.totalDurationSec)
        : plan.totalDurationSec;
      // Two simultaneous edits of the same source may be hours apart in source time.
      const window = {
        totalDurationSec: plan.totalDurationSec,
        events: plan.events
          .filter((event) => event.outputEndSec > from && event.outputStartSec < until)
          .map((event) => ({ ...event, sourceKey: JSON.stringify([event.sourceKey, event.id]) })),
      };
      const sources = previewAudioSources(window, from, until);
      const keep = new Set([...sources.values()].map((source) => source.cacheKey));
      for (const key of this.decodedCache.keys()) if (!keep.has(key)) this.decodedCache.delete(key);
      const decodedBySource = new Map<string, DecodedPreviewAudioAsset>();
      await Promise.all(
        [...sources].map(async ([key, source]) => {
          decodedBySource.set(key, await this.decode(source));
        }),
      );
      if (generation !== this.generation) return false;
      if (from === start) {
        if (
          until === plan.totalDurationSec &&
          ![...decodedBySource.values()].some((asset) => asset.chunks.length)
        )
          return false;
        this.timelineEpochSec = start;
        this.contextEpochSec =
          context.currentTime +
          (realtime ? Math.max(SCHEDULE_LEAD_SEC, context.baseLatency || 0) : 0);
        this.totalDurationSec = plan.totalDurationSec;
      }
      const now = start + context.currentTime - this.contextEpochSec;
      const safeFrom = Math.max(from, now);
      const contextStartSec = this.contextEpochSec + (safeFrom - start);
      this.schedule(context, window, decodedBySource, safeFrom, until, contextStartSec);
      if (until < plan.totalDurationSec) {
        const delay = Math.max(0, until - now - WINDOW_SEC / 2);
        this.nextWindow = setTimeout(() => {
          void enqueue(Math.max(until, this.currentTimelineTime() ?? until)).catch(
            (cause: unknown) => {
              if (generation !== this.generation) return;
              this.stop();
              onFailure?.(cause);
            },
          );
        }, delay * 1000);
      }
      return true;
    };
    try {
      const started = await enqueue(start);
      if (generation !== this.generation) return false;
      this.playing = started;
      return started;
    } catch (cause) {
      if (generation === this.generation) this.stop();
      throw cause;
    }
  }

  private schedule(
    context: AudioContext | OfflineAudioContext,
    plan: TimelinePreviewAudioPlan,
    decodedBySource: ReadonlyMap<string, DecodedPreviewAudioAsset>,
    safeFrom: number,
    untilTimelineSec: number,
    contextStartSec: number,
  ) {
    const schedule = buildPreviewAudioSchedule({
      plan,
      decodedBySource,
      fromTimelineSec: safeFrom,
      contextStartSec,
      untilTimelineSec,
    });
    const gainsByEvent = new Map<
      string,
      { constant: GainNode; fadeIn: GainNode; fadeOut: GainNode; remaining: number }
    >();

    for (const scheduled of schedule) {
      let gains = gainsByEvent.get(scheduled.event.id);
      if (!gains) {
        const constant = context.createGain();
        const fadeIn = context.createGain();
        const fadeOut = context.createGain();
        const automation = volumeAutomation(scheduled.event, safeFrom, untilTimelineSec);
        if (automation.length === 0) constant.gain.value = scheduled.event.gain;
        for (const [index, point] of automation.entries()) {
          const at = contextStartSec + Math.max(0, point.timelineSec - safeFrom);
          if (index === 0) constant.gain.setValueAtTime(point.value, at);
          else constant.gain.linearRampToValueAtTime(point.value, at);
        }
        constant.connect(fadeIn);
        fadeIn.connect(fadeOut);
        fadeOut.connect(this.masterGain!);
        scheduleLinearEnvelope({
          param: fadeIn.gain,
          event: scheduled.event,
          fromTimelineSec: safeFrom,
          contextStartSec,
          edge: 'in',
        });
        scheduleLinearEnvelope({
          param: fadeOut.gain,
          event: scheduled.event,
          fromTimelineSec: safeFrom,
          contextStartSec,
          edge: 'out',
        });
        gains = { constant, fadeIn, fadeOut, remaining: 0 };
        gainsByEvent.set(scheduled.event.id, gains);
      }

      const source = context.createBufferSource();
      source.buffer = scheduled.chunk.buffer;
      source.playbackRate.value = scheduled.event.playbackRate;
      source.connect(gains.constant);
      source.start(scheduled.whenSec, scheduled.offsetSec, scheduled.sourceDurationSec);
      this.activeSources.add(source);
      const group = gains;
      group.remaining++;
      source.onended = () => {
        this.activeSources.delete(source);
        source.disconnect();
        if (--group.remaining === 0) {
          group.constant.disconnect();
          group.fadeIn.disconnect();
          group.fadeOut.disconnect();
        }
      };
    }
  }

  currentTimelineTime(): number | null {
    if (!this.playing || !this.context) return null;
    const elapsed = Math.max(0, this.context.currentTime - this.contextEpochSec);
    return Math.min(this.totalDurationSec, this.timelineEpochSec + elapsed);
  }

  pause(): number | null {
    const timelineSec = this.currentTimelineTime();
    this.generation += 1;
    this.stopSources();
    this.playing = false;
    if (this.context && 'baseLatency' in this.context && this.context.state === 'running')
      void this.context.suspend();
    return timelineSec;
  }

  stop(): void {
    this.generation += 1;
    this.stopSources();
    this.playing = false;
  }

  async dispose(): Promise<void> {
    this.stop();
    this.decodedCache.clear();
    const context = this.context;
    this.context = null;
    this.masterGain = null;
    if (context && 'close' in context && context.state !== 'closed') await context.close();
  }
}
