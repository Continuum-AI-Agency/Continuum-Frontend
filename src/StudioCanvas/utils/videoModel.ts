// Video-generator model vocabulary and per-model handle gating. The canonical
// implementation lives in @continuum/contracts so the Backend MCP tool, the
// headless run worker, and this canvas all share one matrix. This module is a
// thin re-export kept so existing `./videoModel` imports continue to resolve.

export type {
  VideoGeneratorImageReferenceHandle,
  VideoGeneratorModel,
  VideoGeneratorModelGroup,
  VideoGeneratorNodeType,
  VideoGeneratorProvider,
  VideoGeneratorReferenceMode,
  VideoModelOption,
  VideoModelOptionGroup,
} from '@continuum/contracts';

/**
 * Veo is the only roster model with a sound switch (Vertex `generateAudio`). Omni renders its
 * own sound with no setting, and the Fal models take none. A node switched away from Veo drops
 * its choice, or a server run refuses "no sound" on Omni.
 */
export const videoModelHasSoundSwitch = (model: string): boolean => model.startsWith('veo-');

export {
  DEFAULT_VIDEO_GENERATOR_MODEL,
  getVideoGeneratorBackendModel,
  getVideoGeneratorImageLimit,
  getVideoGeneratorImageReferenceHandle,
  getVideoGeneratorProvider,
  getVideoGeneratorReferenceMode,
  getVideoGeneratorReferenceModes,
  getVideoGeneratorTargetHandles,
  isVideoGeneratorNodeType,
  resolveVideoGeneratorModel,
  resolveVideoGeneratorReferenceMode,
  supportsVideoGeneratorFrameInputs,
  supportsVideoGeneratorReferenceImages,
  supportsVideoGeneratorReferenceVideo,
  VIDEO_FRAME_HANDLES,
  VIDEO_GENERATOR_MODEL_GROUPS,
  VIDEO_GENERATOR_MODEL_LABELS,
  VIDEO_GENERATOR_MODELS,
  VIDEO_GENERATOR_PROVIDER_LABELS,
  VIDEO_GENERATOR_REFERENCE_MODE_LABELS,
  VIDEO_IMAGE_REFERENCE_HANDLES,
  VIDEO_MODEL_INFO,
  VIDEO_REFERENCE_VIDEO_HANDLE,
  videoModelOptionGroups,
  videoModelOptions,
} from '@continuum/contracts';
