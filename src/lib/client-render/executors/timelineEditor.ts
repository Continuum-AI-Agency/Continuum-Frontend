import {
  CANVAS_MEDIA_SIGN_MAX_ITEMS,
  CANVAS_MEDIA_SIGN_ROUTE,
  type CanvasMediaSignResponse,
  type EditorCaptionClip,
  type EditorOverlayClip,
  type EditorParentMotionBinding,
  type EditorProjectV2,
  type EditorTextClip,
  type EditorTransition,
  type EditorVideoClip,
  editorClipIsRetimed,
  editorClipSourceSpan,
  LOOK_EFFECTS,
  type LookEffectId,
  parentPositionTracks,
  resolveNestedSequence,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';
import { captionAnimationFromEditorId } from '@/lib/clips/captionAnimation';
import {
  type CaptionFontPayload,
  isRegistrableCaptionFont,
  loadCaptionFonts,
} from '@/lib/clips/captionFonts';
import {
  type CaptionStyle,
  type CaptionStyleOverride,
  DEFAULT_CAPTION_STYLE,
} from '@/lib/clips/clipCaptionStyle';
import {
  PRIMARY_SEGMENT_TOLERANCE_SEC,
  type PrimarySegment,
  primarySegments,
  viewProjectForSequence,
} from '@/StudioCanvas/nodes/timeline/editorProjectV2AssemblyModel';
import { persistTimelineRender } from '@/StudioCanvas/utils/persistTimelineRender';
import type {
  AnimatedLook,
  ClipEffectSpec,
  ClipMotionChannels,
  ClipPropertyStop,
} from '@/StudioCanvas/utils/render/effectSpec';
import type { ClipTransition } from '@/StudioCanvas/utils/render/transitions';
import { type CaptionCue, wordsForCaptionText } from '@/StudioCanvas/utils/splice/captionCues';
import type { TimelineNestedRenderGroup } from '@/StudioCanvas/utils/splice/composeTimeline';
import {
  editorAudioTracks,
  nestedAudioClips,
  volumeKeyframesOf,
} from '@/StudioCanvas/utils/splice/timelineAudioEnvelope';
import { runTimelineInWorker } from '@/StudioCanvas/workers/spliceWorkerClient';
import type {
  TimelineAudioWorkerItem,
  TimelineOverlayWorkerItem,
  TimelineWorkerItem,
} from '@/StudioCanvas/workers/spliceWorkerProtocol';
import type { ClientRenderExecutor } from '../executorRegistry';

type RenderPlan = {
  backgroundColor: string;
  items: TimelineWorkerItem[];
  overlays: TimelineOverlayWorkerItem[];
  groups: TimelineNestedRenderGroup[];
  audioTracks: TimelineAudioWorkerItem[];
  captionCues: CaptionCue[];
  captionStyle: CaptionStyle;
  /** The faces the text and captions name, registered before the first draw. */
  captionFonts: CaptionFontPayload[];
};
type ProjectTrack = EditorProjectV2['tracks'][number];
const isVideoTrack = (track: ProjectTrack): track is Extract<ProjectTrack, { kind: 'video' }> =>
  track.kind === 'video';
const isOverlayTrack = (track: ProjectTrack): track is Extract<ProjectTrack, { kind: 'overlay' }> =>
  track.kind === 'overlay';
const isAudioTrack = (track: ProjectTrack): track is Extract<ProjectTrack, { kind: 'audio' }> =>
  track.kind === 'audio';
const isCaptionTrack = (track: ProjectTrack): track is Extract<ProjectTrack, { kind: 'caption' }> =>
  track.kind === 'caption';
const isTextTrack = (track: ProjectTrack): track is Extract<ProjectTrack, { kind: 'text' }> =>
  track.kind === 'text';

const signKey = (bucket: string, path: string): string => `${bucket}\n${path}`;

const numberParameter = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const stringParameter = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const transformKeyframesFor = (clip: {
  durationSec: number;
  transform?: {
    position: { x: number; y: number };
    scaleX: number;
    scaleY: number;
    rotationDeg: number;
  };
  keyframes?: Array<{
    property: string;
    timeSec: number;
    value: unknown;
  }>;
}): NonNullable<ClipEffectSpec['keyframes']> | undefined => {
  const grouped = new Map<number, NonNullable<ClipEffectSpec['keyframes']>[number]['transform']>();
  for (const keyframe of clip.keyframes ?? []) {
    if (
      ![
        'transform.position',
        'transform.scaleX',
        'transform.scaleY',
        'transform.rotationDeg',
      ].includes(keyframe.property)
    )
      continue;
    // V2 keyframe times are local to their clip (split commands shift the right
    // clip's stops back to zero), while the worker consumes normalized clip time.
    const at = Math.max(0, Math.min(1, keyframe.timeSec / clip.durationSec));
    const current = grouped.get(at) ?? {
      scale: clip.transform
        ? Math.max(Math.abs(clip.transform.scaleX), Math.abs(clip.transform.scaleY))
        : 1,
      offsetX: clip.transform ? clip.transform.position.x - 0.5 : 0,
      offsetY: clip.transform ? clip.transform.position.y - 0.5 : 0,
      rotate: clip.transform?.rotationDeg ?? 0,
    };
    if (
      keyframe.property === 'transform.position' &&
      typeof keyframe.value === 'object' &&
      keyframe.value !== null &&
      'x' in keyframe.value &&
      'y' in keyframe.value &&
      typeof keyframe.value.x === 'number' &&
      typeof keyframe.value.y === 'number'
    ) {
      current.offsetX = keyframe.value.x - 0.5;
      current.offsetY = keyframe.value.y - 0.5;
    }
    if (
      (keyframe.property === 'transform.scaleX' || keyframe.property === 'transform.scaleY') &&
      typeof keyframe.value === 'number'
    ) {
      current.scale = Math.abs(keyframe.value);
    }
    if (keyframe.property === 'transform.rotationDeg' && typeof keyframe.value === 'number') {
      current.rotate = keyframe.value;
    }
    grouped.set(at, current);
  }
  const keyframes = [...grouped.entries()]
    .sort(([left], [right]) => left - right)
    .map(([t, transform]) => ({ t, transform }));
  return keyframes.length >= 2 ? keyframes : undefined;
};

type EditorClipKeyframe = {
  property: string;
  parameterName?: string;
  effectInstanceId?: string;
  timeSec: number;
  value: unknown;
  interpolation?: ClipPropertyStop['interpolation'];
  easing?: ClipPropertyStop['easing'];
  spring?: ClipPropertyStop['spring'];
  expression?: string;
};

const toStop = (
  keyframe: EditorClipKeyframe,
  durationSec: number,
  value: number,
): ClipPropertyStop => ({
  t: keyframe.timeSec / durationSec,
  value,
  interpolation: keyframe.interpolation ?? 'linear',
  ...(keyframe.easing ? { easing: keyframe.easing } : {}),
  ...(keyframe.spring ? { spring: keyframe.spring } : {}),
  ...(keyframe.expression ? { expression: keyframe.expression } : {}),
});

const numericStopsFor = (
  clip: { durationSec: number; keyframes?: EditorClipKeyframe[] },
  property: string,
): ClipPropertyStop[] | undefined => {
  if (clip.durationSec <= 0) return undefined;
  const stops: ClipPropertyStop[] = [];
  for (const keyframe of clip.keyframes ?? []) {
    if (keyframe.property !== property || typeof keyframe.value !== 'number') continue;
    stops.push(toStop(keyframe, clip.durationSec, keyframe.value));
  }
  return stops.length > 0 ? stops : undefined;
};

const opacityStopsFor = (clip: {
  durationSec: number;
  keyframes?: EditorClipKeyframe[];
}): ClipPropertyStop[] | undefined => numericStopsFor(clip, 'transform.opacity');

const motionChannelsFor = (clip: {
  durationSec: number;
  keyframes?: EditorClipKeyframe[];
}): ClipMotionChannels | undefined => {
  if (clip.durationSec <= 0) return undefined;
  const offsetX: ClipPropertyStop[] = [];
  const offsetY: ClipPropertyStop[] = [];
  for (const keyframe of clip.keyframes ?? []) {
    if (keyframe.property !== 'transform.position' || typeof keyframe.value !== 'object') continue;
    if (
      !keyframe.value ||
      !('x' in keyframe.value) ||
      !('y' in keyframe.value) ||
      typeof keyframe.value.x !== 'number' ||
      typeof keyframe.value.y !== 'number'
    ) {
      continue;
    }
    offsetX.push(toStop(keyframe, clip.durationSec, keyframe.value.x - 0.5));
    offsetY.push(toStop(keyframe, clip.durationSec, keyframe.value.y - 0.5));
  }
  const scaleX = numericStopsFor(clip, 'transform.scaleX');
  const scaleY = numericStopsFor(clip, 'transform.scaleY');
  const rotate = numericStopsFor(clip, 'transform.rotationDeg');
  const rotateX = numericStopsFor(clip, 'transform.rotateXDeg');
  const rotateY = numericStopsFor(clip, 'transform.rotateYDeg');
  const opacity = opacityStopsFor(clip);
  const channels: ClipMotionChannels = {
    ...(opacity ? { opacity } : {}),
    ...(offsetX.length ? { offsetX } : {}),
    ...(offsetY.length ? { offsetY } : {}),
    ...(scaleX ? { scaleX } : {}),
    ...(scaleY ? { scaleY } : {}),
    ...(rotate ? { rotate } : {}),
    ...(rotateX ? { rotateX } : {}),
    ...(rotateY ? { rotateY } : {}),
  };
  return Object.keys(channels).length > 0 ? channels : undefined;
};

type EditorClipEffect = {
  id?: string;
  enabled: boolean;
  effectType: string;
  effectId: string;
  mix?: number;
  parameters: Record<string, unknown>;
};

/** The looks with a strength parameter (`LOOK_EFFECTS[id].parameter`), each with a channel. */
type ParameterLookId = {
  [Id in LookEffectId]: (typeof LOOK_EFFECTS)[Id]['parameter'] extends null ? never : Id;
}[LookEffectId];
const ANIMATED_LOOKS: Record<ParameterLookId, AnimatedLook> = {
  blur: 'blur',
  tint: 'tint',
  vignette: 'vignette',
  film_grain: 'filmGrain',
  dust: 'dust',
  light_leaks: 'lightLeaks',
  chromatic_aberration: 'chromaticAberration',
  vhs: 'vhs',
  pixelate: 'pixelate',
  corner_radius: 'cornerRadius',
  chroma_key: 'chromaKey',
};
const isParameterLook = (effectId: string): effectId is ParameterLookId =>
  Object.hasOwn(ANIMATED_LOOKS, effectId);

const isEnabledLook = (candidate: EditorClipEffect): boolean =>
  candidate.enabled &&
  (candidate.effectType === 'color_adjustment' ||
    candidate.effectType === 'video_filter' ||
    candidate.effectType === 'blur');

/** The instance a look renders from: the readers in `clipEffectSpecFromEditorClip` pick it. */
const renderedLookFor = (
  effects: readonly EditorClipEffect[] | undefined,
  effectId: ParameterLookId,
): EditorClipEffect | undefined =>
  effects?.find((candidate) =>
    effectId === 'blur'
      ? isEnabledLook(candidate) && numberParameter(candidate.parameters.blur) !== undefined
      : effectId === 'chroma_key'
        ? candidate.enabled &&
          (candidate.effectType === 'chroma_key' || candidate.effectType === 'background_removal')
        : candidate.enabled && candidate.effectId === effectId,
  );

/**
 * A clip's effect.parameter keys as per-frame look channels. A key drives the effect it names
 * (`effectInstanceId`, else the clip's first enabled effect that has `parameterName`) through
 * that look's strength parameter; keyframe_clip refuses any other parameter. A key on a
 * disabled or shadowed instance draws nothing, as that instance itself draws nothing.
 */
const effectStopsFor = (clip: {
  durationSec: number;
  effects?: EditorClipEffect[];
  keyframes?: EditorClipKeyframe[];
}): ClipEffectSpec['effectStops'] => {
  if (clip.durationSec <= 0) return undefined;
  const stops: NonNullable<ClipEffectSpec['effectStops']> = {};
  for (const keyframe of clip.keyframes ?? []) {
    const { parameterName, effectInstanceId } = keyframe;
    if (keyframe.property !== 'effect.parameter' || typeof keyframe.value !== 'number') continue;
    if (parameterName === undefined) continue;
    const target =
      effectInstanceId !== undefined
        ? clip.effects?.find((effect) => effect.id === effectInstanceId)
        : clip.effects?.find(
            (effect) => effect.enabled && Object.hasOwn(effect.parameters, parameterName),
          );
    if (!target || !isParameterLook(target.effectId)) continue;
    if (LOOK_EFFECTS[target.effectId].parameter !== parameterName) continue;
    if (renderedLookFor(clip.effects, target.effectId) !== target) continue;
    const look = ANIMATED_LOOKS[target.effectId];
    stops[look] = [...(stops[look] ?? []), toStop(keyframe, clip.durationSec, keyframe.value)];
  }
  return Object.keys(stops).length > 0 ? stops : undefined;
};

/**
 * A V2 clip's effect instances back into the render spec `composeTimeline` consumes.
 *
 * Exported because it is the seam where a declared effect becomes a rendered one, and
 * a bench that re-implemented it would be proving a copy works. Paired with
 * `effectsFor` in `nodes/timeline/editorProjectV2Projection.ts` — that writes these
 * instances, this reads them; changing one without the other reopens the gap where
 * `chroma_key` sat in the schema for a whole release and never moved a pixel.
 */
export const clipEffectSpecFromEditorClip = (
  clip: {
    id?: string;
    parentClipId?: string;
    parentMotionBinding?: EditorParentMotionBinding;
    timelineStartSec: number;
    durationSec: number;
    playbackRate?: number;
    transform?: {
      position: { x: number; y: number };
      scaleX: number;
      scaleY: number;
      rotationDeg: number;
      rotateXDeg?: number;
      rotateYDeg?: number;
      perspective?: number;
      opacity: number;
      anchorX?: number;
      anchorY?: number;
    };
    crop?: ClipEffectSpec['crop'];
    blendMode?: ClipEffectSpec['blendMode'];
    effects?: EditorClipEffect[];
    keyframes?: EditorClipKeyframe[];
    keyframeOffsetSec?: number;
  },
  project?: EditorProjectV2,
): ClipEffectSpec => ({
  ...(project && clip.id && (clip.parentClipId || clip.parentMotionBinding)
    ? {
        parentPositionTracks: parentPositionTracks(project, clip.id),
        motionDurationSec: clip.durationSec,
      }
    : {}),
  ...(clip.keyframes?.length
    ? { motionDurationSec: clip.durationSec, keyframeOffsetSec: clip.keyframeOffsetSec }
    : {}),
  ...(clip.playbackRate && clip.playbackRate !== 1 ? { speed: clip.playbackRate } : {}),
  ...(clip.transform
    ? {
        opacity: clip.transform.opacity,
        transform: {
          scale: Math.max(Math.abs(clip.transform.scaleX), Math.abs(clip.transform.scaleY)),
          scaleX: clip.transform.scaleX,
          scaleY: clip.transform.scaleY,
          offsetX: clip.transform.position.x - 0.5,
          offsetY: clip.transform.position.y - 0.5,
          rotate: clip.transform.rotationDeg,
          rotateX: clip.transform.rotateXDeg ?? 0,
          rotateY: clip.transform.rotateYDeg ?? 0,
          perspective: clip.transform.perspective ?? 0,
          anchorX: clip.transform.anchorX,
          anchorY: clip.transform.anchorY,
        },
      }
    : {}),
  ...(clip.crop && Object.values(clip.crop).some((value) => value !== 0)
    ? { crop: clip.crop }
    : {}),
  ...(clip.blendMode ? { blendMode: clip.blendMode } : {}),
  ...(() => {
    // Every enabled look counts, not just the first: a clip with a VHS look (itself a
    // video_filter) and then a black-and-white filter plays both, and a blur look sits
    // beside a filter preset. The first instance to name a preset or an adjustment wins it.
    const looks = clip.effects?.filter(isEnabledLook) ?? [];
    if (looks.length === 0) return {};
    const filterPreset = looks
      .map((look) => stringParameter(look.parameters.filterPreset ?? look.effectId))
      .find((preset) => preset !== undefined && FILTER_PRESET_IDS.includes(preset));
    const first = (name: string) =>
      looks
        .map((look) => numberParameter(look.parameters[name]))
        .find((value) => value !== undefined);
    const adjustments = {
      brightness: first('brightness'),
      contrast: first('contrast'),
      saturation: first('saturation'),
      grayscale: first('grayscale'),
      sepia: first('sepia'),
      hueRotate: first('hueRotate'),
      blur: first('blur'),
      invert: first('invert'),
    };
    return {
      ...(filterPreset
        ? {
            filterPreset: filterPreset as NonNullable<ClipEffectSpec['filterPreset']>,
            filterStrength:
              looks.find((look) => (look.parameters.filterPreset ?? look.effectId) === filterPreset)
                ?.mix ?? 1,
          }
        : {}),
      ...(Object.values(adjustments).some((value) => value !== undefined) ? { adjustments } : {}),
    };
  })(),
  ...(() => {
    // `background_removal` is treated as a green-screen key, because that is what this
    // pipeline can actually do — no segmentation model ships in the browser renderer.
    // Defaults are `chromaKeyConfig`'s own, so an instance stored with no parameters
    // keys green rather than silently doing nothing.
    const key = renderedLookFor(clip.effects, 'chroma_key');
    if (!key) return {};
    return {
      chromaKey: {
        color: stringParameter(key.parameters.color) ?? '#00ff00',
        tolerance: numberParameter(key.parameters.tolerance) ?? 0.3,
        softness: numberParameter(key.parameters.softness) ?? 0.1,
      },
    };
  })(),
  ...(() => {
    const tint = renderedLookFor(clip.effects, 'tint');
    const color = tint ? stringParameter(tint.parameters.color) : undefined;
    const amount = tint ? numberParameter(tint.parameters.amount) : undefined;
    // A keyed tint keeps its colour at amount 0, so its keys have something to fade in.
    return color && amount !== undefined && (amount > 0 || effectStopsFor(clip)?.tint)
      ? { tint: { color, amount } }
      : {};
  })(),
  ...(() => {
    const amountFor = (effectId: ParameterLookId): number | undefined => {
      const effect = renderedLookFor(clip.effects, effectId);
      return effect ? numberParameter(effect.parameters.amount) : undefined;
    };
    const blockPx = (() => {
      const effect = renderedLookFor(clip.effects, 'pixelate');
      return effect ? numberParameter(effect.parameters.blockPx) : undefined;
    })();
    const vignette = amountFor('vignette');
    const filmGrain = amountFor('film_grain');
    const dust = amountFor('dust');
    const lightLeaks = amountFor('light_leaks');
    const chromaticAberration = amountFor('chromatic_aberration');
    const vhs = amountFor('vhs');
    return {
      ...(vignette !== undefined && vignette > 0 ? { vignette: { amount: vignette } } : {}),
      ...(filmGrain !== undefined && filmGrain > 0 ? { filmGrain: { amount: filmGrain } } : {}),
      ...(dust !== undefined && dust > 0 ? { dust: { amount: dust } } : {}),
      ...(lightLeaks !== undefined && lightLeaks > 0 ? { lightLeaks: { amount: lightLeaks } } : {}),
      ...(blockPx !== undefined && blockPx >= 2 ? { pixelate: { blockPx } } : {}),
      ...(chromaticAberration !== undefined && chromaticAberration > 0
        ? { chromaticAberration: { amount: chromaticAberration } }
        : {}),
      ...(vhs !== undefined && vhs > 0 ? { vhs: { amount: vhs } } : {}),
    };
  })(),
  ...(() => {
    const corner = renderedLookFor(clip.effects, 'corner_radius');
    const radiusFrac = corner ? numberParameter(corner.parameters.radiusFrac) : undefined;
    return radiusFrac !== undefined && radiusFrac > 0 ? { cornerRadiusFrac: radiusFrac } : {};
  })(),
  ...(transformKeyframesFor(clip) ? { keyframes: transformKeyframesFor(clip) } : {}),
  ...(opacityStopsFor(clip) ? { opacityStops: opacityStopsFor(clip) } : {}),
  ...(motionChannelsFor(clip) ? { motionChannels: motionChannelsFor(clip) } : {}),
  ...(effectStopsFor(clip) ? { effectStops: effectStopsFor(clip) } : {}),
});

const FILTER_PRESET_IDS = ['none', 'bw', 'vintage', 'vivid', 'cool', 'warm', 'noir', 'dream'];

const effectsFor = clipEffectSpecFromEditorClip;

const transitionFor = (transition: EditorTransition | undefined): ClipTransition | undefined => {
  if (!transition || transition.transitionType === 'cut') return undefined;
  const direction = stringParameter(transition.parameters.direction);
  const type: ClipTransition['type'] = (() => {
    switch (transition.transitionType) {
      case 'crossfade':
        return 'crossDissolve';
      case 'dip_to_black':
        return 'fade';
      case 'dip_to_white':
        return 'dipWhite';
      case 'slide':
        if (direction === 'right') return 'slideRight';
        if (direction === 'up') return 'slideUp';
        if (direction === 'down') return 'slideDown';
        return 'slideLeft';
      case 'wipe':
        return direction === 'left' ? 'wipeLeft' : 'wipeRight';
      case 'zoom':
        return 'zoomIn';
      case 'blur':
        return 'blur';
      case 'whip':
        if (direction === 'right') return 'whipRight';
        if (direction === 'up') return 'whipUp';
        if (direction === 'down') return 'whipDown';
        return 'whipLeft';
      case 'zoom_blur':
        return 'zoomBlur';
      case 'flash':
        return 'flash';
      case 'glitch':
        return 'glitch';
      case 'custom':
        return transition.transitionId === 'spin' ? 'spin' : 'crossDissolve';
      default:
        return 'crossDissolve';
    }
  })();
  return { type, durationSec: transition.durationSec };
};

/**
 * The part of a clip's render spec that moves a text clip: transform, opacity, keyframes, and
 * its `text.fontSize` (px, carried as a fraction of the canvas height) and `text.tracking`
 * (em) keys, which drawActiveCaption samples per frame.
 */
const textMotionFor = (
  clip: Parameters<typeof clipEffectSpecFromEditorClip>[0],
  canvasHeight: number,
  project?: EditorProjectV2,
) => {
  const {
    transform,
    opacity,
    motionChannels: geometry,
    motionDurationSec,
    keyframeOffsetSec,
    parentPositionTracks,
  } = clipEffectSpecFromEditorClip(clip, project);
  const fontSizeFrac = numericStopsFor(clip, 'text.fontSize')?.map((stop) => ({
    ...stop,
    value: stop.value / canvasHeight,
  }));
  const trackingEm = numericStopsFor(clip, 'text.tracking');
  const motionChannels: ClipMotionChannels | undefined =
    fontSizeFrac || trackingEm
      ? {
          ...geometry,
          ...(fontSizeFrac ? { fontSizeFrac } : {}),
          ...(trackingEm ? { trackingEm } : {}),
        }
      : geometry;
  return {
    ...(transform ? { transform } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(motionChannels ? { motionChannels, motionDurationSec, keyframeOffsetSec } : {}),
    ...(parentPositionTracks?.length ? { parentPositionTracks, motionDurationSec } : {}),
  };
};

const captionStyleFor = (
  clip: {
    style: {
      fontFamily: string;
      fontSizePx: number;
      color: string;
      backgroundColor?: string;
      outlineColor?: string;
      outlineWidthPx: number;
      fontWeight: number;
      shadowColor?: string;
      shadowBlurPx: number;
      trackingEm?: number;
    };
    transform: { position: { x: number; y: number } };
    highlightColor?: string;
  },
  canvasHeight: number,
): CaptionStyleOverride => ({
  textColor: clip.style.color,
  highlightColor:
    'highlightMode' in clip && clip.highlightMode !== 'none'
      ? (clip.highlightColor ?? DEFAULT_CAPTION_STYLE.highlightColor)
      : clip.style.color,
  outlineColor: clip.style.outlineColor ?? '#000000',
  fontFamily: clip.style.fontFamily,
  fontWeight: clip.style.fontWeight,
  fontSizeFrac: clip.style.fontSizePx / canvasHeight,
  outlineWidthFrac:
    clip.style.fontSizePx > 0 ? clip.style.outlineWidthPx / clip.style.fontSizePx : 0,
  ...(clip.style.trackingEm ? { trackingEm: clip.style.trackingEm } : {}),
  position: {
    xFrac: clip.transform.position.x,
    yFrac: clip.transform.position.y,
  },
  ...(clip.style.backgroundColor
    ? { backgroundColor: clip.style.backgroundColor, backgroundOpacity: 1 }
    : {}),
  ...(clip.style.shadowColor && clip.style.shadowBlurPx > 0 && clip.style.fontSizePx > 0
    ? {
        shadow: {
          color: clip.style.shadowColor,
          blurFrac: clip.style.shadowBlurPx / clip.style.fontSizePx,
          offsetYFrac: TEXT_SHADOW_OFFSET_FRAC,
        },
      }
    : {}),
});

/** A drop shadow falls a little below the glyphs, as a fraction of the font size. */
const TEXT_SHADOW_OFFSET_FRAC = 0.06;

/**
 * A text clip as the caption cue the compositor draws: its look, its entrance and exit, and
 * its transform and keyframes, which move the whole line as they move a video clip. The one
 * mapping — the export plan and the workspace stage both draw text through it.
 */
export function textCueFor(
  clip: EditorTextClip,
  canvasHeight: number,
  project?: EditorProjectV2,
): CaptionCue {
  const endSec = clip.timelineStartSec + clip.durationSec;
  return {
    id: clip.id,
    startSec: clip.timelineStartSec,
    endSec,
    words: wordsForCaptionText(clip.text, clip.timelineStartSec, endSec),
    ...(clip.textAnimationClock ? { animationClock: clip.textAnimationClock } : {}),
    style: {
      ...captionStyleFor(clip, canvasHeight),
      animation: captionAnimationFromEditorId(clip.animationIn),
      exitAnimation: captionAnimationFromEditorId(clip.animationOut),
    },
    motion: textMotionFor(clip, canvasHeight, project),
  };
}

/** Clip-relative speech words and motion, shared by the native stage and burn-in. */
export function captionCueFor(
  clip: EditorCaptionClip,
  canvasHeight: number,
  project?: EditorProjectV2,
): CaptionCue {
  const endSec = clip.timelineStartSec + clip.durationSec;
  return {
    id: clip.id,
    startSec: clip.timelineStartSec,
    endSec,
    words: clip.words.length
      ? clip.words.map((word) => ({
          text: word.text,
          startSec: clip.timelineStartSec + word.startSec,
          endSec: clip.timelineStartSec + word.endSec,
          ...(word.emphasis ? { emphasis: true } : {}),
        }))
      : wordsForCaptionText(clip.text, clip.timelineStartSec, endSec),
    style: captionStyleFor(clip, canvasHeight),
    motion: textMotionFor(clip, canvasHeight, project),
  };
}

async function signedUrlsFor(
  brandId: string,
  inputs: Array<{ storage?: { bucket: string; path: string } }>,
): Promise<Map<string, string>> {
  const coordinates = [
    ...new Map(
      inputs.flatMap((input) =>
        input.storage
          ? [[signKey(input.storage.bucket, input.storage.path), input.storage] as const]
          : [],
      ),
    ).values(),
  ];
  const signed = new Map<string, string>();
  for (let index = 0; index < coordinates.length; index += CANVAS_MEDIA_SIGN_MAX_ITEMS) {
    const response = await request<CanvasMediaSignResponse>({
      path: CANVAS_MEDIA_SIGN_ROUTE,
      method: 'POST',
      body: {
        brandProfileId: brandId,
        items: coordinates.slice(index, index + CANVAS_MEDIA_SIGN_MAX_ITEMS),
      },
    });
    for (const item of response.items) signed.set(signKey(item.bucket, item.path), item.signedUrl);
  }
  return signed;
}

/**
 * The browser compositor currently has one explicit, deterministic master
 * profile. Reject every setting it cannot actually guarantee instead of
 * silently producing an MP4/H.264/AAC file for a different requested preset.
 */
export function assertSupportedTimelineEditorExport(project: EditorProjectV2): void {
  const settings = project.exportSettings;
  const unsupported: string[] = [];
  const frameRate = settings.frameRate.numerator / settings.frameRate.denominator;
  const projectFrameRate = project.frameRate.numerator / project.frameRate.denominator;

  if (settings.width % 2 !== 0 || settings.height % 2 !== 0) {
    unsupported.push('width and height must be even');
  }
  if (Math.abs(frameRate - 30) > Number.EPSILON) unsupported.push('frameRate must be 30 fps');
  if (Math.abs(projectFrameRate - frameRate) > Number.EPSILON) {
    unsupported.push('project and export frameRate must match');
  }
  if (settings.format !== 'mp4') unsupported.push('format must be mp4');
  if (settings.videoCodec !== 'h264') unsupported.push('videoCodec must be h264');
  if (settings.audioCodec !== 'aac') unsupported.push('audioCodec must be aac');
  if (settings.sampleRateHz !== 48_000) unsupported.push('sampleRateHz must be 48000');
  if (project.sampleRateHz !== settings.sampleRateHz) {
    unsupported.push('project and export sampleRateHz must match');
  }
  if (settings.colorSpace !== 'rec709') unsupported.push('colorSpace must be rec709');
  if (settings.alpha) unsupported.push('alpha must be false');
  if (settings.captionMode === 'sidecar') unsupported.push('sidecar captions are not supported');

  if (unsupported.length > 0) {
    throw new Error(`Unsupported Video Editor export settings: ${unsupported.join('; ')}.`);
  }
}

const renderedVideoTracks = (project: EditorProjectV2) =>
  project.tracks
    .filter(isVideoTrack)
    .filter((track) => track.enabled)
    .sort((left, right) => left.order - right.order);

/**
 * The main track's segments, once every transition on it is one the export can draw: between
 * two neighbouring clips, and no longer than the picture each of them has to give.
 */
function renderablePrimarySegments(project: EditorProjectV2): PrimarySegment[] {
  if (project.durationSec <= 0) throw new Error('The timeline is empty.');
  const videoTracks = renderedVideoTracks(project);
  const segments = primarySegments(project);
  const clips = segments.flatMap((segment) => (segment.kind === 'clip' ? [segment] : []));
  const previousOf = new Map(
    clips.map((segment, index) => [segment.clip.id, clips[index - 1]?.clip.id] as const),
  );
  for (const transition of project.transitions) {
    if (!videoTracks.some((track) => track.id === transition.trackId)) continue;
    if (transition.trackId !== videoTracks[0].id)
      throw new Error(
        `Transition "${transition.id}" is on a track above the main video track; only the main track can render transitions.`,
      );
    if (previousOf.get(transition.toClipId) !== transition.fromClipId)
      throw new Error(
        `Transition "${transition.id}" joins "${transition.fromClipId}" and "${transition.toClipId}", which are not neighbours on the main track.`,
      );
  }
  for (const [index, { clip, overlapSec }] of clips.entries()) {
    const overlapOutSec = clips[index + 1]?.overlapSec ?? 0;
    if (overlapSec + overlapOutSec > clip.durationSec + PRIMARY_SEGMENT_TOLERANCE_SEC)
      throw new Error(
        `Clip "${clip.id}" is ${clip.durationSec}s long, shorter than its transitions (${overlapSec}s in, ${overlapOutSec}s out).`,
      );
  }
  return segments;
}

/** Effect types a project can store that no part of the renderer draws or plays. */
const UNRENDERED_EFFECT_TYPES = new Set(['stabilize', 'beauty', 'audio_filter', 'audio_cleanup']);
const isUnrenderedEffect = (effect: EditorClipEffect): boolean =>
  effect.enabled &&
  (UNRENDERED_EFFECT_TYPES.has(effect.effectType) ||
    (effect.effectType === 'custom' && !Object.hasOwn(LOOK_EFFECTS, effect.effectId)));

/** Refuses what the lanes would otherwise export without: a silent drop changes the edit. */
function assertRenderableLanes(project: EditorProjectV2): void {
  const assertTracks = (tracks: ProjectTrack[], mainTrackId?: string, nestedId?: string) => {
    for (const track of tracks) {
      // Muting hides every lane but these two: a muted video track keeps its picture.
      const hidden = track.muted && track.kind !== 'video' && track.kind !== 'nested_sequence';
      if (!track.enabled || hidden) continue;
      if (track.kind === 'effect' && track.clips.some((clip) => clip.enabled))
        throw new Error(
          nestedId
            ? `Nested sequence "${nestedId}": effect tracks are not supported yet.`
            : `Effect track "${track.id}": effect tracks are not supported yet.`,
        );
      for (const clip of track.clips) {
        if (!clip.enabled) continue;
        // Only the main video track has a source clock; a reversed or ramped clip anywhere else
        // would silently export at plain speed, which is worse than saying so.
        if (clip.kind === 'video' && track.id !== mainTrackId && editorClipIsRetimed(clip))
          throw new Error(
            `Clip "${clip.id}" is reversed or speed-ramped on a track above the main video track; only the main track can render that.`,
          );
        if (clip.kind === 'audio' && !clip.muted && !nestedId && editorClipIsRetimed(clip))
          throw new Error(
            `Audio clip "${clip.id}" is reversed or speed-ramped; only main-track video clips can render that.`,
          );
        const dropped = 'effects' in clip ? clip.effects.filter(isUnrenderedEffect) : [];
        if (dropped.length > 0)
          throw new Error(
            `Clip "${clip.id}" has effects this export cannot render: ${dropped.map((effect) => effect.effectId).join(', ')}.`,
          );
      }
    }
  };
  assertTracks(project.tracks, renderedVideoTracks(project)[0]?.id);
  for (const track of project.tracks) {
    if (track.kind !== 'nested_sequence' || !track.enabled) continue;
    for (const instance of track.clips) {
      if (!instance.enabled) continue;
      const nested = resolveNestedSequence(project, instance);
      if (!nested)
        throw new Error(`Nested instance "${instance.id}" has no available local sequence.`);
      if (nested.tracks.some((lane) => lane.kind === 'nested_sequence'))
        throw new Error(
          `Nested sequence "${nested.id}": another nested sequence is not supported.`,
        );
      if (nested.transitions.length)
        throw new Error(`Nested sequence "${nested.id}": child transitions are not supported yet.`);
      assertTracks(viewProjectForSequence(project, nested.id).tracks, undefined, nested.id);
    }
  }
}

/** One pixel of the authored canvas colour, which the compositor stretches over the frame. */
async function backgroundStill(color: string): Promise<Blob> {
  const canvas = new OffscreenCanvas(1, 1);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Timeline background canvas unavailable.');
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return canvas.convertToBlob({ type: 'image/png' });
}

export async function buildTimelineEditorRenderPlan(input: {
  project: EditorProjectV2;
  jobInputs: Array<{
    sourceId: string;
    sourceAssetId?: string;
    sourceRevision?: string;
    storage?: { bucket: string; path: string };
  }>;
  signedUrls: ReadonlyMap<string, string>;
  signal: AbortSignal;
}): Promise<RenderPlan> {
  assertSupportedTimelineEditorExport(input.project);
  // Everything the renderer cannot draw is refused here, before the first download.
  const segments = renderablePrimarySegments(input.project);
  assertRenderableLanes(input.project);
  const inputByClip = new Map(input.jobInputs.map((entry) => [entry.sourceId, entry]));
  const allTracks = [
    ...input.project.tracks,
    ...input.project.nestedSequences.flatMap((sequence) => sequence.tracks),
  ];
  const pinByClip = new Map(
    allTracks.flatMap((track) =>
      track.clips.flatMap((clip) =>
        'source' in clip && clip.source.sourceType === 'library_asset'
          ? [
              [
                clip.id,
                { assetId: clip.source.assetId, versionId: clip.source.renditionId },
              ] as const,
            ]
          : [],
      ),
    ),
  );
  // Keyed by stored file, not clip: a first cut of one interview is a dozen clips over the
  // same file, and one Blob per clip was a dozen downloads and a dozen copies in memory.
  const blobByFile = new Map<string, Promise<Blob>>();
  const blobFor = (clipId: string): Promise<Blob> => {
    const source = inputByClip.get(clipId);
    if (!source?.storage) throw new Error(`Render source for clip "${clipId}" is missing.`);
    const pin = pinByClip.get(clipId);
    if (
      pin &&
      (!pin.versionId ||
        source.sourceAssetId !== pin.assetId ||
        source.sourceRevision !== pin.versionId)
    ) {
      throw new Error(`Render source for clip "${clipId}" does not match its pinned version.`);
    }
    const file = signKey(source.storage.bucket, source.storage.path);
    const cached = blobByFile.get(file);
    if (cached) return cached;
    const url = input.signedUrls.get(file);
    if (!url) throw new Error(`Render source for clip "${clipId}" could not be signed.`);
    const result = fetch(url, { signal: input.signal }).then((response) => {
      if (!response.ok)
        throw new Error(`Could not download clip "${clipId}" (${response.status}).`);
      return response.blob();
    });
    blobByFile.set(file, result);
    return result;
  };

  // `muted` silences a video track; only `enabled` takes its picture away.
  const videoTracks = renderedVideoTracks(input.project);
  const primary = videoTracks[0];
  const incomingTransitionByClip = new Map(
    input.project.transitions
      .filter((transition) => transition.trackId === primary?.id)
      .map((transition) => [transition.toClipId, transition] as const),
  );
  const audibleTracks = new Set(editorAudioTracks(input.project).map((track) => track.id));
  let background: Promise<Blob> | undefined;
  // Every segment keeps its authored start: a gap (before, between or after the clips, or the
  // whole of an overlay-only edit) is a still of the canvas that lanes and captions run over.
  const items: TimelineWorkerItem[] = await Promise.all(
    segments.map(async (segment, index): Promise<TimelineWorkerItem> => {
      if (segment.kind === 'gap') {
        const next = segments[index + 1];
        background ??= backgroundStill(input.project.canvas.backgroundColor);
        return {
          itemId: next?.kind === 'clip' ? `canvas-background:${next.clip.id}` : 'canvas-background',
          kind: 'image',
          blob: await background,
          startSec: segment.startSec,
          durationSec: segment.durationSec,
          muteAudio: true,
        };
      }
      const { clip } = segment;
      return {
        itemId: clip.id,
        kind: 'video',
        blob: await blobFor(clip.id),
        startSec: segment.startSec,
        // The source span the clip reaches. A plain clip's is sourceInSec .. + duration * rate; a
        // reversed or speed-ramped one's is the lowest and highest second its curve touches.
        trimStartSec: editorClipSourceSpan(clip).startSec,
        trimEndSec: editorClipSourceSpan(clip).endSec,
        ...(clip.timeRemap?.length ? { timeRemap: clip.timeRemap } : {}),
        ...(clip.reverse && !clip.timeRemap?.length ? { reverse: true } : {}),
        durationSec: clip.durationSec,
        muteAudio: !clip.audioEnabled || !primary || !audibleTracks.has(primary.id),
        volume: clip.volume,
        audioFadeClock: clip.audioFadeClock,
        audioFadeInSec: clip.fadeInSec,
        audioFadeOutSec: clip.fadeOutSec,
        volumeKeyframes: volumeKeyframesOf(clip.keyframes),
        keyframeOffsetSec: clip.keyframeOffsetSec,
        effects: effectsFor(clip, input.project),
        transition: transitionFor(incomingTransitionByClip.get(clip.id)),
      };
    }),
  );

  const overlayClips = [
    ...input.project.tracks
      .filter(isOverlayTrack)
      .filter((track) => track.enabled && !track.muted)
      .flatMap((track) => track.clips),
    ...videoTracks
      .slice(1)
      .flatMap((track) => track.clips.map((clip) => ({ ...clip, mediaKind: 'video' as const }))),
  ];
  const overlayFor = async (
    clip: EditorOverlayClip | EditorVideoClip,
    space: EditorProjectV2,
  ): Promise<TimelineOverlayWorkerItem> => ({
    itemId: clip.id,
    kind: clip.kind === 'overlay' && clip.mediaKind === 'image' ? 'image' : 'video',
    blob: await blobFor(clip.id),
    startSec: clip.timelineStartSec,
    trimStartSec: clip.sourceInSec,
    ...(clip.kind === 'video' || clip.mediaKind === 'video'
      ? {
          trimEndSec:
            (clip.sourceInSec ?? 0) +
            clip.durationSec * (clip.kind === 'video' ? clip.playbackRate : 1),
        }
      : {}),
    durationSec: clip.durationSec,
    muteAudio: true,
    effects: effectsFor(clip, space),
  });
  const overlays = await Promise.all(
    overlayClips.filter((clip) => clip.enabled).map((clip) => overlayFor(clip, input.project)),
  );

  const audioTracks: TimelineAudioWorkerItem[] = await Promise.all(
    editorAudioTracks(input.project)
      .filter(isAudioTrack)
      .filter((track) => track.enabled && !track.muted)
      .flatMap((track) => track.clips)
      .filter((clip) => clip.enabled && !clip.muted)
      .map(async (clip) => {
        const volumeKeyframes = volumeKeyframesOf(clip.keyframes);
        return {
          itemId: clip.id,
          blob: await blobFor(clip.id),
          startSec: clip.timelineStartSec,
          trimStartSec: clip.sourceInSec,
          trimEndSec: clip.sourceInSec + clip.durationSec * clip.playbackRate,
          speed: clip.playbackRate,
          volume: clip.volume,
          audioFadeClock: clip.audioFadeClock,
          fadeInSec: clip.fadeInSec,
          fadeOutSec: clip.fadeOutSec,
          ...(volumeKeyframes.length > 0
            ? { volumeKeyframes, keyframeOffsetSec: clip.keyframeOffsetSec }
            : {}),
        };
      }),
  );

  audioTracks.push(
    ...(await Promise.all(
      nestedAudioClips(input.project).map(async (item) => {
        const clip = item.clock;
        return {
          itemId: item.id,
          blob: await blobFor(item.sourceClipId),
          startSec: item.outputStartSec,
          trimStartSec: item.sourceStartSec,
          trimEndSec: item.sourceEndSec,
          speed: item.playbackRate,
          volume: clip.volume,
          audioFadeClock: clip.audioFadeClock,
          fadeInSec: clip.fadeInSec,
          fadeOutSec: clip.fadeOutSec,
          volumeKeyframes: volumeKeyframesOf(clip.keyframes),
          keyframeOffsetSec: clip.keyframeOffsetSec,
          groupVolumeKeyframes: item.groupVolumeKeyframes,
          groupKeyframeOffsetSec: item.groupKeyframeOffsetSec,
        };
      }),
    )),
  );

  const captionCues: CaptionCue[] = [];
  if (input.project.exportSettings.captionMode === 'burn_in') {
    for (const track of input.project.tracks.filter(isCaptionTrack)) {
      if (!track.enabled || track.muted) continue;
      for (const clip of track.clips.filter((candidate) => candidate.enabled)) {
        captionCues.push(captionCueFor(clip, input.project.canvas.height, input.project));
      }
    }
  }
  for (const track of input.project.tracks.filter(isTextTrack)) {
    if (!track.enabled || track.muted) continue;
    for (const clip of track.clips.filter((candidate) => candidate.enabled)) {
      captionCues.push(textCueFor(clip, input.project.canvas.height, input.project));
    }
  }
  captionCues.sort((left, right) => left.startSec - right.startSec);
  const fontCues = [...captionCues];
  const groups: TimelineNestedRenderGroup[] = [];
  for (const track of input.project.tracks) {
    if (track.kind !== 'nested_sequence' || !track.enabled) continue;
    for (const instance of track.clips) {
      if (!instance.enabled) continue;
      const nested = resolveNestedSequence(input.project, instance);
      if (!nested) continue;
      const child = viewProjectForSequence(input.project, nested.id);
      const visible = child.tracks
        .filter((lane) => lane.enabled && (lane.kind === 'video' || !lane.muted))
        .toSorted((left, right) => left.order - right.order);
      const childOverlays = await Promise.all(
        visible
          .flatMap((lane) =>
            lane.kind === 'overlay' || lane.kind === 'video'
              ? lane.clips.filter((clip) => clip.enabled)
              : [],
          )
          .map((clip) => overlayFor(clip, child)),
      );
      const cues = visible
        .flatMap((lane) =>
          lane.kind === 'text'
            ? lane.clips
                .filter((clip) => clip.enabled)
                .map((clip) => textCueFor(clip, nested.canvas.height, child))
            : lane.kind === 'caption' && input.project.exportSettings.captionMode === 'burn_in'
              ? lane.clips
                  .filter((clip) => clip.enabled)
                  .map((clip) => captionCueFor(clip, nested.canvas.height, child))
              : [],
        )
        .sort((left, right) => left.startSec - right.startSec);
      fontCues.push(...cues);
      groups.push({
        itemId: instance.id,
        startSec: instance.timelineStartSec,
        durationSec: instance.durationSec,
        sourceInSec: instance.sourceInSec,
        playbackRate: instance.playbackRate,
        childDurationSec: nested.durationSec,
        width: nested.canvas.width,
        height: nested.canvas.height,
        effects: effectsFor(instance, input.project),
        overlays: childOverlays,
        captionCues: cues,
      });
    }
  }
  // The export draws text in the faces the preview does. Without their bytes the worker
  // (or Render's headless Chrome) falls back to whatever the platform has, and the type
  // metrics change between the browser and the server. A face that will not load fails
  // the export rather than silently burning in a substitute.
  const captionFonts = await loadCaptionFonts(
    fontCues.flatMap((cue) =>
      isRegistrableCaptionFont(cue.style?.fontFamily) ? [cue.style?.fontFamily ?? ''] : [],
    ),
  );
  return {
    backgroundColor: input.project.canvas.backgroundColor,
    items,
    overlays,
    groups,
    audioTracks,
    captionCues,
    captionStyle: DEFAULT_CAPTION_STYLE,
    captionFonts,
  };
}

export const executeTimelineEditorClientRender: ClientRenderExecutor = async (context) => {
  const spec = context.job.executionSpec;
  if (spec.kind !== 'timeline_editor') {
    throw new Error('The Video Editor executor received the wrong render job kind.');
  }
  await context.update({
    state: 'rendering',
    progress: 0,
    phase: context.text('renderPhaseRefreshingTimelineMedia'),
  });
  const signedUrls = await signedUrlsFor(context.job.brandId, context.job.inputs);
  const plan = await buildTimelineEditorRenderPlan({
    project: spec.project,
    jobInputs: context.job.inputs,
    signedUrls,
    signal: context.signal,
  });
  const rendered = await runTimelineInWorker({
    ...plan,
    videoBitrate: spec.project.exportSettings.videoBitrateKbps * 1_000,
    audioBitrate: spec.project.exportSettings.audioBitrateKbps * 1_000,
    frameRate:
      spec.project.exportSettings.frameRate.numerator /
      spec.project.exportSettings.frameRate.denominator,
    targetWidth: spec.project.exportSettings.width,
    targetHeight: spec.project.exportSettings.height,
    signal: context.signal,
    onProgress: ({ progress }) => {
      void context
        .update({ state: 'rendering', progress, phase: context.text('renderPhaseRenderingMaster') })
        .catch(() => undefined);
    },
  });
  try {
    await context.update({
      state: 'saving',
      progress: 1,
      phase: context.text('renderPhaseSavingMaster'),
    });
    const persisted = await persistTimelineRender({
      blob: rendered.blob,
      brandId: context.job.brandId,
      nodeId: spec.projectId,
    });
    return {
      resultAssetIds: [persisted.assetId],
      title: context.text('renderDoneVideoMasterTitle'),
      description: context.text('renderDoneVideoMaster'),
    };
  } finally {
    URL.revokeObjectURL(rendered.objectUrl);
  }
};
