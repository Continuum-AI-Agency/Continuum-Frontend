'use client';

import {
  type ActionId,
  type ActionInputModality,
  actionDef,
  studioNodeDefinition,
} from '@continuum/contracts';
import { useCommandState } from 'cmdk';
import { ArrowRight, Film, ImageIcon, Type, Volume2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactElement, type RefObject, useEffect, useState } from 'react';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { useStudioMetadata } from '../hooks/useStudioMetadata';
import type { AddNodeRow } from './addNodeCatalog';

const channels = {
  image: [ImageIcon, 'image_1aa4cb0b'],
  video: [Film, 'video_d534be82'],
  text: [Type, 'text_71988c4d'],
  audio: [Volume2, 'audio_bc1b8890'],
} as const;
const effects: Partial<Record<ActionId, string>> = {
  'image.blur': 'scale-110 blur-[3px]',
  'video.blur': 'scale-110 blur-[3px]',
  'image.grade': 'saturate-150 contrast-125 hue-rotate-15',
  'video.grade': 'saturate-150 contrast-125 hue-rotate-15',
  'image.tint': 'sepia',
  'image.filter': 'grayscale',
  'video.filter': 'grayscale',
  'image.flip': '-scale-x-100',
  'image.rotate': 'rotate-90',
  'image.crop': 'scale-150',
  'video.crop': 'scale-150',
  'image.pad': 'scale-75',
  'video.pad': 'scale-75',
  'image.upscale': '',
  'video.kenBurns': 'scale-125',
};

function Channel({ type }: { type: ActionInputModality }) {
  const t = useTranslations('studio');
  const [Icon, label] = channels[type];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="size-3.5" aria-hidden />
      {t(label)}
    </span>
  );
}

// An original sample stays local. Hover never resolves a private asset, starts a
// player or calls a model. The same artwork makes a visual change easy to read.
function Sample({
  effect = '',
  keyed = false,
  cutout = false,
  backgroundOnly = false,
}: {
  effect?: string;
  keyed?: boolean;
  cutout?: boolean;
  backgroundOnly?: boolean;
}) {
  return (
    <div
      className="relative aspect-square min-w-0 flex-1 overflow-hidden rounded-lg bg-muted"
      style={
        cutout
          ? {
              backgroundImage: 'repeating-conic-gradient(#cbd5e1 0% 25%, #f1f5f9 0% 50%)',
              backgroundSize: '14px 14px',
            }
          : undefined
      }
    >
      <svg aria-hidden="true" viewBox="0 0 120 120" className={'size-full ' + effect}>
        {!cutout &&
          (keyed ? (
            <path fill="#34cd64" d="M0 0H120V120H0Z" />
          ) : (
            <>
              <path fill="#ffd799" d="M0 0H120V120H0Z" />
              <circle fill="#fff6d2" cx="87" cy="30" r="17" />
              <path fill="#ffac75" d="M0 36L31 52 57 44 92 57 120 49V100H0Z" />
              <path fill="#5372a5" d="M0 41L30 56 63 64 89 58 120 41V107H0Z" />
              <path fill="#194890" d="M0 65H120V120H0Z" />
              <path stroke="#acc7de" d="M5 69h23m70 4h18M18 77h12m60-9h14M3 83h28" />
              <path fill="#e99164" d="M0 98L120 77V120H0Z" />
              <path fill="#ffbb85" d="M0 98L120 77V85L0 109Z" />
              <ellipse fill="#b3392a" cx="71" cy="95" rx="30" ry="4" transform="rotate(8 71 95)" />
            </>
          ))}
        {!backgroundOnly && (
          <g>
            <path fill="#102642" d="M40 21H62V37H40Z" />
            <path fill="#273f60" d="M42 22H47V34H42Z" />
            <path fill="#f9b342" d="M42 34H60V39H42Z" />
            <rect fill="#ff5029" x="29" y="38" width="44" height="58" rx="9" />
            <path
              fill="#bc321e"
              d="M63 38Q73 38 73 48V86Q73 96 63 96H40Q30 96 30 86V84Q33 91 42 91H58Q66 91 66 81V49Q66 41 63 38Z"
            />
            <path stroke="#ff9960" strokeWidth="2" fill="none" d="M33 62V48Q33 42 40 42H53" />
            <path fill="#fff4d3" d="M30 53H67V79H30Z" />
            <circle fill="#ed592e" cx="49" cy="62" r="5" />
            <path stroke="#142845" strokeWidth="1.5" d="M37 71h24m-20 3h16" />
          </g>
        )}
      </svg>
    </div>
  );
}

type Tool = Pick<AddNodeRow, 'type' | 'label' | 'desc' | 'actionId'>;
function Example({ tool }: { tool: Tool }) {
  const t = useTranslations('studio');
  const metadata = useStudioMetadata();
  const action = actionDef(tool.actionId);
  const id = action?.id;
  const key = id === 'image.chromaKey' || id === 'video.greenscreen';
  const remove =
    id === 'image.removeBackground' || id === 'image.cutout' || id === 'video.removeBackground';
  const video = tool.type === 'videoGen' || tool.type === 'timelineEditor';
  const inputs = action ? [...new Set(action.inputs.map((p) => p.modality))] : [];
  const output = action?.output ?? (video ? 'video' : 'image');
  const effect = id && effects[id];
  const layers =
    tool.type === 'layerEditor' || id === 'image.splitLayers' || id === 'image.layeredSvg';
  return (
    <div data-testid="tool-preview" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{metadata(tool.label)}</span>
        {(!action || key || remove || layers || effect !== undefined) && (
          <span className="text-xs text-muted-foreground">{t('toolIllustration')}</span>
        )}
      </div>
      {layers ? (
        <div className="flex items-center gap-1.5" aria-hidden>
          <Sample />
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
          <Sample backgroundOnly />
          <Sample cutout />
        </div>
      ) : key || remove || effect !== undefined ? (
        <div className="flex items-center gap-1.5">
          <Sample keyed={key} effect={id === 'image.upscale' ? 'blur-[1.5px]' : ''} />
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <Sample effect={effect} cutout={id === 'image.chromaKey' || remove} />
        </div>
      ) : !action ? (
        <div className="flex items-center gap-1.5" aria-hidden>
          {video ? (
            <>
              <Sample effect="-scale-x-100" />
              <Sample />
              <Sample effect="scale-125" />
            </>
          ) : (
            <>
              <Sample />
              <Sample effect="hue-rotate-[165deg]" />
            </>
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
        {inputs.map((type) => (
          <Channel key={type} type={type} />
        ))}
        {inputs.length > 0 && (
          <ArrowRight className="size-3.5 text-muted-foreground rtl:rotate-180" aria-hidden />
        )}
        <Channel type={output} />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {metadata(tool.desc ?? studioNodeDefinition(tool.type).description)}
      </p>
    </div>
  );
}

const flyout = 'pointer-events-none w-72 p-3';
export function GeneratorPreview({
  type,
  children,
}: {
  type: 'nanoGen' | 'videoGen';
  children: ReactElement;
}) {
  return (
    <HoverCard openDelay={160} closeDelay={60}>
      <HoverCardTrigger render={children} />
      <HoverCardContent side="right" align="start" collisionPadding={12} className={flyout}>
        <Example tool={{ type, label: studioNodeDefinition(type).label }} />
      </HoverCardContent>
    </HoverCard>
  );
}

// One subscriber for the whole palette. Moving between rows only updates this flyout.
export function PalettePreview({
  rows,
  anchor,
}: {
  rows: Map<string, AddNodeRow>;
  anchor: RefObject<HTMLElement | null>;
}) {
  const value = useCommandState((state) => state.value);
  const row = rows.get(value);
  const [active, setActive] = useState<AddNodeRow>();
  useEffect(() => {
    if (
      !row ||
      row.comingSoon ||
      !(
        row.actionId || ['nanoGen', 'videoGen', 'timelineEditor', 'layerEditor'].includes(row.type)
      ) ||
      !window.matchMedia('(min-width: 760px)').matches
    ) {
      setActive(undefined);
      return;
    }
    const timer = setTimeout(() => setActive(row), 140);
    return () => clearTimeout(timer);
  }, [row]);
  if (!active) return null;
  return (
    <HoverCard open>
      <HoverCardContent
        anchor={anchor}
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={12}
        className={flyout}
      >
        <Example tool={active} />
      </HoverCardContent>
    </HoverCard>
  );
}
