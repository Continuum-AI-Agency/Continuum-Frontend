'use client';

// <RecipeHighlight module> — the module that just changed glows for LIVE_RECIPE_HIGHLIGHT_MS (F07:
// "el Module afectado se ilumina por 1 a 2 segundos"). It watches the module's statement (catalog
// type + params) and lights up whenever that statement changes after the first render, whoever
// changed it: a Recipe chip, an undo, a rewritten question, or an agent transforming it in place.
// A refresh that only re-reads the same statement does not glow. Reduced motion: a still ring.

import { LIVE_RECIPE_HIGHLIGHT_MS, type LiveModule } from '@continuum/contracts';
import { motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const signatureOf = (module: Pick<LiveModule, 'type' | 'params'>) =>
  `${module.type}|${JSON.stringify(
    Object.keys(module.params)
      .sort()
      .map((key) => [key, module.params[key]]),
  )}`;

/** True for LIVE_RECIPE_HIGHLIGHT_MS after the module's statement changes. */
export function useRecipeHighlight(module: Pick<LiveModule, 'id' | 'type' | 'params'>): boolean {
  const signature = signatureOf(module);
  const previous = useRef<{ id: string; signature: string } | null>(null);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const held = previous.current;
    previous.current = { id: module.id, signature };
    if (!held || held.id !== module.id || held.signature === signature) return;
    setLit(true);
    const timer = setTimeout(() => setLit(false), LIVE_RECIPE_HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [module.id, signature]);
  return lit;
}

export function RecipeHighlight({
  module,
  children,
  className,
}: {
  module: Pick<LiveModule, 'id' | 'type' | 'params'>;
  children: ReactNode;
  className?: string;
}) {
  const lit = useRecipeHighlight(module);
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn(
        'h-full min-w-0 rounded-xl',
        reduce && lit && 'ring-2 ring-primary/60',
        className,
      )}
      data-testid="recipe-highlight"
      data-highlighted={lit ? 'true' : 'false'}
      animate={
        reduce
          ? undefined
          : {
              boxShadow: lit
                ? '0 0 0 2px var(--color-primary), 0 0 24px 2px color-mix(in oklab, var(--color-primary) 35%, transparent)'
                : '0 0 0 0px transparent, 0 0 0px 0px transparent',
            }
      }
      transition={{ duration: lit ? 0.25 : 0.6, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}
