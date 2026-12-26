'use client';

// The terminal writer. Unlike the publisher handoffs (`plannerDraft`, `organicPublish`,
// `paidPublisher`) — which a run deliberately walks up to WITHOUT executing, because a
// human still has to press Publish — Export EXECUTES: writing a file to the user's disk
// is the whole node, and there is nothing downstream of it to wait for.
//
// Local formats only. Google Drive and friends are out by decision, not by omission —
// there is no destination abstraction here to extend, on purpose.

import { EXPORT_MEDIA_INPUT_HANDLE } from '@continuum/contracts';
import { type NodeProps, Position, type Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useMemo, useState } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { ArrowDownToLine, Package, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useUiErrorMessage } from '@/i18n/errors';
import { EXPORT_FORMATS, formatsForKind, isExportFormatId } from '@/lib/export/transcode';
import { useCanvasRun } from '../../hooks/useCanvasRun';
import { useNodeNeighborhood } from '../../stores/studioSelectors';
import { useStudioStore } from '../../stores/useStudioStore';
import type { ExportNodeData } from '../../types';
import {
  exportKindForSources,
  exportSourcesFromGraph,
  resolveExportFormat,
  runExport,
} from '../../utils/export/runExport';
import { EDGE_COLOR_BY_MODALITY, MODALITY_LABEL } from '../modalityPreview';
import { NodeBadge, NodeTitleBar } from '../NodeChrome';
import { PortHandle } from '../PortHandle';

export function ExportNode({ id, data, selected }: NodeProps<ReactFlowNode<ExportNodeData>>) {
  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const { start } = useCanvasRun();
  const { nodes, edges } = useNodeNeighborhood(id);
  const updateNodeData = useStudioStore((state) => state.updateNodeData);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wrote, setWrote] = useState<string | null>(null);

  const sources = useMemo(() => exportSourcesFromGraph(id, edges, nodes), [id, edges, nodes]);
  const kind = exportKindForSources(sources);
  const format = resolveExportFormat(data.format, kind);
  // The pool feeding `media-in`, not the resolved sources: an upstream that has not run
  // yet contributes an edge but no bytes, and the button still has to offer to run it.
  const wiredCount = useMemo(
    () =>
      edges.filter(
        (edge) =>
          edge.target === id &&
          (edge.targetHandle ?? EXPORT_MEDIA_INPUT_HANDLE) === EXPORT_MEDIA_INPUT_HANDLE,
      ).length,
    [edges, id],
  );
  const bulk = wiredCount > 1;
  // A mixed pool encodes per source: the picked format covers its own kind, the rest
  // fall back to their kind's default (runExport.exportFormatForSource). Say so.
  const mixedPool =
    format !== null && sources.some((source) => source.kind !== EXPORT_FORMATS[format].kind);

  const run = useCallback(async () => {
    setBusy(true);
    setError(null);
    setWrote(null);
    try {
      // EXPORTING AN ARTIFACT THAT EXISTS COSTS NOTHING (Airtable #302: "when you want
      // to download something it re-does the video or imagen").
      //
      // Running every upstream unconditionally is a regeneration for an upstream that
      // GENERATES: it re-derives bytes the node already has and bills a provider for the
      // privilege. `exportSourcesFromGraph` maps at most one source per wired edge, so
      // "as many sources as edges" is exactly "every input already produced". Only what
      // has NOT produced is worth running.
      const wired = useStudioStore
        .getState()
        .edges.filter(
          (edge) =>
            edge.target === id &&
            (edge.targetHandle ?? EXPORT_MEDIA_INPUT_HANDLE) === EXPORT_MEDIA_INPUT_HANDLE,
        );
      const before = useStudioStore.getState();
      const alreadyRendered =
        wired.length > 0 &&
        exportSourcesFromGraph(id, before.edges, before.nodes).length === wired.length;

      if (!alreadyRendered) {
        // The server run returns once it is queued, and its outputs reach node data later
        // through the run broadcast, so there is nothing to write yet: the upstream nodes
        // show their own progress and the next press exports what they produced. The
        // server's own run-skip decides whether an upstream re-runs, which is what lets
        // two export nodes hanging off one source share ONE execution.
        await start({ nodeIds: Array.from(new Set(wired.map((edge) => edge.source))) });
        return;
      }

      const fresh = useStudioStore.getState();
      const resolved = exportSourcesFromGraph(id, fresh.edges, fresh.nodes);
      const resolvedKind = exportKindForSources(resolved);
      const stored = fresh.nodes.find((node) => node.id === id)?.data as ExportNodeData | undefined;
      const resolvedFormat = resolveExportFormat(stored?.format ?? data.format, resolvedKind);
      if (!resolvedFormat) throw new Error('Nothing is connected to export');

      const result = await runExport({ sources: resolved, format: resolvedFormat });
      setWrote(
        result.zipped ? `${result.files[0].name} — ${resolved.length} files` : result.files[0].name,
      );
      if (result.fellBackToH264) {
        setError(translateUi('this_browser_cannot_encode_h_265_sa_a04ce6ca'));
      }
      updateNodeData(id, { isComplete: true, error: undefined });
    } catch (err) {
      setError(uiErrorText(err));
    } finally {
      setBusy(false);
    }
  }, [data.format, id, start, updateNodeData, translateUi, uiErrorText]);

  return (
    // `size-full`, never a hardcoded box — see RouterNode. The node is created 280x200.
    <div className="relative size-full min-h-[160px] min-w-[240px]">
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="size-full overflow-hidden border-border/60 bg-background"
      >
        <NodeTitleBar icon={ArrowDownToLine} label={translateUi('export_36648955')}>
          {kind ? <NodeBadge>{MODALITY_LABEL[kind]}</NodeBadge> : null}
        </NodeTitleBar>
        <NodeContent className="flex min-h-0 flex-1 flex-col gap-1.5 p-1.5">
          {kind && format ? (
            <>
              <Select value={format} onValueChange={(next) => updateNodeData(id, { format: next })}>
                <SelectTrigger
                  className="nodrag h-7 w-full px-2 py-0 text-xs"
                  data-testid="studio-export-format"
                >
                  {/* Base UI's Value renders the raw value unless it is given a formatter,
                      so without this the trigger reads "mp4-h265" instead of "MP4 (H.265)". */}
                  <SelectValue>
                    {(value: unknown) =>
                      isExportFormatId(value) ? EXPORT_FORMATS[value].label : 'Format'
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {formatsForKind(kind).map((option) => (
                    <SelectItem key={option} value={option}>
                      {EXPORT_FORMATS[option].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="min-h-8 text-2xs leading-tight text-muted-foreground">
                {EXPORT_FORMATS[format].hint ??
                  (bulk
                    ? mixedPool
                      ? translateUi('value0_inputs_saved_as_one_zip_the__b8e24fef', {
                          value0: String(wiredCount),
                        })
                      : translateUi('value0_inputs_saved_as_one_zip_ba48bfc6', {
                          value0: String(wiredCount),
                        })
                    : translateUi('saved_straight_to_your_downloads_b8e265bc'))}
              </p>
              <Button
                className="nodrag mt-auto h-8"
                size="sm"
                disabled={busy}
                onClick={() => void run()}
                data-testid="studio-export-download"
              >
                {busy ? <Spinner className="mr-2 size-3.5 animate-spin" /> : null}
                {bulk ? (
                  <>
                    <Package className="mr-2 size-3.5" /> {translateUi(
                      'download_all_d92a2f6b',
                    )}{' '}
                  </>
                ) : (
                  translateUi('download_d6eafe82')
                )}
              </Button>
            </>
          ) : (
            <p className="my-auto text-center text-xs text-muted-foreground">
              {translateUi('connect_an_image_or_a_clip_to_save__bc17d823')}
            </p>
          )}
          {wrote ? (
            <p
              className="truncate text-2xs text-muted-foreground"
              data-testid="studio-export-wrote"
            >
              {' '}
              {translateUi('saved_b5c120b3')} {wrote}
            </p>
          ) : null}
          {error ? (
            <p className="text-2xs text-destructive" data-testid="studio-export-error">
              {error}
            </p>
          ) : null}
        </NodeContent>
      </CanvasNode>
      <PortHandle
        type="target"
        position={Position.Left}
        id={EXPORT_MEDIA_INPUT_HANDLE}
        className="!size-3"
        style={{
          ['--edge-color' as never]: kind ? EDGE_COLOR_BY_MODALITY[kind] : 'var(--edge-text)',
        }}
      />
    </div>
  );
}
