'use client';

// The shared body of the two re-runnable source nodes (Unsplash Search, Instagram Pull):
// one field that says what to fetch, how many, and the last run's results. Nothing here
// fetches: every canvas Run fetches on the server and files `sourceRun` onto the node.

import {
  readSourceNodeRun,
  SOURCE_NODE_DEFAULT_COUNT,
  SOURCE_NODE_IMAGE_OUTPUT_HANDLE,
  SOURCE_NODE_MAX_COUNT,
  type SourceNodeItem,
} from '@continuum/contracts';
import { NodeResizer, Position } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import type { IconComponent } from '@/components/icons';
import { NumberScrubField } from '@/components/ui/number-field';
import { useStudioMetadata } from '../../hooks/useStudioMetadata';
import { useStudioStore } from '../../stores/useStudioStore';
import { NodeOverlayNote, NodeTitleBar } from '../NodeChrome';
import { PortHandle } from '../PortHandle';

export const sourceNodeCount = (data: Record<string, unknown>): number =>
  typeof data.count === 'number' ? data.count : SOURCE_NODE_DEFAULT_COUNT;

export function SourceNodeFrame({
  id,
  data,
  selected,
  icon,
  label,
  field,
  renderItem,
  footer,
}: {
  id: string;
  data: Record<string, unknown>;
  selected?: boolean;
  icon: IconComponent;
  /** The registry label, translated here. */
  label: string;
  /** What to fetch: the query or the handle. */
  field: ReactNode;
  renderItem: (item: SourceNodeItem) => ReactNode;
  footer?: (account: string | undefined) => ReactNode;
}) {
  const translateUi = useUiTranslations('studio');
  const metadata = useStudioMetadata();
  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const run = readSourceNodeRun(data);

  return (
    <div className="relative size-full min-h-[220px] min-w-[260px]">
      <NodeResizer
        minWidth={260}
        minHeight={220}
        isVisible={selected}
        lineClassName="border-brand-primary/60"
      />
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="size-full overflow-hidden border-border/60 bg-background"
      >
        <NodeTitleBar icon={icon} label={metadata(label)}>
          <NumberScrubField
            className="nodrag"
            label={translateUi('sourceNodeCount')}
            ariaLabel={translateUi('sourceNodeCountLabel')}
            min={1}
            max={SOURCE_NODE_MAX_COUNT}
            step={1}
            orientation="inline"
            value={sourceNodeCount(data)}
            onChange={(count) =>
              updateNodeData(id, {
                count: Math.min(SOURCE_NODE_MAX_COUNT, Math.max(1, Math.round(count))),
              })
            }
          />
        </NodeTitleBar>
        <NodeContent className="relative flex min-h-0 flex-1 flex-col gap-1.5 p-1.5">
          {field}
          {run && run.items.length > 0 ? (
            <ul
              className="nowheel grid min-h-0 flex-1 grid-cols-2 content-start gap-1.5 overflow-y-auto"
              aria-label={translateUi('sourceNodeLastRun', { count: run.items.length })}
            >
              {run.items.map((item) => (
                <li
                  key={item.url ?? item.assetVersionId ?? item.thumbUrl}
                  className="flex min-w-0 flex-col gap-0.5"
                >
                  {renderItem(item)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex flex-1 items-center justify-center px-3 text-center text-xs text-muted-foreground">
              {translateUi('sourceNodeRunsOnEveryRun')}
            </p>
          )}
          {run && footer ? footer(run.account) : null}
          {typeof data.error === 'string' && data.error ? (
            <NodeOverlayNote tone="destructive">{data.error}</NodeOverlayNote>
          ) : null}
        </NodeContent>
      </CanvasNode>
      <PortHandle
        type="source"
        position={Position.Right}
        id={SOURCE_NODE_IMAGE_OUTPUT_HANDLE}
        className="!size-3"
      />
    </div>
  );
}

/** A result thumbnail: hotlinked, small, never a drag target. */
export function SourceThumb({ src, alt }: { src: string; alt: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: hotlinked Unsplash CDN and Instagram covers.
    <img
      src={src}
      alt={alt}
      loading="lazy"
      draggable={false}
      className="aspect-square w-full rounded-sm bg-muted object-cover"
    />
  );
}
