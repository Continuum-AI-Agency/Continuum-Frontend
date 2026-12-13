'use client';

// <ArchetypeBody module={m}/> — the body of a Live module: the archetype's renderer when the
// envelope is ready, or the honest state when it is not (pending skeleton, missing with its fix,
// unavailable with its reason). The frame around it (title, reason, origin, menu) is the shell's
// <LiveModuleFrame>. The body is a size container, so a renderer lays itself out against the
// width it actually has, and `size` (the module's grid footprint) decides how much it shows.

import type { LiveModule } from '@continuum/contracts';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { useFormFor } from '../forms/FormsProvider';
import { shapeOf } from '../forms/shape';
import { VisualCard } from '../forms/VisualCard';
import { BodyBoundary } from './BodyBoundary';
import { LIVE_ARCHETYPES, preloadArchetype } from './registry';
import { InvalidState, MissingState, PendingState, UnavailableState } from './states';
import type { ArchetypeSize } from './types';

export type ArchetypeBodyProps = {
  module: LiveModule;
  /** The footprint to draw for; the module's own size when omitted. */
  size?: ArchetypeSize;
  /** `data` draws the archetype's own renderer even when a visual form could draw the module
   *  (a data-first surface, or a test of the renderer itself). */
  view?: 'auto' | 'data';
  className?: string;
};

function Body({
  module,
  size,
  view,
}: {
  module: LiveModule;
  size: ArchetypeSize;
  view: 'auto' | 'data';
}) {
  const { envelope } = module;
  switch (envelope.status) {
    case 'pending':
      return <PendingState archetype={module.archetype} envelope={envelope} size={size} />;
    case 'missing':
      return <MissingState envelope={envelope} module={module} />;
    case 'unavailable':
      return <UnavailableState envelope={envelope} module={module} />;
    default: {
      if (envelope.data === undefined) return <InvalidState />;
      if (view === 'data') {
        const Renderer = LIVE_ARCHETYPES[module.archetype];
        return <Renderer data={envelope.data} module={module} size={size} />;
      }
      return <ReadyBody data={envelope.data} module={module} size={size} />;
    }
  }
}

// A ready module draws as a visual form when its payload has a shape one can draw; the archetype's
// own renderer is then the card's data view ("Ver datos"). Otherwise the renderer draws as before.
function ReadyBody({
  module,
  data,
  size,
}: {
  module: LiveModule;
  data: unknown;
  size: ArchetypeSize;
}) {
  const shape = useMemo(() => shapeOf(module.archetype, data), [module.archetype, data]);
  const form = useFormFor(module.id, shape);
  // The form draws now; its data view ("Ver datos") loads behind it so the flip is instant.
  useEffect(() => {
    preloadArchetype(module.archetype).catch(() => undefined);
  }, [module.archetype]);
  const Renderer = LIVE_ARCHETYPES[module.archetype];
  const dataView = <Renderer data={data} module={module} size={size} />;
  if (!form || !shape) return dataView;
  return <VisualCard dataView={dataView} form={form} module={module} shape={shape} size={size} />;
}

export function ArchetypeBody({ module, size, view = 'auto', className }: ArchetypeBodyProps) {
  const drawn = size ?? module.size;
  const reduce = useReducedMotion();
  // The first draw is never faded (server markup and the first paint show the body at once);
  // only a later change of what the module draws is.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  return (
    <div
      className={cn('@container/body min-w-0', className)}
      data-body-archetype={module.archetype}
      data-body-size={drawn}
      data-envelope-status={module.envelope.status}
      data-module-id={module.id}
      data-module-type={module.type}
    >
      {/* Keyed by what the module is drawing: when a pending module lands, or a refresh changes
          its archetype, the new body fades in where the old one was instead of jumping. */}
      <motion.div
        animate={{ opacity: 1 }}
        initial={reduce || !mounted.current ? false : { opacity: 0 }}
        key={`${module.envelope.status}:${module.archetype}`}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <BodyBoundary
          fallback={<InvalidState />}
          moduleType={module.type}
          resetKey={module.envelope}
        >
          <Body module={module} size={drawn} view={view} />
        </BodyBoundary>
      </motion.div>
    </div>
  );
}
