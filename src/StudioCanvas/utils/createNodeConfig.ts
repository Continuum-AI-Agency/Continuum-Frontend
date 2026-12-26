import {
  type ActionId,
  createNodeData,
  type StudioNodeType,
  type VideoGeneratorModel,
} from '@continuum/contracts';
import { DEFAULT_VIDEO_GENERATOR_MODEL, getVideoGeneratorReferenceMode } from './videoModel';

// Pure on purpose: no block component is reachable from here, so the Add palette, the
// tests and the headless studio:geometry:bench all run the exact factory the canvas does.
export const createNodeConfig = (
  type: StudioNodeType,
  options?: { model?: VideoGeneratorModel; actionId?: ActionId },
): { data: Record<string, unknown>; style?: Record<string, number> } => {
  // One factory for the node defaults (@continuum/contracts) — the canvas, the
  // edge-drop menu and the agent write path must create the SAME node. It also sizes
  // the node to its aspect ratio, so a 1:1 generation is not born in a 16:9 box.
  if (type === 'nanoGen') {
    return createNodeData('nanoGen');
  }

  if (type === 'videoGen' || type === 'veoDirector' || type === 'veoFast') {
    const model =
      options?.model ??
      (type === 'veoDirector'
        ? 'veo-3.1'
        : type === 'veoFast'
          ? 'veo-3.1-fast'
          : DEFAULT_VIDEO_GENERATOR_MODEL);
    return createNodeData(type, {
      model,
      referenceMode: getVideoGeneratorReferenceMode(model),
    });
  }

  if (type === 'extendVideo') {
    return {
      data: { prompt: '' },
      style: { width: 360, height: 200 },
    };
  }

  if (type === 'timelineEditor') {
    return {
      data: {
        items: [],
        outputFormat: 'mp4',
        videoCodec: 'avc',
        audioCodec: 'aac',
        committed: false,
      },
      style: { width: 320, height: 260 },
    };
  }

  if (type === 'hyperframesAgent' || type === 'fastCut') {
    return createNodeData(type);
  }

  if (type === 'string') {
    return { data: { value: '' } };
  }

  if (
    type === 'plannerDraft' ||
    type === 'organicPublish' ||
    type === 'paidPublisher' ||
    type === 'apiRender'
  ) {
    return createNodeData(type);
  }

  if (type === 'note') {
    return {
      data: { content: '' },
      style: { width: 260, height: 160 },
    };
  }

  if (type === 'videoDecode') {
    return { data: { value: '' }, style: { width: 360, height: 320 } };
  }

  if (type === 'frameExtract') {
    return createNodeData('frameExtract');
  }

  // An action is born with NO op unless one is asked for: contracts gives an
  // `actionId: null` node no handles and refuses every connection, which is the honest
  // state for "you have not chosen what this does yet". Every palette row IS an op, so it
  // passes one — and the node arrives with that op's handles. Its `config` stays `{}`:
  // `parseActionConfig` merges the op's schema defaults over what is stored, so the
  // defaults live in one place instead of being copied into every new node.
  if (type === 'action') {
    return createNodeData('action', options?.actionId ? { actionId: options.actionId } : {});
  }

  if (
    type === 'router' ||
    type === 'element' ||
    type === 'designRef' ||
    type === 'batch' ||
    type === 'layerEditor' ||
    type === 'unsplashSearch' ||
    type === 'instagramPull' ||
    type === 'pipeline' ||
    type === 'direction' ||
    type === 'lipSync' ||
    type === 'sequence'
  ) {
    return createNodeData(type);
  }

  if (type === 'omniGen') {
    return createNodeData('omniGen');
  }

  if (type === 'image') {
    return {
      data: { image: undefined, aspectRatio: '1:1' },
      style: { width: 192, height: 192 },
    };
  }

  if (type === 'audio') {
    return {
      data: { audio: undefined },
      style: { width: 192, height: 100 },
    };
  }

  if (type === 'document') {
    return {
      data: { documents: [] },
      style: { width: 200, height: 200 },
    };
  }

  return {
    data: { video: undefined },
    style: { width: 192, height: 192 },
  };
};
