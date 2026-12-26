'use client';

import { type ChatMediaRef, chatMediaRefKey, chatMediaRefSchema } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type PointerEvent, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { AgentMentionReference } from '@/lib/agent-references';
import { useChatMediaTiles } from '@/lib/media/chatMediaRefs';
import {
  clampRegion,
  pointIn,
  type ReferenceRegion,
  readRegion,
  regionBetween,
} from './workingContextModel';

const REGION_FIELDS = [
  { field: 'x', label: 'workingRegionLeft' },
  { field: 'y', label: 'workingRegionTop' },
  { field: 'width', label: 'workingRegionWidth' },
  { field: 'height', label: 'workingRegionHeight' },
] as const;

const WHOLE_IMAGE: ReferenceRegion = { x: 0, y: 0, width: 1, height: 1 };

function metadataText(reference: AgentMentionReference, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = reference.metadata?.[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

/** What the signer can turn into a still when the reference's own URL is gone or lapsed. */
function signableRef(reference: AgentMentionReference): ChatMediaRef[] {
  const candidate =
    reference.type === 'media_asset'
      ? { type: 'library', assetId: metadataText(reference, 'assetId') ?? reference.id }
      : reference.type === 'draft'
        ? { type: 'draft', draftId: reference.id }
        : null;
  const parsed = chatMediaRefSchema.safeParse(candidate);
  return parsed.success ? [parsed.data] : [];
}

function usePreview(brandId: string, reference: AgentMentionReference) {
  const own = metadataText(reference, 'previewUrl', 'thumbnailUrl', 'signedUrl');
  const [failed, setFailed] = useState<readonly string[]>([]);
  const usable = own && !failed.includes(own) ? own : null;
  const refs = signableRef(reference);
  const { tiles } = useChatMediaTiles(brandId, refs, { enabled: !usable });
  const tile = refs[0] ? tiles.get(chatMediaRefKey(refs[0])) : undefined;
  const signed = tile?.thumbUrl ?? tile?.posterUrl ?? null;
  const isVideo = metadataText(reference, 'previewKind', 'kind', 'outputKind') === 'video';
  return {
    url: usable ?? (signed && !failed.includes(signed) ? signed : null),
    // A video's still is an <img>; only its own URL needs a player.
    isPlayable: isVideo && Boolean(usable),
    isVideo,
    onError: (url: string) => setFailed((current) => [...current, url]),
  };
}

function RegionImage({
  url,
  name,
  region,
  disabled,
  onChange,
  onError,
}: {
  url: string;
  name: string;
  region: ReferenceRegion | null;
  disabled: boolean;
  onChange: (region: ReferenceRegion) => void;
  onError: () => void;
}) {
  const t = useTranslations('organic');
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drawing, setDrawing] = useState<ReferenceRegion | null>(null);
  const shown = drawing ?? region;

  const regionTo = (event: PointerEvent<HTMLElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return start.current
      ? regionBetween(start.current, pointIn(bounds, event.clientX, event.clientY))
      : null;
  };
  const stop = () => {
    start.current = null;
    setDrawing(null);
  };

  return (
    <fieldset
      aria-label={t('workingRegionCanvas', { name })}
      className={`relative m-0 mx-auto w-fit min-w-0 max-w-full select-none overflow-hidden rounded-lg border-0 p-0 ${disabled ? '' : 'cursor-crosshair touch-none'}`}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const bounds = event.currentTarget.getBoundingClientRect();
        start.current = pointIn(bounds, event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (start.current) setDrawing(regionTo(event));
      }}
      onPointerUp={(event) => {
        const drawn = regionTo(event);
        stop();
        if (drawn && !disabled) onChange(drawn);
      }}
      onPointerCancel={stop}
    >
      {/* biome-ignore lint/performance/noImgElement: arbitrary signed and data URLs */}
      <img
        src={url}
        alt={name}
        draggable={false}
        onError={onError}
        className="block max-h-[50dvh] max-w-full"
      />
      {shown && (
        <div
          aria-hidden
          data-testid="working-region"
          className="pointer-events-none absolute border-2 border-primary bg-primary/15 outline-1 outline-background"
          style={{
            left: `${shown.x * 100}%`,
            top: `${shown.y * 100}%`,
            width: `${shown.width * 100}%`,
            height: `${shown.height * 100}%`,
          }}
        />
      )}
    </fieldset>
  );
}

function PercentField({
  label,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  /** 0..1, or null before there is a region. */
  value: number | null;
  disabled: boolean;
  onCommit: (value: number) => void;
}) {
  const id = useId();
  // Text while typing; committed on blur, so a half-typed number never moves the region.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </label>
      <Input
        id={id}
        type="number"
        min={0}
        max={100}
        step="any"
        inputSize="sm"
        value={draft ?? (value === null ? '' : String(Math.round(value * 1000) / 10))}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        onBlur={() => {
          setDraft(null);
          if (draft?.trim() && Number.isFinite(Number(draft))) onCommit(Number(draft) / 100);
        }}
      />
    </div>
  );
}

/** The same region as numbers: the keyboard's way to draw, and the exact one. */
function RegionFields({
  region,
  disabled,
  onChange,
}: {
  region: ReferenceRegion | null;
  disabled: boolean;
  onChange: (region: ReferenceRegion | undefined) => void;
}) {
  const t = useTranslations('organic');
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {REGION_FIELDS.map(({ field, label }) => (
          <PercentField
            key={field}
            label={t(label)}
            value={region?.[field] ?? null}
            disabled={disabled}
            onCommit={(value) =>
              onChange(clampRegion({ ...(region ?? WHOLE_IMAGE), [field]: value }))
            }
          />
        ))}
      </div>
      {region && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          disabled={disabled}
          onClick={() => onChange(undefined)}
        >
          {t('workingRegionClear')}
        </Button>
      )}
    </div>
  );
}

export function ReferenceInspector({
  brandId,
  reference,
  kind,
  disabled,
  onRegionChange,
  onClose,
}: {
  brandId: string;
  reference: AgentMentionReference;
  /** The reference's type, already in the reader's language. */
  kind: string;
  disabled: boolean;
  onRegionChange: (region: ReferenceRegion | undefined) => void;
  onClose: () => void;
}) {
  const t = useTranslations('organic');
  const { url, isPlayable, isVideo, onError } = usePreview(brandId, reference);
  const region = readRegion(reference);
  const canDraw = Boolean(url) && !isVideo;
  const detail = metadataText(reference, 'text', 'description', 'captionPreview', 'summary');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-words pr-8 leading-snug">{reference.label}</DialogTitle>
          <DialogDescription>{canDraw ? t('workingRegionHint', { kind }) : kind}</DialogDescription>
        </DialogHeader>
        {url && isPlayable ? (
          // biome-ignore lint/a11y/useMediaCaption: a silent look at the reader's own draft media
          <video
            src={url}
            controls
            muted
            playsInline
            preload="metadata"
            onError={() => onError(url)}
            className="mx-auto max-h-[50dvh] max-w-full rounded-lg"
          />
        ) : url && isVideo ? (
          // biome-ignore lint/performance/noImgElement: a short-lived signed still
          <img
            src={url}
            alt={reference.label}
            onError={() => onError(url)}
            className="mx-auto max-h-[50dvh] max-w-full rounded-lg"
          />
        ) : url ? (
          <RegionImage
            url={url}
            name={reference.label}
            region={region}
            disabled={disabled}
            onChange={onRegionChange}
            onError={() => onError(url)}
          />
        ) : (
          <p className="rounded-lg bg-muted px-3 py-6 text-center text-muted-foreground text-xs">
            {t('workingNoPreview')}
          </p>
        )}
        {(canDraw || region) && (
          <RegionFields region={region} disabled={disabled} onChange={onRegionChange} />
        )}
        {detail && (
          <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-muted-foreground text-xs">
            {detail}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
