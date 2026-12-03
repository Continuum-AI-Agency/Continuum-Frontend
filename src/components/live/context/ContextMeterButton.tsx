'use client';

// The context meter in the Live header: a ring with the brand's context score. Pressing it opens
// "Complete your context". The score is the Backend's (criteria met over criteria that apply);
// while it loads the ring is empty, and when Live is not enabled for the brand it says so.

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useContextMeter } from './api';
import { ContextDrawer } from './ContextDrawer';
import { useContextCopy, useContextLocale } from './copy';

const RADIUS = 7;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function MeterRing({ score, className }: { score: number | null; className?: string }) {
  const filled = score === null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  return (
    <svg viewBox="0 0 18 18" className={cn('size-4 -rotate-90', className)} aria-hidden="true">
      <circle
        cx="9"
        cy="9"
        r={RADIUS}
        fill="none"
        strokeWidth="2.25"
        className="stroke-foreground/12"
      />
      <circle
        cx="9"
        cy="9"
        r={RADIUS}
        fill="none"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - filled)}
        className={cn(
          'transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none',
          score !== null && score >= 80
            ? 'stroke-emerald-600 dark:stroke-emerald-400'
            : 'stroke-primary',
        )}
      />
    </svg>
  );
}

export function ContextMeterButton({ brandId }: { brandId: string }) {
  const copy = useContextCopy();
  const locale = useContextLocale();
  const meter = useContextMeter(brandId, locale);
  const [open, setOpen] = useState(false);
  const score = meter.data?.meter.score ?? null;

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label={score === null ? copy.buttonUnavailable : copy.buttonAria(score)}
        data-testid="context-meter-button"
        data-score={score ?? undefined}
      >
        <MeterRing score={score} />
        <span>{copy.button}</span>
        <span className="tabular-nums text-muted-foreground">
          {score === null ? '—' : `${score}%`}
        </span>
      </Button>
      <ContextDrawer brandId={brandId} open={open} onOpenChange={setOpen} />
    </>
  );
}
