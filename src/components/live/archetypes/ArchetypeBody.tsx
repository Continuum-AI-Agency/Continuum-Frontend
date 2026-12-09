'use client';

// <ArchetypeBody module={m}/> — the body of a Live module: the archetype's renderer when the
// envelope is ready, or the honest state when it is not (pending skeleton, missing with its fix,
// unavailable with its reason). The frame around it (title, reason, origin, menu) is the shell's
// <LiveModuleFrame>. The body is a size container, so a renderer lays itself out against the
// width it actually has, and `size` (the module's grid footprint) decides how much it shows.

import type { LiveModule } from '@continuum/contracts';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { LIVE_ARCHETYPES } from './registry';
import { InvalidState, MissingState, PendingState, UnavailableState } from './states';
import type { ArchetypeSize } from './types';

export type ArchetypeBodyProps = {
  module: LiveModule;
  /** The footprint to draw for; the module's own size when omitted. */
  size?: ArchetypeSize;
  className?: string;
};

function Body({ module, size }: { module: LiveModule; size: ArchetypeSize }) {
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
      const Renderer = LIVE_ARCHETYPES[module.archetype];
      return <Renderer data={envelope.data} module={module} size={size} />;
    }
  }
}

export function ArchetypeBody({ module, size, className }: ArchetypeBodyProps) {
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
        <Body module={module} size={drawn} />
      </motion.div>
    </div>
  );
}
