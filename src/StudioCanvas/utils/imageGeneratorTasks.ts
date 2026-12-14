import {
  type ImageGeneratorModel,
  type ImageTask,
  imageSizesForModel,
  imageTaskSchema,
  isGptImageModel,
  isImageGeneratorModel,
  NANO_BANANA_3_CANVAS_MODEL,
  NANO_BANANA_3_MASK_INPUT,
  NANO_BANANA_3_MASK_MAX_SIZES,
  NANO_BANANA_3_UPSCALE_SIZES,
  VIDEO_IMAGE_REFERENCE_HANDLES,
  variationIndexFromHandle,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { NanoGenNodeData } from '../types';

export function imageGeneratorSizeOptions(model: ImageGeneratorModel, task?: ImageTask) {
  if (model === NANO_BANANA_3_CANVAS_MODEL) {
    if (task === 'upscale') return NANO_BANANA_3_UPSCALE_SIZES;
    if (task === 'mask_edit') return NANO_BANANA_3_MASK_MAX_SIZES;
  }
  return imageSizesForModel(model);
}

export function imageTaskTakesOneSource(task: ImageTask | undefined) {
  return task === 'upscale' || task === 'perception';
}

export const isImageReferenceInput = (handle?: string | null) =>
  VIDEO_IMAGE_REFERENCE_HANDLES.some((candidate) => candidate === handle);

export function imageGeneratorTaskPatch(
  nodeId: string,
  current: NanoGenNodeData,
  patch: Record<string, unknown>,
  edges: readonly Edge[],
):
  | { data: Record<string, unknown> }
  | {
      issue:
        | 'nb3_disconnect_mask'
        | 'nb3_disconnect_variations'
        | 'nb3_disconnect_references'
        | 'nb3_disconnect_prompts';
    } {
  if (!('model' in patch || 'task' in patch)) return { data: patch };

  const model = isImageGeneratorModel(patch.model) ? patch.model : current.model;
  const selectedTask = imageTaskSchema.safeParse(patch.task ?? current.task ?? 'generate');
  const task =
    model === NANO_BANANA_3_CANVAS_MODEL && selectedTask.success ? selectedTask.data : undefined;
  const incoming = edges.filter(({ target }) => target === nodeId);
  const transforming = task !== undefined && task !== 'generate';

  if (
    task !== 'mask_edit' &&
    incoming.some(({ targetHandle }) => targetHandle === NANO_BANANA_3_MASK_INPUT)
  )
    return { issue: 'nb3_disconnect_mask' };

  if (
    task === 'upscale' &&
    incoming.some(({ targetHandle }) => targetHandle === 'prompt' || targetHandle === 'negative')
  )
    return { issue: 'nb3_disconnect_prompts' };

  if (
    transforming &&
    edges.some(
      ({ source, sourceHandle }) => source === nodeId && variationIndexFromHandle(sourceHandle) > 0,
    )
  )
    return { issue: 'nb3_disconnect_variations' };

  if (
    imageTaskTakesOneSource(task) &&
    incoming.filter(({ targetHandle }) => isImageReferenceInput(targetHandle)).length > 1
  )
    return { issue: 'nb3_disconnect_references' };

  const data = { ...patch };
  if (model !== current.model || 'task' in patch) {
    // An absent task is the persisted default. A reset must survive JSON serialization.
    data.task = transforming ? task : undefined;
    data.perception =
      task === 'perception' ? (patch.perception ?? current.perception ?? 'depth') : undefined;
    data.maxReferenceImages =
      imageTaskTakesOneSource(task) ||
      isGptImageModel(model) ||
      model === 'flux-2-pro' ||
      model === 'flux-2-max'
        ? 1
        : undefined;
    if (transforming) data.variationCount = 1;
    if (task === 'upscale' || !task) {
      data.thinkingLevel = undefined;
      data.grounding = undefined;
      data.searchTypes = undefined;
      data.includeThoughts = undefined;
    }
    if (task === 'upscale' || task === 'mask_edit' || !task) {
      data.outputMimeType = undefined;
      data.mediaResolution = undefined;
    }
    if (!task || task === 'perception') data.background = undefined;
    if (task === 'perception' && current.outputMimeType === 'image/jpeg')
      data.outputMimeType = undefined;

    const sizes = imageGeneratorSizeOptions(model, task);
    if (transforming && !sizes.some((size) => size === (patch.imageSize ?? current.imageSize)))
      data.imageSize = sizes[0];
  }
  return { data };
}
