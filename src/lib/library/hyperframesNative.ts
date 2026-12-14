import {
  type HyperframesOrderView,
  type HyperframesSceneView,
  hyperframesOrderViewSchema,
  hyperframesSceneViewSchema,
  type SaveHyperframesRevisionRequest,
  saveHyperframesRevisionRequestSchema,
  type TemplateRevision,
  type TemplateRevisionVariant,
  templateRevisionSchema,
  templateRevisionVariantsResponseSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

const path = (assetId: string) => `/api/ai-studio/templates/${encodeURIComponent(assetId)}`;
const query = (brandId: string, revisionId?: string) =>
  new URLSearchParams({
    brandId,
    family: 'hyperframes',
    ...(revisionId ? { revisionId } : {}),
  }).toString();

/** Exact saved revision or compiled Original; no AE bindings or draft head fallback. */
export function fetchNativeHyperframesScene(
  brandId: string,
  assetId: string,
  revisionId?: string,
  signal?: AbortSignal,
) {
  return request<HyperframesSceneView>({
    path: `${path(assetId)}/scene?${query(brandId, revisionId)}`,
    schema: hyperframesSceneViewSchema.refine(
      (scene) =>
        scene.brandId === brandId &&
        scene.assetId === assetId &&
        (!revisionId || scene.revision.revisionId === revisionId),
      'The saved native scene identity differs from the requested pin',
    ),
    signal,
  });
}

export function fetchNativeHyperframesOrder(view: HyperframesSceneView, signal?: AbortSignal) {
  return request<HyperframesOrderView>({
    path: `${path(view.assetId)}/scene/order?${query(view.brandId, view.revision.revisionId)}`,
    schema: hyperframesOrderViewSchema.refine(
      (order) =>
        order.brandId === view.brandId &&
        order.assetId === view.assetId &&
        order.revisionId === view.revision.revisionId &&
        order.sceneSha256 === view.sceneSha256 &&
        order.sourceVersionId === view.sourceVersionId &&
        order.sourceSceneSha256 === view.sourceSceneSha256 &&
        order.sourceSha256 === view.edits.sourceSha256,
      'The source element order differs from the saved revision',
    ),
    signal,
  });
}

export async function fetchNativeHyperframesVariants(
  brandId: string,
  assetId: string,
  signal?: AbortSignal,
) {
  const result = await request<{ items: TemplateRevisionVariant[] }>({
    path: `${path(assetId)}/revision-variants?${new URLSearchParams({ brandId })}`,
    schema: templateRevisionVariantsResponseSchema.refine(
      (catalog) =>
        catalog.items.every(
          (variant) =>
            variant.templateId === assetId &&
            variant.revisions.every(
              (revision) =>
                revision.templateId === assetId &&
                revision.variantId === variant.variantId &&
                revision.native?.family === 'hyperframes',
            ),
        ),
      'Expected native revisions under this template parent',
    ),
    signal,
  });
  return result.items;
}

export async function saveNativeHyperframesRevision(
  assetId: string,
  body: SaveHyperframesRevisionRequest,
  signal?: AbortSignal,
) {
  return request<TemplateRevision>({
    path: `${path(assetId)}/revisions`,
    method: 'POST',
    body: saveHyperframesRevisionRequestSchema.parse(body),
    schema: templateRevisionSchema.refine(
      (revision) =>
        revision.native?.family === 'hyperframes' &&
        revision.templateId === assetId &&
        revision.parentRevisionId === body.parentRevisionId &&
        (!body.variantId || revision.variantId === body.variantId),
      'Expected a saved native Hyperframes revision',
    ),
    signal,
  });
}
