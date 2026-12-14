import type { CaptionStyle } from '@/lib/clips/clipCaptionStyle';
import type { ClipEffectSpec } from '../render/effectSpec';
import { drawTextOverlays, resolveTextOverlays } from '../render/effectSpec';
import {
  type ClipTransitionType,
  type OverlapLayerXform,
  overlapTransitionAt,
} from '../render/transitions';
import { throwIfAborted } from './appendRange';
import { type CaptionCue, findActiveCues } from './captionCues';
import { drawActiveCaption } from './drawCaptions';
import { drawFrameComposition } from './frameComposition';
import { drawEffectFrame } from './frameDraw';

// Renders the overlap window of an OVERLAP transition (crossDissolve, slide, wipe,
// zoom, spin): the outgoing clip's tail and the incoming clip's head composited on
// the same frames. crossDissolve blends by alpha; the others move/reveal/scale/
// rotate the incoming clip per `overlapTransitionAt`. This is the two-clip VIDEO
// path the sequential appendRange loop can't express — composeTimeline calls it
// between a clip's solo segment and the next. Audio for the overlap is handled by
// the global PCM mixdown (audioMix): both clips' envelopes fade and sum.

type MediabunnyModule = typeof import('mediabunny');
type MbInput = InstanceType<MediabunnyModule['Input']>;
type MbCanvasSource = InstanceType<MediabunnyModule['CanvasSource']>;
type Frame = { image: CanvasImageSource; width: number; height: number };

const OVERLAP_FPS = 30;

// Draw one overlap layer (a clip's frame) under its per-frame transition transform
// (translate/scale/rotate/clip + alpha), on top of its own clip effects.
async function drawOverlapLayer(
  ctx: OffscreenCanvasRenderingContext2D,
  frame: Frame,
  effects: ClipEffectSpec | undefined,
  clipT: number,
  xform: OverlapLayerXform,
  targetWidth: number,
  targetHeight: number,
  timeSec: number,
): Promise<void> {
  ctx.save();
  try {
    if (xform.clip) {
      ctx.beginPath();
      ctx.rect(xform.clip.x, xform.clip.y, xform.clip.w, xform.clip.h);
      ctx.clip();
    }
    if (xform.translateX || xform.translateY) ctx.translate(xform.translateX, xform.translateY);
    if (xform.scale !== 1 || xform.rotate !== 0) {
      const cx = targetWidth / 2;
      const cy = targetHeight / 2;
      ctx.translate(cx, cy);
      if (xform.rotate) ctx.rotate(xform.rotate);
      if (xform.scale !== 1) ctx.scale(xform.scale, xform.scale);
      ctx.translate(-cx, -cy);
    }
    await drawEffectFrame(
      ctx,
      frame.image,
      frame.width,
      frame.height,
      targetWidth,
      targetHeight,
      effects,
      clipT,
      xform.alpha,
      timeSec,
    );
    const textOverlays = resolveTextOverlays(effects);
    if (textOverlays.length > 0) {
      ctx.globalAlpha *= xform.alpha;
      drawTextOverlays(ctx, textOverlays, targetWidth, targetHeight);
    }
  } finally {
    ctx.restore();
  }
}

export type CrossDissolveClip =
  | {
      kind: 'video';
      input: MbInput;
      range: { startSec: number; endSec: number; durationSec: number };
      speed: number;
      outputDurationSec: number;
      muteAudio: boolean;
      effects?: ClipEffectSpec;
    }
  | { kind: 'image'; bitmap: ImageBitmap; durationSec: number; effects?: ClipEffectSpec };

async function* overlapFrames(
  mb: MediabunnyModule,
  clip: CrossDissolveClip,
  count: number,
  sourceTime: (index: number, video: Extract<CrossDissolveClip, { kind: 'video' }>) => number,
): AsyncGenerator<Frame | null, void> {
  if (clip.kind === 'image') {
    const frame = { image: clip.bitmap, width: clip.bitmap.width, height: clip.bitmap.height };
    for (let i = 0; i < count; i++) yield frame;
    return;
  }
  const track = await clip.input.getPrimaryVideoTrack();
  if (!track) return;
  const width = await track.getCodedWidth();
  const height = await track.getCodedHeight();
  const sink = new mb.CanvasSink(track, { poolSize: 1 });
  const timeAt = (i: number) => sourceTime(i, clip);
  function* times() {
    for (let i = 0; i < count; i++) yield timeAt(i);
  }
  const frames =
    count === 1 ? [await sink.getCanvas(timeAt(0))] : sink.canvasesAtTimestamps(times());
  for await (const wrapped of frames) {
    yield wrapped ? { image: wrapped.canvas, width, height } : null;
  }
}

const clipOutputDuration = (clip: CrossDissolveClip): number =>
  clip.kind === 'video' ? clip.outputDurationSec : clip.durationSec;

export async function appendOverlapTransition(params: {
  mb: MediabunnyModule;
  ctx: OffscreenCanvasRenderingContext2D;
  videoSource: MbCanvasSource;
  targetWidth: number;
  targetHeight: number;
  type: ClipTransitionType;
  outgoing: CrossDissolveClip;
  incoming: CrossDissolveClip;
  overlapOutputSec: number;
  outputStart: number;
  frameTimeSec?: number;
  compositeOverlays?: (
    ctx: OffscreenCanvasRenderingContext2D,
    outputTimestampSec: number,
  ) => Promise<void>;
  cues?: CaptionCue[] | null;
  captionStyle?: CaptionStyle;
  signal?: AbortSignal;
  onFrameProgress?: (processedSec: number) => void;
}): Promise<void> {
  const {
    mb,
    ctx,
    videoSource,
    targetWidth,
    targetHeight,
    type,
    outgoing,
    incoming,
    overlapOutputSec: overlap,
    outputStart,
    compositeOverlays,
    cues,
    captionStyle,
    signal,
  } = params;

  const snapshotLocal =
    params.frameTimeSec === undefined ? undefined : params.frameTimeSec - outputStart;
  if (snapshotLocal !== undefined && (snapshotLocal < 0 || snapshotLocal >= overlap)) return;

  const outDuration = clipOutputDuration(outgoing);
  const inDuration = clipOutputDuration(incoming);

  const frameDuration = 1 / OVERLAP_FPS;
  const frameCount =
    snapshotLocal === undefined ? Math.max(1, Math.round(overlap * OVERLAP_FPS)) : 1;
  const localTime = (i: number) => snapshotLocal ?? i * frameDuration;
  const outFrames = overlapFrames(
    mb,
    outgoing,
    frameCount,
    (i, video) => video.range.endSec - (overlap - localTime(i)) * video.speed,
  );
  const inFrames = overlapFrames(
    mb,
    incoming,
    frameCount,
    (i, video) => video.range.startSec + localTime(i) * video.speed,
  );

  try {
    for (let frame = 0; frame < frameCount; frame += 1) {
      throwIfAborted(signal);
      const u = localTime(frame);
      const t = overlap > 0 ? Math.min(1, u / overlap) : 1;

      const outFrame = (await outFrames.next()).value;
      const inFrame = (await inFrames.next()).value;

      // Normalized clip time keeps Ken Burns/animated effects continuous.
      const outT = outDuration > 0 ? (outDuration - overlap + u) / outDuration : 0;
      const inT = inDuration > 0 ? u / inDuration : 0;

      const xform = overlapTransitionAt(type, t, targetWidth, targetHeight);
      const outputTimestamp = outputStart + u;
      const activeCues = cues?.length ? findActiveCues(cues, outputTimestamp) : [];
      await drawFrameComposition({
        drawBase: async () => {
          ctx.filter = 'none';
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, targetWidth, targetHeight);
          if (outFrame) {
            await drawOverlapLayer(
              ctx,
              outFrame,
              outgoing.effects,
              outT,
              xform.outgoing,
              targetWidth,
              targetHeight,
              outDuration - overlap + u,
            );
          }
          if (inFrame) {
            await drawOverlapLayer(
              ctx,
              inFrame,
              incoming.effects,
              inT,
              xform.incoming,
              targetWidth,
              targetHeight,
              u,
            );
          }
        },
        ...(compositeOverlays
          ? { drawOverlays: () => compositeOverlays(ctx, outputTimestamp) }
          : {}),
        ...(activeCues.length
          ? {
              drawCaption: () => {
                for (const cue of activeCues) {
                  drawActiveCaption(
                    ctx,
                    cue,
                    outputTimestamp,
                    targetWidth,
                    targetHeight,
                    captionStyle,
                  );
                }
              },
            }
          : {}),
      });
      if (snapshotLocal !== undefined) return;
      await videoSource.add(outputStart + u, frameDuration);
      params.onFrameProgress?.(u);
    }
  } finally {
    await Promise.all([outFrames.return(), inFrames.return()]);
  }
}
