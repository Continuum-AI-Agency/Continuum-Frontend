'use client';

// What a pointed mark says, drawn inside the chart: the same small card a trend's DayReader shows
// (a muted title, then values in mono), kept inside the drawing. And the keys that walk a chart's
// marks: a chart is one tab stop, the arrows move between its marks (`data-form-slot`).

import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
} from 'react';
import { clip, INK, n1, textWidth } from './svg';

const LINE = 14;

export type ReadoutLine = { text: string; color?: string; tone?: 'value' | 'muted' };

/** A readout card beside (x, y), flipped left or up so it stays inside width × height. */
export function Readout({
  x,
  y,
  title,
  lines,
  width,
  height,
}: {
  x: number;
  y: number;
  title: string;
  lines: readonly ReadoutLine[];
  width: number;
  height: number;
}) {
  const shownTitle = clip(title, 44);
  const shown = lines.map((line) => ({ ...line, text: clip(line.text, 48) }));
  const boxW =
    Math.max(
      ...[shownTitle, ...shown.map((line) => line.text)].map((t) => textWidth(t, 10.5)),
      40,
    ) + 14;
  const boxH = LINE * (shown.length + 1) + 6;
  const left = x + 10 + boxW > width ? Math.max(x - 10 - boxW, 0) : x + 10;
  const top = Math.min(Math.max(y - boxH / 2, 0), Math.max(height - boxH, 0));
  return (
    <g data-testid="live-form-readout" pointerEvents="none">
      <rect
        fill={INK.card}
        height={boxH}
        rx={5}
        stroke={INK.line}
        width={n1(boxW)}
        x={n1(left)}
        y={n1(top)}
      />
      <text fill={INK.muted} fontSize={10.5} x={n1(left + 7)} y={n1(top + 13)}>
        {shownTitle}
      </text>
      {shown.map((line, index) => (
        <text
          fill={line.color ?? (line.tone === 'muted' ? INK.muted : INK.text)}
          fontFamily={
            line.tone === 'muted' ? undefined : 'var(--font-mono, ui-monospace, monospace)'
          }
          fontSize={10.5}
          fontWeight={line.tone === 'muted' ? 400 : 600}
          // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional and never reorder
          key={index}
          x={n1(left + 7)}
          y={n1(top + 13 + LINE * (index + 1))}
        >
          {line.text}
        </text>
      ))}
    </g>
  );
}

/** Arrow keys move focus between the marks of one chart (`data-form-slot`), first to last. */
export function moveBetweenSlots(event: KeyboardEvent<SVGGElement>, count: number): void {
  const step =
    event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : 0;
  if (!step) return;
  const target = event.target instanceof Element ? event.target : null;
  const at = Number(target?.closest('[data-form-slot]')?.getAttribute('data-form-slot') ?? -1);
  const next = Math.min(count - 1, Math.max(0, at + step));
  event.preventDefault();
  event.currentTarget.querySelector<SVGElement>(`[data-form-slot="${next}"]`)?.focus();
}

/** The attributes that make a drawn mark a pointable slot; none when the chart is decorative. */
export function slotProps(index: number, label: string, decorative: boolean) {
  if (decorative) return { 'data-form-slot': index };
  return {
    'aria-label': label,
    'data-form-slot': index,
    role: 'button' as const,
    tabIndex: index === 0 ? 0 : -1,
  };
}

/**
 * A slot form's reading under a finger: a touch or pen leave (the finger lifting) keeps it, and a
 * tap anywhere outside the drawing lets it go. Spread `ref` and `onPointerLeave` on the slots' group.
 */
export function useSlotTouch(at: number | null, setAt: (at: number | null) => void) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    if (at === null) return;
    const away = (event: globalThis.PointerEvent) => {
      const drawing = ref.current?.ownerSVGElement ?? ref.current;
      if (!(event.target instanceof Node) || !drawing?.contains(event.target)) setAt(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [at, setAt]);
  const onPointerLeave = (event: ReactPointerEvent) => {
    if (event.pointerType === 'touch' || event.pointerType === 'pen') return;
    setAt(null);
  };
  return { ref, onPointerLeave };
}
