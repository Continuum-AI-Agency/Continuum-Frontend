'use client';

// A Continuum Live module Jaina showed beside its answer (`show_modules`). The Backend read the
// module and froze its envelope into the block, so the answer draws exactly the figures its prose
// quotes; the body is the Live archetype renderer the canvas uses (`ArchetypeBody`), under the
// forms context it needs. When the same read landed on the brand's Live canvas, "Ver en Live"
// opens it there. A module the person asked to see as a table (`view: 'data'`) opens on its rows
// instead of its chart.
//
// The Continuum Live chat never renders this block: its answer stays a short receipt and the
// modules appear on the canvas (owner, 2026-12-09).

import type { LiveModule } from '@continuum/contracts';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useMemo } from 'react';
import { SquareArrowOutUpRight } from '@/components/icons';
import { ArchetypeBody } from '@/components/live/archetypes/ArchetypeBody';
import { FormsProvider } from '@/components/live/forms/FormsProvider';
import { buttonVariants } from '@/components/ui/button';
import type { LiveModuleBlockV2 } from '@/lib/jaina/schemas';
import { cn } from '@/lib/utils';
import { useAnswerLanguage } from '../answerLanguageContext';
import { JAINA_TYPE } from '../reading';
import { BlockHeading } from './BlockHeading';
import { JAINA_MODULE } from './modules';

type LiveModuleBlockProps = { block: LiveModuleBlockV2; isStreaming: boolean };

const SEE_IN_LIVE = { es: 'Ver en Live', en: 'See in Live' } as const;

/** The block as the module the Live renderers draw. Nothing here is persisted or sent. */
export function liveModuleOf(block: LiveModuleBlockV2): LiveModule {
  const at = block.envelope.asOf ?? '';
  return {
    id: block.canvas_module_id ?? `jaina-${block.block_id}`,
    brandId: '',
    canvasId: null,
    type: block.live_type,
    archetype: block.archetype,
    title: block.title,
    reason: block.reason,
    origin: 'jaina',
    sessionRef: null,
    params: block.params,
    spec: block.spec,
    envelope: block.envelope,
    zone: 'focus',
    size: block.size,
    pinned: false,
    locked: true,
    state: 'active',
    turn: 0,
    createdAt: at,
    updatedAt: at,
    seq: 0,
  };
}

export default function LiveModuleBlock({ block }: LiveModuleBlockProps) {
  const language = useAnswerLanguage();
  const uiLocale = useLocale();
  const module = useMemo(() => liveModuleOf(block), [block]);
  const modules = useMemo(() => [module], [module]);
  return (
    <section
      className={cn(JAINA_MODULE.neutral, 'min-w-0')}
      data-jaina-module
      data-live-type={block.live_type}
      data-testid="jaina-live-module"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <BlockHeading title={block.title} provenance={block.provenance} className="mb-0" />
          {block.window_label ? (
            <p className={cn(JAINA_TYPE.label, 'text-muted-foreground')}>{block.window_label}</p>
          ) : null}
        </div>
        {block.canvas_module_id ? (
          <Link
            className={buttonVariants({
              variant: 'ghost',
              size: 'sm',
              className: 'h-7 shrink-0 gap-1.5',
            })}
            data-module-id={block.canvas_module_id}
            data-testid="jaina-live-module-open"
            href={`/${uiLocale}/dashboard`}
          >
            <SquareArrowOutUpRight className="size-3.5" aria-hidden="true" />
            {SEE_IN_LIVE[language]}
          </Link>
        ) : null}
      </div>
      <FormsProvider modules={modules}>
        <ArchetypeBody
          className="mt-3"
          module={module}
          view={block.view === 'data' ? 'data' : 'auto'}
        />
      </FormsProvider>
    </section>
  );
}
