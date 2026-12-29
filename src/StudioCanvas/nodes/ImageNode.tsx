import {
  classifyLibraryFile,
  IMAGE_REFORMAT_ASPECT_RATIOS,
  IMAGE_REFORMAT_PRESETS,
  type ImageReformatCompletedData,
  needsConvertedStill,
} from '@continuum/contracts';
import {
  type NodeProps,
  NodeResizer,
  Position,
  type Node as ReactFlowNode,
  useNodeConnections,
} from '@xyflow/react';
import { useLocale as useDropLocale, useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import {
  ImageMarkupDialog,
  type ImageMarkupSaveResult,
} from '@/components/ai-studio/markup/ImageMarkupDialog';
import {
  ArrowUpFromLine,
  Copy,
  Crop,
  Expand,
  Image as ImageIcon,
  RotateCw,
  Scaling,
  Spinner,
  SquarePen,
  Trash2,
  Unlink,
  X,
} from '@/components/icons';
import {
  QuickReformatMenu,
  useQuickReformat,
} from '@/components/library/reformat/QuickReformatMenu';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/ToastProvider';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useUiErrorMessage } from '@/i18n/errors';
import { CREATIVE_ASSET_DRAG_TYPE } from '@/lib/creative-assets/drag';
import { cn } from '@/lib/utils';
import { useNodeSelection } from '../contexts/PresenceContext';
import { useNodeHasEdges } from '../stores/studioSelectors';
import { useStudioStore } from '../stores/useStudioStore';
import type { ImageNodeData, ImageReferenceType, StudioNode } from '../types';
import { simplifyAspectRatio, snapNodeDimensionsToAspectRatio } from '../utils/aspectRatioSizing';
import { parseDataUrl } from '../utils/dataUrl';
import { readNodeAssetRef } from '../utils/nodeAssetRef';
import { resolveCollisions } from '../utils/nodeCollisions';
import { resolveCanvasDropBase64 } from '../utils/resolveCanvasDropBase64';
import { resolveCreativeAssetDrop } from '../utils/resolveCreativeAssetDrop';
import { stageAndUploadReferenceFile, uploadReferenceFile } from '../utils/uploadReferenceFile';
import { NodeDownloadButton } from './NodeDownloadButton';
import { PortHandle } from './PortHandle';
import { ReferenceCaption } from './ReferenceCaption';
import { VideoEditMenuItem } from './timeline/VideoEditMenuItem';

const RF_DRAG_MIME = 'application/reactflow-node-data';
const TEXT_MIME = 'text/plain';

// One label map for both reference-type pickers — the toolbar Select trigger and the
// right-click menu must say the same thing (D-06: the trigger painted the raw value).
const REFERENCE_TYPE_LABELS: Readonly<Record<string, string>> = {
  default: 'Default',
  product: 'Product',
  color: 'Color/Theme',
  person: 'Person',
};

type Placed = {
  /** When the user chose it: a slower, older choice never replaces a newer one. */
  order: number;
  /** A phone photo that has no still yet, kept so Retry needs no second pick. */
  photo?: File;
  converting?: boolean;
};

// What was last put on each node: kept outside the component so a node that scrolls out of view
// and back still knows its photo.
const placedByNode = new Map<string, Placed>();
let lastOrder = 0;
const nextOrder = () => ++lastOrder;

/** Puts a choice on its node, or answers null when the node already has a newer one. */
function place(nodeId: string, order: number, photo?: File): Placed | null {
  if ((placedByNode.get(nodeId)?.order ?? 0) > order) return null;
  const placed: Placed = { order, photo };
  placedByNode.set(nodeId, placed);
  return placed;
}

// A deleted node, or one whose canvas closed, lets go of its photo. The rest of the entry stays:
// an undo can bring the node back while the upload still runs.
useStudioStore.subscribe((state, previous) => {
  if (state.nodes === previous.nodes) return;
  for (const [nodeId, placed] of placedByNode) {
    if (!placed.photo) continue;
    const isNode = (node: StudioNode) => node.id === nodeId;
    if (previous.nodes.some(isNode) && !state.nodes.some(isNode)) placed.photo = undefined;
  }
});

const EMPTY_REFERENCE: Partial<ImageNodeData> = {
  image: undefined,
  originalImage: undefined,
  markupLayer: undefined,
  hasMarkup: false,
  assetId: undefined,
  assetVersionId: undefined,
  sourcePath: undefined,
  bucket: undefined,
  sourceUrl: undefined,
  renditionRole: undefined,
  referenceStatus: undefined,
  referenceError: undefined,
};

/** By type, or by extension: browsers name no type for many phone photos. */
function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  const format = classifyLibraryFile({ fileName: file.name, mimeType: file.type });
  return format.accepted && format.originalKind === 'image';
}

export function ImageNode({ id, data, selected }: NodeProps<ReactFlowNode<ImageNodeData>>) {
  const dropUiLocale = useDropLocale();

  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const updateNode = useStudioStore((state) => state.updateNode);
  const triggerSave = useStudioStore((state) => state.triggerSave);
  const duplicateNode = useStudioStore((state) => state.duplicateNode);
  const deleteNode = useStudioStore((state) => state.deleteNode);
  const detachNodeConnections = useStudioStore((state) => state.detachNodeConnections);
  const hasEdges = useNodeHasEdges(id);
  const brandId = useStudioStore((state) => state.brandId);
  const [preview, setPreview] = useState<string | undefined>(data.image);
  const [refType, setRefType] = useState<string>(data.referenceType || 'default');
  const [markupOpen, setMarkupOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { show } = useToast();
  const { isSelectedByOther, selectingUser } = useNodeSelection(id);

  const handleRefTypeChange = useCallback(
    (value: string) => {
      setRefType(value);
      updateNodeData(id, { referenceType: value as ImageReferenceType });
      triggerSave();
    },
    [id, updateNodeData, triggerSave],
  );

  const imageConnections = useNodeConnections({
    id,
    handleType: 'source',
    handleId: 'image',
  }).length;

  const snapNodeToAspectRatio = useCallback(
    (value: string) => {
      updateNode(id, (node) => {
        const nextDimensions = snapNodeDimensionsToAspectRatio({
          aspectRatio: value,
          currentWidth: node.style?.width ?? node.width ?? node.measured?.width,
          currentHeight: node.style?.height ?? node.height ?? node.measured?.height,
          minWidth: 200,
          minHeight: 200,
          fallbackWidth: 200,
        });

        return {
          ...node,
          data: {
            ...(node.data as ImageNodeData),
            aspectRatio: value,
          },
          style: {
            ...(node.style ?? {}),
            width: nextDimensions.width,
            height: nextDimensions.height,
          },
        };
      });
    },
    [id, updateNode],
  );

  const detectAspectRatioFromImage = useCallback(
    (src: string) =>
      new Promise<string | null>((resolve) => {
        if (typeof Image === 'undefined') {
          resolve(null);
          return;
        }

        const imageElement = new Image();
        imageElement.onload = () => {
          const width = imageElement.naturalWidth;
          const height = imageElement.naturalHeight;
          if (width > 0 && height > 0) {
            resolve(simplifyAspectRatio(width, height));
            return;
          }
          resolve(null);
        };
        imageElement.onerror = () => resolve(null);
        imageElement.src = src;
      }),
    [],
  );

  const applyPreviewImage = useCallback(
    (opts: {
      order: number;
      src: string;
      fileName?: string;
      assetId?: string;
      assetVersionId?: string;
      sourcePath?: string;
      bucket?: string;
      sourceUrl?: string;
    }) => {
      if (!place(id, opts.order)) return;
      setPreview(opts.src);
      updateNodeData(id, {
        ...EMPTY_REFERENCE,
        image: opts.src,
        originalImage: opts.src,
        fileName: opts.fileName,
        assetId: opts.assetId,
        assetVersionId: opts.assetVersionId,
        sourcePath: opts.sourcePath,
        bucket: opts.bucket,
        sourceUrl: opts.sourceUrl,
      });
      triggerSave();
    },
    [id, triggerSave, updateNodeData],
  );

  const handleMarkupSave = useCallback(
    (result: ImageMarkupSaveResult) => {
      const markupLayerDataUrl = `data:${result.markupLayer.mime};base64,${result.markupLayer.base64}`;
      updateNodeData(id, {
        markupLayer: markupLayerDataUrl,
        hasMarkup: true,
      });
      setMarkupOpen(false);
      triggerSave();
      show({ title: translateUi('markup_saved_854648a0'), variant: 'success' });
    },
    [id, updateNodeData, triggerSave, show, translateUi],
  );

  const handleResetToOriginal = useCallback(() => {
    const original = data.originalImage ?? data.image;
    if (!original) return;
    setPreview(original);
    updateNodeData(id, {
      image: original,
      markupLayer: undefined,
      hasMarkup: false,
    });
    triggerSave();
    show({ title: translateUi('reset_to_original_7b591d09'), variant: 'success' });
  }, [data.originalImage, data.image, id, updateNodeData, triggerSave, show, translateUi]);

  const handleClearReference = useCallback(() => {
    place(id, nextOrder());
    setPreview(undefined);
    updateNodeData(id, { ...EMPTY_REFERENCE, fileName: undefined, aspectRatio: '1:1' });
    snapNodeToAspectRatio('1:1');
    triggerSave();
  }, [id, snapNodeToAspectRatio, triggerSave, updateNodeData]);

  useEffect(() => {
    if (data.image !== preview) {
      setPreview(data.image);
    }
  }, [data.image, preview]);

  useEffect(() => {
    if (!preview) return;

    let cancelled = false;
    void detectAspectRatioFromImage(preview).then((detectedAspectRatio) => {
      if (!detectedAspectRatio || cancelled || data.aspectRatio === detectedAspectRatio) {
        return;
      }
      snapNodeToAspectRatio(detectedAspectRatio);
      triggerSave();
    });

    return () => {
      cancelled = true;
    };
  }, [data.aspectRatio, detectAspectRatioFromImage, preview, snapNodeToAspectRatio, triggerSave]);

  // An upload writes to the node only while its picture is still the one there.
  const uploadDepsFor = useCallback(
    (placed: Placed) => {
      const isCurrent = () => placedByNode.get(id) === placed;
      return {
        updateNodeData: (nodeId: string, patch: Partial<StudioNode['data']>) => {
          if (isCurrent()) updateNodeData(nodeId, patch);
        },
        triggerSave: () => {
          if (isCurrent()) triggerSave();
        },
      };
    },
    [id, triggerSave, updateNodeData],
  );

  // Upload the local file to durable storage and swap the node to its signed URL
  // (processing -> ready/error badge). The base64 preview set by applyPreviewImage
  // remains the emergency fallback if the upload fails.
  const uploadLocalReference = useCallback(
    (
      file: File,
      placed: Placed,
      previewData?: {
        image: string;
        originalImage: string;
        markupLayer?: undefined;
        hasMarkup: false;
        fileName: string;
        assetId?: undefined;
        assetVersionId?: undefined;
        sourcePath?: undefined;
        bucket?: undefined;
        sourceUrl?: undefined;
      },
    ) => {
      if (!brandId) {
        if (previewData) updateNodeData(id, previewData);
        return;
      }
      const deps = uploadDepsFor(placed);
      if (previewData) {
        void stageAndUploadReferenceFile(
          { nodeId: id, file, brandId, field: 'image', previewData },
          deps,
        );
        return;
      }
      void uploadReferenceFile({ nodeId: id, file, brandId, field: 'image' }, deps);
    },
    [brandId, id, updateNodeData, uploadDepsFor],
  );

  // A phone photo is never drawn from its own bytes: the node waits, empty, for the stored still.
  const uploadPhoto = useCallback(
    (file: File) => {
      const placed = place(id, nextOrder(), file);
      if (!placed) return;
      updateNodeData(id, { ...EMPTY_REFERENCE, fileName: file.name });
      if (!brandId) {
        updateNodeData(id, { referenceStatus: 'error' });
        return;
      }
      placed.converting = true;
      void uploadReferenceFile(
        { nodeId: id, file, brandId, field: 'image' },
        uploadDepsFor(placed),
      ).then((stored) => {
        placed.converting = false;
        if (stored) placed.photo = undefined;
      });
    },
    [brandId, id, updateNodeData, uploadDepsFor],
  );

  const fileToDataUrl = useCallback(
    (file: File) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      }),
    [],
  );

  const stageLocalFile = useCallback(
    async (file: File) => {
      if (!isImageFile(file)) {
        show({
          title: translateUi('unsupported_asset_add38b25'),
          description: translateUi('only_image_files_can_be_dropped_her_70cf11e3'),
          variant: 'warning',
        });
        return;
      }
      if (needsConvertedStill({ fileName: file.name, mimeType: file.type })) {
        uploadPhoto(file);
        return;
      }
      const order = nextOrder();
      try {
        const result = await fileToDataUrl(file);
        const placed = place(id, order);
        if (!placed) return;
        setPreview(result);
        uploadLocalReference(file, placed, {
          image: result,
          originalImage: result,
          markupLayer: undefined,
          hasMarkup: false,
          fileName: file.name,
          assetId: undefined,
          assetVersionId: undefined,
          sourcePath: undefined,
          bucket: undefined,
          sourceUrl: undefined,
        });
      } catch (error) {
        show({
          title: translateUi('drop_failed_abc2b996'),
          description: uiErrorText(error),
          variant: 'error',
        });
      }
    },
    [fileToDataUrl, id, show, translateUi, uiErrorText, uploadLocalReference, uploadPhoto],
  );

  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) void stageLocalFile(file);
    },
    [stageLocalFile],
  );

  // Retry a failed upload from the retained local preview (the base64 the node
  // kept on failure). If no local bytes remain (e.g. after a reload), reopen the
  // file picker instead.
  const handleRetryUpload = useCallback(async () => {
    const photo = placedByNode.get(id)?.photo;
    if (photo) {
      uploadPhoto(photo);
      return;
    }
    const src = data.image;
    if (!src || !src.startsWith('data:')) {
      fileInputRef.current?.click();
      return;
    }
    const order = nextOrder();
    try {
      const blob = await (await fetch(src)).blob();
      const file = new File([blob], data.fileName || 'upload', {
        type: blob.type || 'application/octet-stream',
      });
      const placed = place(id, order);
      if (placed) uploadLocalReference(file, placed);
    } catch {
      fileInputRef.current?.click();
    }
  }, [data.image, data.fileName, id, uploadLocalReference, uploadPhoto]);

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDrop = useCallback(
    async (event: React.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();

      const file = event.dataTransfer.files?.[0];
      if (file) {
        await stageLocalFile(file);
        return;
      }

      const rawPayload =
        event.dataTransfer.getData(CREATIVE_ASSET_DRAG_TYPE) ||
        event.dataTransfer.getData(RF_DRAG_MIME) ||
        event.dataTransfer.getData(TEXT_MIME);

      if (!rawPayload) return;

      const order = nextOrder();
      const resolved = await resolveCreativeAssetDrop(
        rawPayload,
        resolveCanvasDropBase64,
        undefined,
        { t: translateUi, locale: dropUiLocale, errorText: uiErrorText },
      );
      if (resolved.status === 'error') {
        show({
          title: resolved.title,
          description: resolved.description,
          variant: resolved.variant ?? 'error',
        });
        return;
      }

      if (resolved.nodeType !== 'image') {
        show({
          title: translateUi('unsupported_asset_add38b25'),
          description: translateUi('only_image_assets_can_be_dropped_he_81e80f01'),
          variant: 'warning',
        });
        return;
      }

      applyPreviewImage({
        order,
        src: resolved.dataUrl,
        fileName: resolved.fileName,
        assetId: resolved.assetId,
        assetVersionId: resolved.assetVersionId,
        sourcePath: resolved.sourcePath,
        bucket: resolved.bucket,
        sourceUrl: resolved.sourceUrl,
      });
    },
    [applyPreviewImage, stageLocalFile, show, translateUi, uiErrorText, dropUiLocale],
  );

  const addReformattedNode = useCallback(
    (result: ImageReformatCompletedData) => {
      const store = useStudioStore.getState();
      const sourceNode = store.getNodeById(id);
      if (!sourceNode) return;
      const dimensions = snapNodeDimensionsToAspectRatio({
        aspectRatio: result.aspectRatio,
        currentWidth: 260,
        currentHeight: 260,
        minWidth: 200,
        minHeight: 200,
        fallbackWidth: 260,
      });
      const derivedNode: StudioNode = {
        id: `image-reformat-${result.assetId}`,
        type: 'image',
        position: {
          x: sourceNode.position.x + (sourceNode.measured?.width ?? sourceNode.width ?? 260) + 40,
          y: sourceNode.position.y,
        },
        style: { width: dimensions.width, height: dimensions.height },
        data: {
          label: result.fileName,
          image: result.signedUrl,
          originalImage: result.signedUrl,
          fileName: result.fileName,
          assetId: result.assetId,
          // Both halves. A derived node holding only an asset id cannot be wired into an
          // API Render, and the reformat response already carries the exact version.
          assetVersionId: result.versionId,
          sourcePath: result.storagePath,
          bucket: result.bucket,
          sourceUrl: result.signedUrl,
          aspectRatio: result.aspectRatio,
          referenceStatus: 'ready',
        },
      };
      store.setNodes(
        resolveCollisions([...store.nodes, derivedNode], {
          movedIds: new Set([derivedNode.id]),
        }) as StudioNode[],
      );
      store.triggerSave();
      show({
        title: translateUi('value0_copy_added_562d8295', { value0: String(result.aspectRatio) }),
        variant: 'success',
      });
    },
    [id, show, translateUi],
  );
  // Not `data.assetId`: a node seeded by "Open in Canvas" carries its Library pointer
  // under `libraryAssetId`, and reading only one key greyed this out on an asset that
  // was already in the Library.
  const libraryAssetId = readNodeAssetRef(data)?.assetId;
  const quickReformat = useQuickReformat({
    brandId,
    asset:
      preview && libraryAssetId
        ? {
            id: libraryAssetId,
            kind: 'image',
            signedUrl: data.sourceUrl ?? preview,
          }
        : null,
    onCompleted: addReformattedNode,
  });

  // A photo left converting when the canvas was closed has no upload behind it any more.
  const unshownPhoto = !preview && needsConvertedStill({ fileName: data.fileName ?? '' });
  const photoConverting =
    unshownPhoto && data.referenceStatus === 'processing' && placedByNode.get(id)?.converting;
  const photoFailed = unshownPhoto && Boolean(data.referenceStatus) && !photoConverting;

  return (
    <TooltipProvider>
      <ContextMenu>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the node body is a
              drag-and-drop target for reference media; the same media is settable from
              the keyboard through the file input below. */}
        <ContextMenuTrigger
          render={
            // biome-ignore lint/a11y/noStaticElementInteractions: hover-only affordance on a canvas node wrapper; the node controls carry the real semantics
            <div
              data-tour-id={data.isTourSeed ? 'studio-node-reference-image' : undefined}
              className={cn(
                'relative group w-full h-full min-w-[200px] min-h-[200px] rounded-xl transition-shadow',
                isSelectedByOther && 'selected-by-other',
              )}
              style={{ '--other-user-color': selectingUser?.color } as React.CSSProperties}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            >
              <NodeResizer
                minWidth={200}
                minHeight={200}
                keepAspectRatio
                isVisible={selected}
                lineClassName="border-brand-primary/60"
                handleClassName="h-3 w-3 bg-brand-primary border-2 border-background rounded-full"
              />
              <ReferenceCaption
                fileName={data.fileName}
                referenceStatus={photoFailed ? 'error' : data.referenceStatus}
                hasMarkup={data.hasMarkup}
                attribution={preview ? data.attribution : undefined}
                onRetry={handleRetryUpload}
              />
              <CanvasNode
                handles={{ target: false, source: false }}
                selected={selected}
                className="relative h-full w-full min-w-0 overflow-hidden border-border/60 bg-background p-0 shadow-sm transition-shadow hover:shadow-md"
              >
                <NodeContent className="relative flex-1 min-h-0 p-0 bg-muted/30 group/preview">
                  {/* biome-ignore lint/a11y/noStaticElementInteractions: mousedown is swallowed
                      only so React Flow does not start dragging the node when the buttons inside
                      are pressed; the buttons carry the interactivity. */}
                  <div
                    className="absolute right-2 top-2 z-20 flex items-center gap-1 opacity-0 transition-opacity group-hover/preview:opacity-100 focus-within:opacity-100"
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      className="h-6 w-6 nodrag border border-border/60 bg-background/90 text-muted-foreground"
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                      title={
                        preview
                          ? translateUi('replace_image_fcedcb5e')
                          : translateUi('upload_image_ffe4df6c')
                      }
                      aria-label={
                        preview
                          ? translateUi('replace_image_fcedcb5e')
                          : translateUi('upload_image_ffe4df6c')
                      }
                    >
                      <ArrowUpFromLine className="h-3 w-3" />
                    </Button>
                    <NodeDownloadButton
                      nodeType="image"
                      data={data}
                      baseName="canvas-image"
                      label={translateUi('download_image_3ac575dc')}
                      className="static h-6 w-6 opacity-100"
                    />
                    {preview && (
                      <QuickReformatMenu
                        asset={{
                          id: libraryAssetId ?? '',
                          kind: 'image',
                          signedUrl: data.sourceUrl ?? preview,
                        }}
                        brandId={brandId ?? ''}
                        onCompleted={addReformattedNode}
                        trigger={
                          <Button
                            type="button"
                            size="icon"
                            variant="secondary"
                            className="h-6 w-6 nodrag border border-border/60 bg-background/90 text-muted-foreground"
                            disabled={!libraryAssetId || !brandId}
                            onMouseDown={(event) => event.stopPropagation()}
                            title={translateUi('reformat_image_b86c06cf')}
                            aria-label={translateUi('reformat_image_b86c06cf')}
                          >
                            <Scaling className="h-3 w-3" />
                          </Button>
                        }
                      />
                    )}
                    {preview && (
                      <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        className="h-6 w-6 nodrag border border-border/60 bg-background/90 text-muted-foreground"
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleClearReference();
                        }}
                        title={translateUi('clear_image_20231a40')}
                        aria-label={translateUi('clear_image_20231a40')}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    )}
                    {preview && (
                      <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        className={cn(
                          'h-6 w-6 nodrag border border-border/60 bg-background/90 text-muted-foreground',
                          data.hasMarkup && 'text-amber-500',
                        )}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          setMarkupOpen(true);
                        }}
                        title={translateUi('markup_image_c1077adf')}
                        aria-label={translateUi('markup_image_c1077adf')}
                      >
                        <SquarePen className="h-3 w-3" />
                      </Button>
                    )}
                    <Select value={refType} onValueChange={handleRefTypeChange}>
                      <SelectTrigger className="h-6 w-[94px] text-2xs px-1.5 py-0 border border-border/60 bg-background/90 shadow-sm">
                        <SelectValue
                          placeholder={translateUi('type_baaddf70')}
                          items={REFERENCE_TYPE_LABELS}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(REFERENCE_TYPE_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {preview ? (
                    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-default">
                      <img
                        loading="lazy"
                        src={data.originalImage ?? preview}
                        alt={translateUi('preview_324b134f')}
                        className="h-full w-full select-none object-contain"
                        draggable={false}
                      />
                      {data.markupLayer && (
                        <img
                          loading="lazy"
                          src={data.markupLayer}
                          alt={translateUi('markup_overlay_45af9456')}
                          className="absolute inset-0 h-full w-full select-none object-contain pointer-events-none"
                          draggable={false}
                        />
                      )}
                    </div>
                  ) : photoConverting ? (
                    <Empty className="h-full" aria-busy="true">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Spinner className="motion-safe:animate-spin" />
                        </EmptyMedia>
                        <EmptyTitle>{translateUi('photoConverting')}</EmptyTitle>
                        <EmptyDescription>{translateUi('photoConvertingHint')}</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  ) : (
                    <Label
                      htmlFor={`file-${id}`}
                      className="cursor-pointer flex h-full w-full items-center justify-center transition-colors hover:bg-muted/40"
                      onDragOver={handleDragOver}
                      onDrop={handleDrop}
                    >
                      <Empty>
                        <EmptyHeader>
                          <EmptyMedia variant="icon">
                            <ImageIcon />
                          </EmptyMedia>
                          <EmptyTitle>
                            {photoFailed
                              ? translateUi('photoConvertFailed')
                              : translateUi('upload_image_ff02f4a0')}
                          </EmptyTitle>
                          <EmptyDescription>
                            {photoFailed
                              ? translateUi('photoConvertFailedHint')
                              : translateUi('drag_drop_or_click_f5869ccd')}
                          </EmptyDescription>
                        </EmptyHeader>
                      </Empty>
                    </Label>
                  )}
                  <Input
                    id={`file-${id}`}
                    type="file"
                    accept="image/*,.heic,.heif"
                    ref={fileInputRef}
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </NodeContent>
              </CanvasNode>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <PortHandle
                      type="source"
                      position={Position.Right}
                      id="image"
                      style={{ ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-image)' }}
                      className="!w-4 !h-4 !border-2 shadow-sm !-right-2 transition-transform hover:scale-125 top-1/2"
                    />
                  }
                />
                <TooltipContent>
                  <p>
                    {translateUi('image_output_2e0d0197')} {imageConnections}{' '}
                    {translateUi('connections_1e5fac86')}
                  </p>
                </TooltipContent>
              </Tooltip>
            </div>
          }
        />
        <ContextMenuContent className="w-64">
          <ContextMenuLabel>{translateUi('image_reference_09054aa6')}</ContextMenuLabel>
          <ContextMenuSub>
            <ContextMenuSubTrigger>{translateUi('reference_type_20a7ecd1')}</ContextMenuSubTrigger>
            <ContextMenuSubContent className="w-44">
              {Object.entries(REFERENCE_TYPE_LABELS).map(([value, label]) => (
                <ContextMenuCheckboxItem
                  key={value}
                  checked={refType === value}
                  onClick={() => handleRefTypeChange(value)}
                >
                  {label}
                </ContextMenuCheckboxItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
          {preview && (
            <>
              <ContextMenuSeparator />
              <VideoEditMenuItem nodeId={id} />
              {(['crop', 'smart_expand'] as const).map((operation) => (
                <ContextMenuGroup key={operation}>
                  <ContextMenuLabel className="flex items-center gap-2">
                    {operation === 'crop' ? (
                      <>
                        <Crop className="size-4" />
                        {translateUi('fast_crop_6fae1d28')}
                      </>
                    ) : (
                      <>
                        <Expand className="size-4" />
                        {translateUi('smart_expand_7ac343b0')}
                      </>
                    )}
                  </ContextMenuLabel>
                  <div className="flex flex-wrap gap-1">
                    {IMAGE_REFORMAT_PRESETS.map((preset) => (
                      <ContextMenuItem
                        key={preset}
                        className="bg-muted text-xs"
                        disabled={quickReformat.unavailable || Boolean(quickReformat.running)}
                        onClick={() => void quickReformat.reformat(operation, preset)}
                      >
                        {IMAGE_REFORMAT_ASPECT_RATIOS[preset]}
                      </ContextMenuItem>
                    ))}
                  </div>
                </ContextMenuGroup>
              ))}
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => setMarkupOpen(true)}>
                <SquarePen className="mr-2 h-4 w-4" /> {translateUi('markup_image_b4118435')}
              </ContextMenuItem>
              {data.hasMarkup && (data.originalImage ?? data.image) && (
                <ContextMenuItem onClick={handleResetToOriginal}>
                  <RotateCw className="mr-2 h-4 w-4" /> {translateUi(
                    'reset_to_original_a00fce56',
                  )}{' '}
                </ContextMenuItem>
              )}
              <ContextMenuItem onClick={handleClearReference}>
                <X className="mr-2 h-4 w-4" /> {translateUi('clear_reference_0f68291d')}
              </ContextMenuItem>
            </>
          )}
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => duplicateNode(id)}>
            <Copy className="mr-2 h-4 w-4" /> {translateUi('duplicate_02cdaabf')}{' '}
            <ContextMenuShortcut>⌘D</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem disabled={!hasEdges} onClick={() => detachNodeConnections(id)}>
            <Unlink className="mr-2 h-4 w-4" /> {translateUi('detach_connections_ea1e2b08')}
          </ContextMenuItem>
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => deleteNode(id)}
          >
            <Trash2 className="mr-2 h-4 w-4" /> {translateUi('delete_e2d0a549')}{' '}
            <ContextMenuShortcut>⌫</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {preview && (
        <ImageMarkupDialog
          open={markupOpen}
          sourceBase64={parseDataUrl(data.originalImage ?? data.image)?.base64 ?? ''}
          sourceMime={parseDataUrl(data.originalImage ?? data.image)?.mimeType ?? 'image/png'}
          initialMarkup={data.markupLayer ? parseDataUrl(data.markupLayer)?.base64 : undefined}
          title={translateUi('markup_reference_image_6df7fc2e')}
          onClose={() => setMarkupOpen(false)}
          onSave={handleMarkupSave}
        />
      )}
    </TooltipProvider>
  );
}
