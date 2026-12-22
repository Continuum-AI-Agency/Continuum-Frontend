'use client';

// The readout of a pointed mark on a form that has no readout of its own: the same small card a
// trend's DayReader draws (a muted title, then the figures in mono), laid over the chart beside the
// mark, on the side with room. Hidden from assistive tech: the mark's own name already says it.

import type { PointReading } from './pointing';

export function PointReadout({ reading }: { reading: PointReading }) {
  const flip = reading.right > reading.width * 0.6;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-10 max-w-[16rem] rounded-md border border-border bg-card px-2 py-1.5 text-[11px] leading-snug shadow-sm"
      data-form-point-key={reading.key}
      data-testid="live-form-point"
      style={{
        top: Math.max(reading.top, 0),
        ...(flip
          ? { right: Math.max(reading.width - reading.left + 6, 0) }
          : { left: reading.right + 6 }),
      }}
    >
      <p className="truncate text-muted-foreground">{reading.title}</p>
      {reading.lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional and never reorder
        <p className="truncate font-mono font-semibold tabular-nums" key={index}>
          {line}
        </p>
      ))}
    </div>
  );
}
