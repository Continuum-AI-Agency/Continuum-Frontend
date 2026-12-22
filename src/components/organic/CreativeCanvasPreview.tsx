'use client';

import {
  actionDef,
  autoLayout,
  isStudioNodeType,
  studioNodeDefinition,
} from '@continuum/contracts';
import { useReactFlow, ViewportPortal } from '@xyflow/react';
import { ImageIcon, Shapes, Type, Video } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { useCreativeWorkspace } from './CreativeWorkspaceContext';

// Preview nodes never enter the editor store, undo stack, realtime broadcasts or autosave.
export function CreativeCanvasPreview({ roomId }: { roomId?: string }) {
  const [compare, setCompare] = useState<string>();
  const studio = useTranslations('studio');
  const workspace = useCreativeWorkspace();
  const t = useTranslations('organic');
  const { getNodes, setCenter, fitView, fitBounds } = useReactFlow();
  const proposal = workspace?.proposal?.roomId === roomId ? workspace?.proposal : null;
  const target = workspace?.target;
  const preview = useMemo(() => {
    if (proposal?.status !== 'proposed') return null;
    const { nodes, connections } = proposal.input;
    // The editable previews are text cards, even when the final node is a tall video player.
    const added = new Set(nodes.map((n) => n.ref));
    const edges = connections
      .filter((edge) => added.has(edge.from_ref) && added.has(edge.to_ref))
      .map((edge, i) => ({
        id: String(i),
        source: edge.from_ref,
        target: edge.to_ref,
      }));
    const graph = {
      edges,
      nodes: autoLayout(
        nodes.map(({ ref, type }) => ({
          id: ref,
          type,
          position: { x: 0, y: 0 },
          width: 280,
          height: 140,
          data: {},
        })),
        edges,
      ),
    };
    const y = getNodes().reduce(
      (bottom, node) => Math.max(bottom, node.position.y + (node.measured?.height ?? 400) + 100),
      0,
    );
    return { graph, y };
  }, [proposal, getNodes]);
  useEffect(() => {
    if (!proposal) return;
    const ref = target?.ref;
    if (preview && ref && proposal.refToId[ref] === ref) {
      void fitView({ nodes: [{ id: ref }], duration: 200 });
    } else if (preview && !ref && preview.graph.nodes.length > 1) {
      const width = Math.max(...preview.graph.nodes.map((n) => n.position.x)) + 280;
      const height = Math.max(...preview.graph.nodes.map((n) => n.position.y)) + 150;
      void fitBounds({ x: 0, y: preview.y, width, height }, { padding: 0.15, duration: 200 });
    } else if (preview) {
      const node = preview.graph.nodes.find((n) => n.id === ref) ?? preview.graph.nodes[0];
      if (node)
        void setCenter(node.position.x + 150, node.position.y + preview.y + 100, {
          zoom: 0.85,
          duration: 200,
        });
    } else if (ref && proposal.refToId[ref])
      void fitView({ nodes: [{ id: proposal.refToId[ref] }], duration: 200 });
  }, [preview, proposal, target, setCenter, fitView, fitBounds]);
  if (!workspace || !preview || !proposal) return null;
  const byId = new Map(preview.graph.nodes.map((node) => [node.id, node.position]));
  return (
    <ViewportPortal>
      <div className="pointer-events-none absolute" style={{ top: preview.y }}>
        <svg
          aria-hidden="true"
          className="absolute overflow-visible text-muted-foreground"
          width="1"
          height="1"
        >
          {preview.graph.edges.map((edge) => {
            const from = byId.get(edge.source),
              to = byId.get(edge.target);
            return from && to ? (
              <path
                key={edge.id}
                fill="none"
                d={`M ${from.x + 280} ${from.y + 70} C ${from.x + 355} ${from.y + 70} ${to.x - 75} ${to.y + 70} ${to.x} ${to.y + 70}`}
                stroke="currentColor"
                strokeDasharray="6 4"
              />
            ) : null;
          })}
        </svg>
        {proposal.input.nodes.map((node) => {
          const point = byId.get(node.ref);
          if (!point) return null;
          const field =
            ['positivePrompt', 'prompt', 'value', 'text'].find(
              (key) => typeof node.data?.[key] === 'string',
            ) ?? 'positivePrompt';
          const value = node.data?.[field];
          const before = proposal.previous?.input.nodes.find((n) => n.ref === node.ref)?.data?.[
            field
          ];
          const compareId = JSON.stringify([proposal.id, proposal.revision, node.ref]);
          const canCompare =
            typeof before === 'string' && typeof value === 'string' && before !== value;
          const comparing = canCompare && compare === compareId;
          const Icon =
            node.type === 'nanoGen'
              ? ImageIcon
              : node.type === 'videoGen'
                ? Video
                : node.type === 'string'
                  ? Type
                  : Shapes;
          const effect = actionDef(node.data?.actionId);
          const detail = proposal.editReview?.find((row) => row.ref === node.ref);
          const title =
            effect?.label ??
            (isStudioNodeType(node.type) ? studioNodeDefinition(node.type).label : node.type);
          return (
            <div
              data-reference-id={node.ref}
              key={node.ref + proposal.revision}
              className="nodrag nopan pointer-events-auto absolute w-[280px] rounded-xl border border-dashed border-primary/60 bg-background shadow-sm"
              style={{ left: point.x, top: point.y }}
            >
              <div className="absolute inset-x-1 bottom-full mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="size-3.5" aria-hidden />
                <span>{title}</span>
                <strong className="truncate font-medium text-foreground">{node.ref}</strong>
                {canCompare ? (
                  <button
                    type="button"
                    aria-pressed={comparing}
                    className="ml-auto shrink-0 text-primary hover:underline"
                    onClick={() => setCompare(comparing ? undefined : compareId)}
                  >
                    {studio(comparing ? 'close_compare_1a8f4c62' : 'compare_versions_4b7e0c92')}
                  </button>
                ) : (
                  <span className="ml-auto text-primary">{t('creativeProposed')}</span>
                )}
              </div>
              {preview.graph.edges.some((e) => e.target === node.ref) && (
                <span className="absolute -left-1.5 top-[64px] size-3 rounded-full border-2 border-primary bg-background" />
              )}
              {preview.graph.edges.some((e) => e.source === node.ref) && (
                <span className="absolute -right-1.5 top-[64px] size-3 rounded-full border-2 border-background bg-primary" />
              )}
              {typeof value !== 'string' && (
                <div className="flex h-[140px] items-center justify-center">
                  {detail || effect ? (
                    <div className="space-y-1 px-3 text-center text-xs">
                      <strong>{title}</strong>
                      <p className="line-clamp-4 wrap-anywhere text-muted-foreground">
                        {detail?.summary ??
                          Object.entries(node.data?.config ?? {})
                            .map(([key, v]) => key + ' ' + String(v))
                            .join(' · ')}
                      </p>
                    </div>
                  ) : (
                    <Icon className="size-7 text-muted-foreground" aria-label={title} />
                  )}
                </div>
              )}
              {comparing ? (
                <div className="nowheel h-[140px] space-y-2 overflow-auto whitespace-pre-wrap p-3 text-xs [overflow-wrap:anywhere]">
                  <p>
                    <strong className="block">{studio('proposalChangeBefore')}</strong>
                    {before}
                  </p>
                  <p>
                    <strong className="block">{studio('proposalChangeAfter')}</strong>
                    {value}
                  </p>
                </div>
              ) : (
                typeof value === 'string' && (
                  <Textarea
                    className="nowheel h-[140px] min-h-[140px] overflow-y-auto resize-none rounded-xl border-0 bg-transparent p-4 text-sm leading-relaxed shadow-none"
                    aria-label={node.ref}
                    disabled={workspace.busy}
                    defaultValue={value}
                    onDoubleClick={(e) => {
                      if (canCompare && e.currentTarget.value === value) {
                        e.stopPropagation();
                        setCompare(compareId);
                      }
                    }}
                    onBlur={(event) => {
                      const next = event.currentTarget.value;
                      if (next !== value)
                        void workspace.onRevise({
                          ...proposal.input,
                          nodes: proposal.input.nodes.map((item) =>
                            item === node
                              ? { ...node, data: { ...node.data, [field]: next } }
                              : item,
                          ),
                        });
                    }}
                  />
                )
              )}
            </div>
          );
        })}
      </div>
    </ViewportPortal>
  );
}
