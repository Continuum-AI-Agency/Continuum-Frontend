'use client';

// The one frame around every canvas node.
//
// The node body keeps its own controls; the shell owns what every node shares and what a
// run writes onto it: a status rail along the top edge, the last run's cost, the strip of
// output versions with a compare view, the Library strip, and the typed handles (through
// the NodeShellContext PortHandle reads). Zoomed out past CARD_ZOOM, the body is not
// mounted at all: the node is a card (title, thumbnail, status) sized to the box the body
// last measured, carrying the same handles at the same places so every edge stays put.
//
// Everything here reads THIS node's props: a run's status arrives as node data
// (serverRunProgress), never from a global, and the one store subscription (the zoom
// threshold) is a boolean that changes only when the viewport crosses it.

import {
  getStudioPortMetadata,
  STUDIO_NODE_REGISTRY,
  type StudioNodeType,
} from '@continuum/contracts';
import { type NodeProps, Position, type ReactFlowState, useStore } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import {
  type ComponentType,
  type KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ChevronLeft, ChevronRight, Columns2, X } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useStudioMetadata } from '../hooks/useStudioMetadata';
import { LibraryNodeStatus } from '../library/LibraryNodeStatus';
import { NodeShellContext } from '../nodes/nodeShellContext';
import { PortHandle } from '../nodes/PortHandle';
import { PipelinePortMarks } from '../nodes/pipeline/PipelinePortBadge';
import { PhotoCredit } from '../nodes/ReferenceCaption';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { resignCanvasNodes } from '../utils/resignCanvasNodes';
import '../styles/nodeShell.css';

/** Below this zoom a node's body is unreadable, so it is not drawn: the card stands in. */
export const CARD_ZOOM = 0.4;
const isZoomedOut = (state: ReactFlowState): boolean => state.transform[2] < CARD_ZOOM;

type NodeData = Record<string, unknown>;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

// ── Status ────────────────────────────────────────────────────────────────────────────

export type NodeShellStatus = 'idle' | 'queued' | 'running' | 'done' | 'error';

/** The node's run status, from the runtime keys a run writes onto it. */
export function nodeShellStatus(data: NodeData): NodeShellStatus {
  // A failure survives its toast: a run that failed is not a node nobody has run yet.
  if (text(data.error) || isRecord(data.uiFailure)) return 'error';
  if (data.isExecuting === true) return data.runPhase === 'queued' ? 'queued' : 'running';
  if (data.isComplete === true) return 'done';
  return 'idle';
}

/** Credits the node's last run charged, when the run reported a share for it. */
export function nodeRunCredits(data: NodeData): number | null {
  const cost = data.runCost as { credits?: unknown } | null | undefined;
  return typeof cost?.credits === 'number' ? cost.credits : null;
}

const STATUS_LABEL_KEY = {
  queued: 'queued_661ff40a',
  running: 'running_f4ccae29',
  done: 'done_11a6767d',
  error: 'error_54a0e8c1',
} as const satisfies Record<Exclude<NodeShellStatus, 'idle'>, string>;

function StatusRail({ status, error }: { status: NodeShellStatus; error?: string }) {
  const translateUi = useUiTranslations('studio');
  if (status === 'idle') return null;
  return (
    <div
      data-slot="node-status-rail"
      data-status={status}
      className="node-shell-rail"
      title={error}
    >
      <span className="sr-only">{translateUi(STATUS_LABEL_KEY[status])}</span>
    </div>
  );
}

// ── Output versions ───────────────────────────────────────────────────────────────────

export type OutputVersion = {
  id: string;
  kind: 'image' | 'video';
  /** A signed URL, when the node already holds one for this version. */
  url?: string;
  storagePath?: string;
  bucket?: string;
  assetId?: string;
  assetVersionId?: string;
};

type OmniVariationLike = {
  id?: unknown;
  status?: unknown;
  videoUrl?: unknown;
  storagePath?: unknown;
  bucket?: unknown;
  interactionId?: unknown;
};

/**
 * The outputs this node holds, oldest first, and which one is active (what flows
 * downstream). An Omni node's finished variations; any other node's `outputVersions`,
 * one per output a run filed into it. A node with one output has no versions to step.
 */
export function outputVersionsOf(
  type: string,
  data: NodeData,
): { versions: OutputVersion[]; active: number } {
  if (type === 'omniGen') {
    const variations = (Array.isArray(data.variations) ? data.variations : []).filter(
      (entry): entry is OmniVariationLike => isRecord(entry) && entry.status === 'done',
    );
    const versions = variations.flatMap((entry): OutputVersion[] => {
      const id = text(entry.id);
      return id
        ? [
            {
              id,
              kind: 'video',
              url: text(entry.videoUrl),
              storagePath: text(entry.storagePath),
              bucket: text(entry.bucket),
            },
          ]
        : [];
    });
    const active = versions.findIndex((version) => version.id === data.activeVariationId);
    return { versions, active: active === -1 ? versions.length - 1 : active };
  }

  const versions = (Array.isArray(data.outputVersions) ? data.outputVersions : []).flatMap(
    (entry): OutputVersion[] => {
      if (!isRecord(entry)) return [];
      const storagePath = text(entry.storagePath);
      const kind = entry.kind === 'video' ? 'video' : entry.kind === 'image' ? 'image' : null;
      if (!storagePath || !kind) return [];
      return [
        {
          id: storagePath,
          kind,
          storagePath,
          bucket: text(entry.bucket),
          assetId: text(entry.assetId),
          assetVersionId: text(entry.assetVersionId),
        },
      ];
    },
  );
  const activePath = text(data.generatedImageStoragePath) ?? text(data.generatedVideoStoragePath);
  const active = versions.findIndex((version) => version.storagePath === activePath);
  return { versions, active: active === -1 ? versions.length - 1 : active };
}

/**
 * The data that makes `version` the node's active output: the durable output fields a
 * downstream node and a run read, with the signed URL cleared so it is minted fresh.
 */
export function activateVersionPatch(type: string, data: NodeData, version: OutputVersion) {
  if (type === 'omniGen') {
    const variation = (Array.isArray(data.variations) ? data.variations : []).find(
      (entry): entry is OmniVariationLike => isRecord(entry) && entry.id === version.id,
    );
    return {
      activeVariationId: version.id,
      generatedVideo: version.url,
      generatedVideoUrl: version.url,
      generatedVideoStoragePath: version.storagePath,
      generatedVideoBucket: version.bucket,
      previousInteractionId: variation?.interactionId,
    };
  }
  const prefix = version.kind === 'image' ? 'generatedImage' : 'generatedVideo';
  return {
    [prefix]: undefined,
    [`${prefix}Url`]: undefined,
    [`${prefix}StoragePath`]: version.storagePath,
    [`${prefix}Bucket`]: version.bucket,
    renderOutputAssetId: version.assetId,
    renderOutputAssetVersionId: version.assetVersionId,
    assetId: version.assetId,
    assetVersionId: version.assetVersionId,
  };
}

const previewUrlOf = (data: NodeData, kind: OutputVersion['kind']): string | undefined =>
  kind === 'image'
    ? (text(data.generatedImageUrl) ?? text(data.generatedImage))
    : (text(data.generatedVideoUrl) ?? text(data.generatedVideo));

/** The node with `version` active, its output URL signed. */
async function nodeWithVersion(
  node: { id: string; type: string; data: NodeData },
  version: OutputVersion,
  brandId: string | undefined,
): Promise<StudioNode> {
  const moved = {
    id: node.id,
    type: node.type,
    position: { x: 0, y: 0 },
    data: { ...node.data, ...activateVersionPatch(node.type, node.data, version) },
  } as StudioNode;
  if (version.url) return moved;
  const [signed] = await resignCanvasNodes([moved], brandId);
  return signed ?? moved;
}

function VersionMedia({
  kind,
  url,
  label,
}: {
  kind: OutputVersion['kind'];
  url?: string;
  label: string;
}) {
  if (!url) return <div className="size-full bg-muted" aria-label={label} role="img" />;
  return kind === 'image' ? (
    <img src={url} alt={label} className="size-full object-contain" draggable={false} />
  ) : (
    <video
      src={url}
      aria-label={label}
      className="size-full object-contain"
      muted
      loop
      autoPlay
      playsInline
    />
  );
}

/** Two versions over each other, a wipe between them (FLORA's compare slider). */
function CompareView({
  node,
  versions,
  active,
  onClose,
}: {
  node: { id: string; type: string; data: NodeData };
  versions: OutputVersion[];
  active: number;
  onClose: () => void;
}) {
  const translateUi = useUiTranslations('studio');
  const brandId = useStudioStore((state) => state.brandId);
  const [against, setAgainst] = useState(
    active > 0 ? active - 1 : Math.min(1, versions.length - 1),
  );
  const [wipe, setWipe] = useState(50);
  const [againstUrl, setAgainstUrl] = useState<string | undefined>();
  const version = versions[active];
  const other = versions[against];

  useEffect(() => {
    let live = true;
    setAgainstUrl(other.url);
    if (!other.url) {
      void nodeWithVersion(node, other, brandId).then((signed) => {
        if (live) setAgainstUrl(previewUrlOf(signed.data as NodeData, other.kind));
      });
    }
    return () => {
      live = false;
    };
  }, [brandId, node, other]);

  const step = (delta: number) =>
    setAgainst((index) => {
      let next = (index + delta + versions.length) % versions.length;
      if (next === active) next = (next + delta + versions.length) % versions.length;
      return next;
    });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
  };

  const activeLabel = translateUi('version_value0_8d2c1f4a', { value0: active + 1 });
  const againstLabel = translateUi('version_value0_8d2c1f4a', { value0: against + 1 });

  return (
    <section
      aria-label={translateUi('compare_versions_4b7e0c92')}
      onKeyDown={onKeyDown}
      className="nodrag nowheel nopan absolute bottom-full left-0 z-20 mb-8 w-[max(100%,20rem)] overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
    >
      <div className="relative aspect-video w-full bg-muted">
        <div className="absolute inset-0">
          <VersionMedia
            kind={version.kind}
            url={previewUrlOf(node.data, version.kind) ?? version.url}
            label={activeLabel}
          />
        </div>
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - wipe}% 0 0)` }}>
          <VersionMedia kind={other.kind} url={againstUrl} label={againstLabel} />
        </div>
        <div
          className="pointer-events-none absolute inset-y-0 w-px bg-foreground/70"
          style={{ left: `${wipe}%` }}
        />
      </div>
      <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs">
        <button
          type="button"
          className="node-shell-icon-button"
          aria-label={translateUi('previous_version_2f6a9d31')}
          onClick={() => step(-1)}
        >
          <ChevronLeft className="size-3.5" aria-hidden />
        </button>
        <span className="font-mono tabular-nums text-muted-foreground">{againstLabel}</span>
        <button
          type="button"
          className="node-shell-icon-button"
          aria-label={translateUi('next_version_7c1e5b08')}
          onClick={() => step(1)}
        >
          <ChevronRight className="size-3.5" aria-hidden />
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={wipe}
          onChange={(event) => setWipe(Number(event.target.value))}
          aria-label={translateUi('wipe_between_versions_9e3d7a15')}
          className="mx-1 h-1 min-w-0 flex-1 accent-primary"
        />
        <span className="font-mono tabular-nums text-muted-foreground">{activeLabel}</span>
        <button
          type="button"
          className="node-shell-icon-button"
          aria-label={translateUi('close_compare_1a8f4c62')}
          onClick={onClose}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
    </section>
  );
}

/** ←/→ steps the active output; the active one is what flows downstream. */
function VersionStrip({ node }: { node: { id: string; type: string; data: NodeData } }) {
  const translateUi = useUiTranslations('studio');
  const [comparing, setComparing] = useState(false);
  const { versions, active } = useMemo(() => outputVersionsOf(node.type, node.data), [node]);

  const activate = useCallback(
    async (index: number) => {
      const version = versions[index];
      if (!version || index === active) return;
      const { brandId, updateNodeData, triggerSave } = useStudioStore.getState();
      const next = await nodeWithVersion(node, version, brandId);
      updateNodeData(node.id, next.data);
      triggerSave();
    },
    [active, node, versions],
  );

  if (versions.length < 2) return null;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    // Arrow keys on a focused strip step versions; they must not also nudge the node.
    event.preventDefault();
    event.stopPropagation();
    void activate(active + (event.key === 'ArrowLeft' ? -1 : 1));
  };

  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: a toolbar of buttons, not a fieldset of inputs. */}
      <div
        role="group"
        aria-label={translateUi('output_versions_6d0b2e47')}
        onKeyDown={onKeyDown}
        className="nodrag flex items-center gap-0.5"
      >
        <button
          type="button"
          className="node-shell-icon-button"
          aria-label={translateUi('previous_version_2f6a9d31')}
          disabled={active === 0}
          onClick={() => void activate(active - 1)}
        >
          <ChevronLeft className="size-3.5" aria-hidden />
        </button>
        <span className="font-mono tabular-nums" aria-live="polite">
          {translateUi('value0_of_value1_3b9e6f20', {
            value0: active + 1,
            value1: versions.length,
          })}
        </span>
        <button
          type="button"
          className="node-shell-icon-button"
          aria-label={translateUi('next_version_7c1e5b08')}
          disabled={active === versions.length - 1}
          onClick={() => void activate(active + 1)}
        >
          <ChevronRight className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          className="node-shell-icon-button"
          aria-label={translateUi('compare_versions_4b7e0c92')}
          aria-pressed={comparing}
          onClick={() => setComparing((open) => !open)}
        >
          <Columns2 className="size-3.5" aria-hidden />
        </button>
      </div>
      {comparing ? (
        <CompareView
          node={node}
          versions={versions}
          active={active}
          onClose={() => setComparing(false)}
        />
      ) : null}
    </>
  );
}

/** The row above the node: what the run is doing to it, what it cost, which output is live. */
function NodeMeta({
  node,
  status,
}: {
  node: { id: string; type: string; data: NodeData };
  status: NodeShellStatus;
}) {
  const translateUi = useUiTranslations('studio');
  const credits = nodeRunCredits(node.data);
  const showLabel = status === 'queued' || status === 'running' || status === 'error';
  const hasVersions = outputVersionsOf(node.type, node.data).versions.length > 1;
  if (!showLabel && credits === null && !hasVersions) return null;

  return (
    <div
      data-slot="node-shell-meta"
      className="pointer-events-auto absolute inset-x-0 bottom-full mb-1 flex h-6 items-center gap-2 text-2xs text-muted-foreground"
    >
      {showLabel ? (
        <span
          data-status={status}
          className="node-shell-status-label"
          title={text(node.data.error)}
        >
          {translateUi(STATUS_LABEL_KEY[status as 'queued' | 'running' | 'error'])}
        </span>
      ) : null}
      <span className="flex-1" />
      {credits !== null ? (
        <span
          className="font-mono tabular-nums"
          title={translateUi('last_run_cost_value0_credits_0c5d8e31', { value0: credits })}
        >
          {translateUi('value0_cr_4e2a9b16', { value0: credits })}
        </span>
      ) : null}
      {hasVersions ? <VersionStrip node={node} /> : null}
    </div>
  );
}

// ── Zoomed-out card ───────────────────────────────────────────────────────────────────

const THUMBNAIL_KEYS = [
  'generatedImageUrl',
  'generatedImage',
  'image',
  'thumbnailUrl',
  'posterUrl',
  'previewUrl',
] as const;

/** The image the card shows: the node's output, else its reference. Never a video. */
export function nodeThumbnail(data: NodeData, type = 'image'): string | undefined {
  for (const key of THUMBNAIL_KEYS) {
    const value = text(data[key]);
    if (value && !value.startsWith('blob:')) return value;
  }
  const source = text(data.sourceUrl);
  return type === 'image' && !source?.startsWith('blob:') ? source : undefined;
}

/** The node's own name, else its type's. */
export function useNodeShellTitle(type: string, data: NodeData): string {
  const metadata = useStudioMetadata();
  const label = text(data.label)?.trim();
  if (label) return label;
  return metadata(STUDIO_NODE_REGISTRY[type as StudioNodeType]?.label ?? type);
}

const FALLBACK_CARD = { width: 240, height: 160 };

/** What a node draws on its zoomed-out card instead of a thumbnail, at card scale. */
export type NodeCardBody = ComponentType<{ data: NodeData }>;

/**
 * The node at a distance: title, thumbnail and status, in the box the body last measured.
 *
 * The handles are the body's own, read from the node's measured internals and drawn where
 * the body drew them, so edges do not jump and nothing re-measures at the threshold. A
 * node first mounted zoomed out has no measured handles yet; it draws its ports from the
 * contracts metadata instead, inputs left and outputs right.
 */
const NodeCard = memo(function NodeCard({
  id,
  type,
  data,
  selected,
  width,
  height,
  body: Body,
}: {
  id: string;
  type: string;
  data: NodeData;
  selected?: boolean;
  width?: number;
  height?: number;
  /** Drawn in place of the thumbnail by a node whose content is not a picture. */
  body?: NodeCardBody;
}) {
  const title = useNodeShellTitle(type, data);
  const handleBounds = useStore((state) => state.nodeLookup.get(id)?.internals.handleBounds);
  const status = nodeShellStatus(data);
  const thumbnail = nodeThumbnail(data, type);
  const credit =
    type === 'image' && thumbnail && isRecord(data.attribution) ? data.attribution : undefined;

  return (
    <div
      data-testid="node-card"
      data-status={status}
      className={cn(
        'node-shell-card relative rounded-2xl text-foreground',
        selected && 'outline-4 outline-offset-4 outline-primary',
      )}
      style={{ width: width || FALLBACK_CARD.width, height: height || FALLBACK_CARD.height }}
    >
      {credit?.provider === 'unsplash' &&
        typeof credit.photographerName === 'string' &&
        typeof credit.photographerUrl === 'string' &&
        typeof credit.sourceUrl === 'string' && (
          <div className="absolute inset-x-0 top-full mt-2 text-3xl">
            <PhotoCredit
              credit={{
                provider: 'unsplash',
                photographerName: credit.photographerName,
                photographerUrl: credit.photographerUrl,
                sourceUrl: credit.sourceUrl,
              }}
            />
          </div>
        )}
      {Body || thumbnail ? (
        <>
          <div
            data-slot="node-preview"
            className="absolute inset-0 overflow-hidden rounded-[inherit]"
          >
            {Body ? (
              <Body data={data} />
            ) : (
              <img
                src={thumbnail}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                className="size-full object-cover"
              />
            )}
          </div>
          <p className="node-shell-card-title pointer-events-none absolute inset-x-0 bottom-full mb-4 truncate text-3xl font-medium">
            {title}
          </p>
        </>
      ) : (
        <div className="flex size-full items-center justify-center overflow-hidden rounded-[inherit] border bg-card p-4">
          <p className="line-clamp-3 text-center text-3xl font-medium">{title}</p>
        </div>
      )}
      <StatusRail status={status} error={text(data.error)} />
      {(['input', 'output'] as const).map((direction) => {
        const side = direction === 'input' ? 'target' : 'source';
        const ports = getStudioPortMetadata({ id, type, data }, direction);
        const measured = handleBounds?.[side];
        if (measured?.length) {
          const byId = new Map(ports.map((port) => [port.id, port]));
          return measured.map((handle) => {
            const port = byId.get(handle.id ?? '');
            return (
              <PortHandle
                key={side + handle.id}
                id={handle.id ?? undefined}
                type={side}
                position={handle.position}
                nodeId={id}
                name={port?.name}
                dataType={port?.dataType}
                maxConnections={port?.maxConnections}
                style={{
                  left: handle.x,
                  top: handle.y,
                  width: handle.width,
                  height: handle.height,
                  right: 'auto',
                  bottom: 'auto',
                  transform: 'none',
                }}
              />
            );
          });
        }
        return ports.map((port, index) => (
          <PortHandle
            key={side + port.id}
            id={port.id}
            type={side}
            position={direction === 'input' ? Position.Left : Position.Right}
            nodeId={id}
            name={port.name}
            dataType={port.dataType}
            maxConnections={port.maxConnections}
            style={{ top: `${((index + 1) * 100) / (ports.length + 1)}%` }}
          />
        ));
      })}
    </div>
  );
});

// ── The shell ─────────────────────────────────────────────────────────────────────────

/**
 * Frames a node component in the shell. `library` adds the Library strip under nodes that
 * can hold Library media; `card` replaces the zoomed-out card's thumbnail.
 *
 * Memoized: React Flow hands every node a fresh props object, but the values in it only
 * change for the node that changed, so a shallow compare keeps every other node still.
 */
export function withNodeShell<P extends NodeProps>(
  Component: ComponentType<P>,
  { library = false, card }: { library?: boolean; card?: NodeCardBody } = {},
): ComponentType<P> {
  function NodeShell(props: P) {
    const compact = useStore(isZoomedOut);
    const data = props.data as NodeData;
    const node = useMemo(
      () => ({ id: props.id, type: props.type, data }),
      [props.id, props.type, data],
    );
    const status = nodeShellStatus(data);

    return (
      <NodeShellContext.Provider value={node}>
        {compact ? (
          <NodeCard
            id={props.id}
            type={props.type}
            data={data}
            selected={props.selected}
            width={props.width}
            height={props.height}
            body={card}
          />
        ) : (
          <>
            <Component {...props} />
            <StatusRail status={status} error={text(data.error)} />
            <NodeMeta node={node} status={status} />
            {library ? <LibraryNodeStatus nodeId={props.id} data={props.data} /> : null}
          </>
        )}
        <PipelinePortMarks node={node} compact={compact} />
      </NodeShellContext.Provider>
    );
  }
  NodeShell.displayName = `NodeShell(${Component.displayName ?? Component.name})`;
  return memo(NodeShell);
}
