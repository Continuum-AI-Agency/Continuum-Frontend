'use client';

import {
  type CanvasPublishingFormat,
  type PaidCanvasCreativeReplacementResponse,
  type PaidCanvasTarget,
  PUBLISH_IMAGE_INPUT_HANDLE,
  PUBLISH_VIDEO_INPUT_HANDLE,
} from '@continuum/contracts';
import { type NodeProps, NodeResizer, Position, type Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useMemo, useState, useMemo as useUiConfigMemo } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { Copy, Megaphone, Send, Trash2 } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { cn } from '@/lib/utils';
import { useNodeSelection } from '../contexts/PresenceContext';
import { useNodeNeighborhood } from '../stores/studioSelectors';
import { useStudioStore } from '../stores/useStudioStore';
import type { PublisherNodeData, StudioNode } from '../types';
import { workflowNodeError } from '../utils/workflowUiFailure';
import { NodeBadge, NodeTitleBar } from './NodeChrome';
import { PortHandle } from './PortHandle';
import { CreatePausedAd } from './publish/CreatePausedAd';
import { publishingApi, waitingForPaidApproval } from './publish/publishingApi';
import { resolvePublishingAssets } from './publish/resolvePublishingAssets';

function useLocalFormatOptionsMessages() {
  const translateConfig = useUiTranslations('studio');
  return useUiConfigMemo(() => {
    const value: Array<{ value: CanvasPublishingFormat; label: string }> = [
      { value: 'image', label: translateConfig('post_image_3e6849df') },
      { value: 'carousel', label: translateConfig('carousel_37219fbc') },
      { value: 'video', label: translateConfig('reel_video_8e93551f') },
    ];
    return value;
  }, [translateConfig]);
}

const randomSlot = (order: number) => ({
  id: crypto.randomUUID?.() ?? `asset-${Date.now()}-${order}`,
  order,
});

function inputHandles(data: PublisherNodeData): Array<{ id: string; label: string }> {
  if (data.format === 'image') return [{ id: PUBLISH_IMAGE_INPUT_HANDLE, label: 'Image' }];
  if (data.format === 'video') return [{ id: PUBLISH_VIDEO_INPUT_HANDLE, label: 'Video' }];
  return [...(data.assetSlots ?? [])]
    .sort((left, right) => left.order - right.order)
    .map((slot, index) => ({ id: `asset-${slot.id}`, label: String(index + 1) }));
}

/**
 * Replace the creative on an existing Meta ad with canvas creative.
 *
 * Organic publishing used to share this component. It now lives in `PlannerDraftBlock`
 * (find/create/edit a Planner draft) and `OrganicPublishBlock` (post it), because the two
 * worlds only ever looked alike: an ad swap is one immutable-creative replacement with a
 * restore handle, while an organic post is a draft row a human approves and publishes.
 */
export function PaidPublisherBlock({
  id,
  data,
  selected,
}: NodeProps<ReactFlowNode<PublisherNodeData>>) {
  const FORMAT_OPTIONS = useLocalFormatOptionsMessages();

  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const updateNode = useStudioStore((state) => state.updateNode);
  const duplicateNode = useStudioStore((state) => state.duplicateNode);
  const deleteNode = useStudioStore((state) => state.deleteNode);
  const { isSelectedByOther, selectingUser } = useNodeSelection(id);
  const { show } = useToast();
  const [account, setAccount] = useState('');
  const [review, setReview] = useState<{
    key: string;
    preview: Extract<PaidCanvasCreativeReplacementResponse, { mode: 'preview' }>;
  }>();
  const [query, setQuery] = useState('');
  const [paidTargets, setPaidTargets] = useState<PaidCanvasTarget[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionPending, setActionPending] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const brandId = useStudioStore((state) => state.brandId);
  const { nodes, edges } = useNodeNeighborhood(id);
  const format = data.format ?? 'image';
  const handles = inputHandles({ ...data, format });

  const patchData = useCallback(
    (patch: Partial<PublisherNodeData>) => {
      updateNode(id, (node) => ({
        ...node,
        data: { ...(node.data as PublisherNodeData), ...patch },
      }));
      useStudioStore.getState().triggerSave();
    },
    [id, updateNode],
  );

  const assets = useMemo(
    () => resolvePublishingAssets({ nodeId: id, data: { ...data, format }, nodes, edges }),
    [data, edges, format, id, nodes],
  );
  const expectedAssetCount = format === 'carousel' ? handles.length : 1;
  const assetsReady = assets.length === expectedAssetCount;

  const reviewKey = JSON.stringify([
    brandId,
    data.adAccountId,
    data.campaignId,
    data.adsetId,
    data.targetAdId,
    data.expectedCreativeId,
    format,
    assets,
  ]);
  const preview = review?.key === reviewKey ? review.preview : undefined;
  const paidLevel = !data.campaignId ? 'campaign' : !data.adsetId ? 'adset' : 'ad';

  useEffect(() => {
    if (!brandId) return;
    let current = true;
    setPaidTargets([]);
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setSearchError(null);
      try {
        const result = await publishingApi.searchPaid({
          brandId,
          adAccountId: data.adAccountId,
          level: paidLevel,
          parentId: data.adsetId ?? data.campaignId,
          format: paidLevel === 'ad' ? format : undefined,
          query: query || undefined,
          limit: 20,
        });
        if (!current) return;
        if (result.adAccountId !== data.adAccountId) {
          patchData({ adAccountId: result.adAccountId });
        }
        setPaidTargets(result.items);
      } catch (error) {
        if (!current) return;
        setSearchError(error instanceof Error ? error.message : 'Search failed');
      } finally {
        if (current) setLoading(false);
      }
    }, 250);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [
    brandId,
    data.adAccountId,
    data.adsetId,
    data.campaignId,
    format,
    paidLevel,
    patchData,
    query,
  ]);

  const changeFormat = useCallback(
    (nextFormat: CanvasPublishingFormat) => {
      const slots = nextFormat === 'carousel' ? [randomSlot(0), randomSlot(1)] : [];
      const state = useStudioStore.getState();
      state.setEdges(state.edges.filter((edge) => edge.target !== id));
      patchData({
        format: nextFormat,
        assetSlots: slots,
        targetAdId: undefined,
        targetAdName: undefined,
        expectedCreativeId: undefined,
        confirmToken: undefined,
      });
    },
    [id, patchData],
  );

  const addCarouselCard = useCallback(() => {
    const slots = [...(data.assetSlots ?? [])];
    if (slots.length >= 10) return;
    patchData({ assetSlots: [...slots, randomSlot(slots.length)], confirmToken: undefined });
  }, [data.assetSlots, patchData]);

  const removeCarouselCard = useCallback(() => {
    const slots = [...(data.assetSlots ?? [])];
    if (slots.length <= 2) return;
    const removed = slots.at(-1);
    if (removed) {
      const state = useStudioStore.getState();
      state.setEdges(
        state.edges.filter(
          (edge) => !(edge.target === id && edge.targetHandle === `asset-${removed.id}`),
        ),
      );
    }
    patchData({ assetSlots: slots.slice(0, -1), confirmToken: undefined });
  }, [data.assetSlots, id, patchData]);

  const replacePaid = useCallback(async () => {
    if (
      !brandId ||
      !data.adAccountId ||
      !data.campaignId ||
      !data.adsetId ||
      !data.targetAdId ||
      !data.expectedCreativeId
    ) {
      return;
    }
    setActionPending(true);
    try {
      const identity = {
        brandId,
        adAccountId: data.adAccountId,
        campaignId: data.campaignId,
        adsetId: data.adsetId,
        adId: data.targetAdId,
        expectedCreativeId: data.expectedCreativeId,
        format,
        assets,
      };
      const result = preview
        ? await publishingApi.replacePaid({
            ...identity,
            mode: 'confirm',
            confirmToken: preview.confirmToken,
          })
        : await publishingApi.replacePaid({ ...identity, mode: 'preview' });
      if (result.mode === 'preview') {
        setReview({ key: reviewKey, preview: result });
        show({
          title: result.active
            ? translateUi('active_ad_replacement_ready_3582ac05')
            : translateUi('paused_ad_draft_ready_b5585370'),
          description: translateUi('review_the_selected_ad_and_click_co_441ddd10'),
          variant: 'warning',
        });
      } else if (result.mode === 'indeterminate') {
        setReview(undefined);
        patchData({
          confirmToken: undefined,
          paidReceipt: { status: 'indeterminate', operationId: result.operationId },
        });
      } else {
        setReview(undefined);
        patchData({
          paidReceipt: undefined,
          confirmToken: undefined,
          replacementId: result.replacementId,
          previousCreativeId: result.previousCreativeId,
          appliedCreativeId: result.creativeId,
          expectedCreativeId: result.creativeId,
          publishedAt: result.appliedAt,
          error: undefined,
        });
        show({
          title: translateUi('ad_creative_replaced_b5c06e38'),
          description: translateUi('the_ad_now_uses_a_new_immutable_cre_63242762'),
          variant: 'success',
        });
      }
    } catch (error) {
      if (preview?.requiresApproval && waitingForPaidApproval(error)) {
        show({ title: translateUi('paidAdminRequired'), variant: 'warning' });
        return;
      }
      setReview(undefined);
      const message = uiErrorText(error);
      patchData({ error: message, confirmToken: undefined });
      show({
        title: translateUi('could_not_replace_creative_b8a8b8e5'),
        description: message,
        variant: 'warning',
      });
    } finally {
      setActionPending(false);
    }
  }, [
    assets,
    brandId,
    data,
    format,
    patchData,
    show,
    uiErrorText,
    translateUi,
    preview,
    reviewKey,
  ]);

  const actionDisabled =
    actionPending ||
    !assetsReady ||
    !data.targetAdId ||
    !data.expectedCreativeId ||
    data.paidReceipt?.status === 'indeterminate';

  return (
    <div
      className={cn(
        'relative group h-full w-full min-w-[300px] min-h-[360px] rounded-xl transition-shadow',
        isSelectedByOther && 'selected-by-other',
      )}
      style={{ '--other-user-color': selectingUser?.color } as React.CSSProperties}
    >
      <NodeResizer
        minWidth={300}
        minHeight={360}
        isVisible={selected}
        lineClassName="border-brand-primary/60"
      />
      <CanvasNode
        selected={selected}
        handles={{ target: false, source: false }}
        className="h-full w-full overflow-hidden p-0"
      >
        <NodeTitleBar icon={Megaphone} label={translateUi('paid_ad_204bde5d')}>
          <NodeBadge>Meta</NodeBadge>
        </NodeTitleBar>
        <NodeContent className="nowheel flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-1.5 text-xs [&>*]:shrink-0">
          {/* Terminal handoff — a canvas run never executes a publisher sink. The
              delivery below is the explicit handoff (same service as studio_deliver). */}
          <p
            data-testid="publisher-handoff-state"
            className="-mx-1.5 -mt-1.5 border-b border-border/60 bg-muted/50 px-2 py-1 text-2xs text-muted-foreground"
          >
            {data.paidReceipt?.status === 'PAUSED'
              ? translateUi('pausedAdCreated', { adId: data.paidReceipt.adId })
              : data.paidReceipt?.status === 'indeterminate'
                ? translateUi('paidUncertain', { operationId: data.paidReceipt.operationId })
                : data.publishedAt
                  ? translateUi('delivered_ad_creative_replaced_d21fe15c')
                  : translateUi('delivery_handoff_a_canvas_run_never_5b17a56d')}
          </p>

          <select
            className="nodrag h-8 rounded-md border border-border bg-background px-2"
            value={format}
            onChange={(event) => changeFormat(event.target.value as CanvasPublishingFormat)}
            aria-label={translateUi('creative_format_f211a169')}
          >
            {FORMAT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          {format === 'carousel' ? (
            <div className="flex items-center justify-between text-2xs text-muted-foreground">
              <span>
                {handles.length} {translateUi('ordered_cards_8c1c24e7')}
              </span>
              <span className="flex gap-1">
                <button
                  type="button"
                  className="nodrag rounded border px-1.5"
                  onClick={removeCarouselCard}
                >
                  −
                </button>
                <button
                  type="button"
                  className="nodrag rounded border px-1.5"
                  onClick={addCarouselCard}
                >
                  +
                </button>
              </span>
            </div>
          ) : null}

          <p className="truncate text-2xs text-muted-foreground">
            {data.adAccountId
              ? translateUi('meta_account_value0_c37c14e2', { value0: String(data.adAccountId) })
              : translateUi('resolving_meta_account_f151c8e1')}
          </p>
          {!data.campaignId && (
            <div className="nodrag flex gap-1">
              <Input
                className="h-7 min-w-0 text-xs"
                aria-label={translateUi('paidAccount')}
                placeholder={translateUi('paidAccount')}
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!/^(act_)?[0-9]+$/.test(account.trim())}
                onClick={() => {
                  patchData({ adAccountId: account.trim(), confirmToken: undefined });
                  setAccount('');
                }}
              >
                {translateUi('paidChange')}
              </Button>
            </div>
          )}
          {data.campaignId ? (
            <button
              type="button"
              className="nodrag truncate text-left text-2xs text-brand-primary"
              onClick={() =>
                patchData({
                  campaignId: undefined,
                  campaignName: undefined,
                  adsetId: undefined,
                  adsetName: undefined,
                  targetAdId: undefined,
                })
              }
            >
              {' '}
              {translateUi('campaign_29834104')} {data.campaignName ?? data.campaignId} ×
            </button>
          ) : null}
          {data.adsetId ? (
            <button
              type="button"
              className="nodrag truncate text-left text-2xs text-brand-primary"
              onClick={() =>
                patchData({
                  adsetId: undefined,
                  adsetName: undefined,
                  targetAdId: undefined,
                  confirmToken: undefined,
                })
              }
            >
              {' '}
              {translateUi('ad_set_27fc35cc')} {data.adsetName ?? data.adsetId} ×
            </button>
          ) : null}

          {brandId &&
            data.adAccountId &&
            data.campaignId &&
            data.adsetId &&
            format !== 'carousel' &&
            assetsReady &&
            assets[0] &&
            data.paidReceipt?.status !== 'indeterminate' && (
              <CreatePausedAd
                key={reviewKey}
                brandId={brandId}
                adAccountId={data.adAccountId}
                campaignId={data.campaignId}
                adsetId={data.adsetId}
                asset={assets[0]}
                onReceipt={(result) => {
                  setReview(undefined);
                  patchData({
                    confirmToken: undefined,
                    paidReceipt:
                      result.mode === 'confirm'
                        ? {
                            status: result.status,
                            adId: result.adId,
                            creativeId: result.creativeId,
                            appliedAt: result.appliedAt,
                            operationId: result.operationId,
                          }
                        : { status: 'indeterminate', operationId: result.operationId },
                  });
                }}
              />
            )}
          <Input
            className="nodrag h-8 text-xs"
            placeholder={translateUi('paidTargetSearch', { level: paidLevel })}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />

          <div className="nodrag -mx-1.5 min-h-20 flex-1 overflow-y-auto border-y border-border/60">
            {loading ? (
              <p className="p-2 text-muted-foreground">{translateUi('searching_c31723ab')}</p>
            ) : null}
            {searchError ? <p className="p-2 text-destructive">{searchError}</p> : null}
            {!loading && !searchError
              ? paidTargets.map((target) => (
                  <button
                    type="button"
                    key={target.id}
                    className="block w-full border-b p-2 text-left last:border-b-0 hover:bg-muted/60"
                    onClick={() => {
                      if (target.level === 'campaign')
                        patchData({ campaignId: target.id, campaignName: target.name });
                      else if (target.level === 'adset')
                        patchData({ adsetId: target.id, adsetName: target.name });
                      else
                        patchData({
                          targetAdId: target.id,
                          targetAdName: target.name,
                          expectedCreativeId: target.creativeId ?? undefined,
                          confirmToken: undefined,
                        });
                      setQuery('');
                    }}
                  >
                    <span className="block truncate font-medium">{target.name}</span>
                    <span className="text-2xs text-muted-foreground">
                      {target.status}
                      {target.format ? ` · ${target.format}` : ''}
                    </span>
                  </button>
                ))
              : null}
            {!loading && !searchError && paidTargets.length === 0 ? (
              <p className="p-2 text-muted-foreground">
                {translateUi('paidTargetEmpty', { level: paidLevel })}
              </p>
            ) : null}
          </div>

          <p className={cn('text-2xs', assetsReady ? 'text-muted-foreground' : 'text-amber-600')}>
            {assets.length}/{expectedAssetCount} {translateUi(
              'library_assets_connected_f3532389',
            )}{' '}
          </p>
          {preview && (
            <div role="status" className="break-words text-2xs">
              {translateUi('paidReview', {
                ad: data.targetAdName ?? data.targetAdId ?? '',
                creative: data.expectedCreativeId ?? '',
                assets: assets.map((asset) => asset.versionId ?? asset.assetId).join(', '),
              })}
              {preview.requiresApproval && (
                <p>
                  {translateUi('paidAdminRequired')} · …{preview.confirmToken.slice(-6)} ·{' '}
                  {new Date(preview.expiresAt).toLocaleTimeString()}
                </p>
              )}
            </div>
          )}
          {data.error ? (
            <p className="rounded bg-destructive/10 p-2 text-2xs text-destructive">
              {workflowNodeError(data, translateUi)}
            </p>
          ) : null}
          <Button
            className="nodrag h-8 w-full text-xs"
            disabled={actionDisabled}
            onClick={(event) => {
              // The same button previews, then confirms: a double-click's second click
              // would apply the swap the first click only asked to preview.
              if (event.detail > 1) return;
              void replacePaid();
            }}
          >
            <Send className="mr-1.5" />
            {actionPending
              ? translateUi('working_5474eef8')
              : preview
                ? translateUi('confirm_replacement_60b87460')
                : translateUi('preview_replacement_bb66a07b')}
          </Button>
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="nodrag h-7 w-7"
              onClick={() => duplicateNode(id)}
            >
              <Copy />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="nodrag h-7 w-7 text-destructive"
              onClick={() => deleteNode(id)}
            >
              <Trash2 />
            </Button>
          </div>
        </NodeContent>
      </CanvasNode>

      {handles.map((handle, index) => (
        <div
          key={handle.id}
          className="absolute -left-2"
          style={{ top: `${((index + 1) / (handles.length + 1)) * 100}%` }}
          title={handle.label}
        >
          <PortHandle
            type="target"
            position={Position.Left}
            id={handle.id}
            className="!h-4 !w-4 !border-2"
          />
        </div>
      ))}
    </div>
  );
}
