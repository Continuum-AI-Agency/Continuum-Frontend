'use client';

// F44 — the handoff: who hands over, who receives, notes; the Backend builds five saved canvases
// from the brand's real reads (state, running, risks, pending, context) and this panel lists them
// in reading order, each opening its canvas.

import type { HandoffPlan } from '@continuum/contracts';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useHandoff } from './api';
import { useAgencyCopy, useAgencyLocale } from './copy';

export type HandoffPanelProps = {
  brandId: string;
  onOpenCanvas: (canvasId: string) => void;
  className?: string;
};

export function HandoffStops({
  plan,
  onOpenCanvas,
}: {
  plan: HandoffPlan;
  onOpenCanvas: (canvasId: string) => void;
}) {
  const copy = useAgencyCopy();
  return (
    <ol className="flex flex-col gap-2" aria-label={plan.title}>
      {plan.canvases.map((canvas, index) => (
        <li
          key={canvas.key}
          data-testid="handoff-stop"
          className="flex items-start gap-3 rounded-lg border p-3"
        >
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">{copy.handoffStop(index + 1)}</p>
            <p className="font-medium">{canvas.name}</p>
            <p className="text-sm text-muted-foreground">{canvas.purpose}</p>
            <Badge variant="secondary" className="mt-1.5">
              {copy.handoffModules(canvas.moduleTypes.length)}
            </Badge>
          </div>
          {canvas.canvasId ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenCanvas(canvas.canvasId as string)}
            >
              {copy.handoffOpen}
            </Button>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function HandoffPanel({ brandId, onOpenCanvas, className }: HandoffPanelProps) {
  const copy = useAgencyCopy();
  const locale = useAgencyLocale();
  const handoff = useHandoff();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [notes, setNotes] = useState('');

  const build = () =>
    handoff.mutate({
      brandId,
      locale,
      ...(from.trim() ? { from: from.trim() } : {}),
      ...(to.trim() ? { to: to.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });

  return (
    <section className={cn('flex flex-col gap-3', className)} aria-labelledby="handoff-title">
      <header>
        <h2 id="handoff-title" className="text-lg font-semibold">
          {copy.handoffTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{copy.handoffDescription}</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="handoff-from">{copy.handoffFrom}</Label>
          <Input
            id="handoff-from"
            value={from}
            maxLength={120}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="handoff-to">{copy.handoffTo}</Label>
          <Input
            id="handoff-to"
            value={to}
            maxLength={120}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="handoff-notes">{copy.handoffNotes}</Label>
        <Textarea
          id="handoff-notes"
          value={notes}
          maxLength={4000}
          rows={3}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      <div>
        <Button onClick={build} disabled={handoff.isPending}>
          {handoff.isPending ? copy.handoffBuilding : copy.handoffBuild}
        </Button>
      </div>
      {handoff.isError ? <p className="text-sm text-destructive">{copy.failed}</p> : null}
      {handoff.data ? <HandoffStops plan={handoff.data.plan} onOpenCanvas={onOpenCanvas} /> : null}
    </section>
  );
}
