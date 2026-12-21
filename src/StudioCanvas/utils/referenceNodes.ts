import { createNodeData } from '@continuum/contracts';
import { v4 as uuidv4 } from 'uuid';
import {
  defaultElementUseIntent,
  type ElementCategory,
  elementReferenceTypeForUse,
} from '@/lib/ai-studio/elements';
import type { ElementDragPayload } from '@/lib/ai-studio/referenceDrop';
import type { CanvasDocument, StudioNode } from '../types';
import type { CreativeAssetDropSuccess } from './resolveCreativeAssetDrop';

// A drag, a palette pick and an inline mention must produce identical durable references.
export function elementReferenceNode(
  elementPayload: ElementDragPayload,
  position: StudioNode['position'],
): StudioNode {
  const { data, style } = createNodeData('element');
  const category = elementPayload.category as ElementCategory;
  const useIntent = defaultElementUseIntent(category);
  return {
    id: uuidv4(),
    type: 'element',
    position,
    data: {
      ...data,
      elementId: elementPayload.elementId,
      elementName: elementPayload.name,
      elementCategory: elementPayload.category,
      previewUrl: elementPayload.previewUrl,
      useIntent,
      referenceType: elementReferenceTypeForUse(category, useIntent),
    },
    style,
  } as StudioNode;
}
export function assetReferenceNode(
  resolved: CreativeAssetDropSuccess,
  position: StudioNode['position'],
): StudioNode {
  const assetNodeType = resolved.nodeType;
  let assetData = {};
  let style = { width: 192, height: 192 };

  // Library drops keep both the asset and exact version so downstream work is
  // reproducible instead of silently following a later Library head. A node that
  // draws a Library rendition (PSD preview, MKV proxy) says which one.
  const libraryRef = {
    fileName: resolved.fileName,
    assetId: resolved.assetId,
    assetVersionId: resolved.assetVersionId,
    sourcePath: resolved.sourcePath,
    bucket: resolved.bucket,
    sourceUrl: resolved.sourceUrl,
    ...(resolved.renditionRole ? { renditionRole: resolved.renditionRole } : {}),
  };
  if (assetNodeType === 'image') {
    assetData = { image: resolved.dataUrl, ...libraryRef };
  } else if (assetNodeType === 'video') {
    assetData = {
      video: resolved.dataUrl,
      ...libraryRef,
      // Present only when the library row recorded one; duration-dependent ops
      // fall back to probing the bytes when it is missing.
      durationMs: resolved.durationMs,
    };
  } else if (assetNodeType === 'audio') {
    assetData = { audio: resolved.dataUrl, ...libraryRef };
    style = { width: 192, height: 100 };
  } else if (assetNodeType === 'document') {
    // Storage coordinates + Library identity, so the entry re-signs on reload
    // (resignCanvasNodes) instead of living only as a data URL the save strips.
    const droppedDocument: CanvasDocument = {
      name: resolved.fileName || 'Document',
      content: resolved.dataUrl,
      type: resolved.mimeType === 'application/pdf' ? 'pdf' : 'txt',
      assetId: resolved.assetId,
      assetVersionId: resolved.assetVersionId,
      bucket: resolved.bucket,
      storagePath: resolved.sourcePath,
      sourceUrl: resolved.sourceUrl,
    };
    assetData = { documents: [droppedDocument] };
    style = { width: 200, height: 200 };
  }

  return {
    id: uuidv4(),
    type: assetNodeType,
    position,
    data: assetData as StudioNode['data'],
    style,
  } as StudioNode;
}
