'use client';

// A card's figure that rolls from its previous value when it changes because of the person (a
// filter, a window, a slider): the number counts to its new value in the same words around it
// ("$", "K", "%"), then lands on exactly the string the form wrote. A background refresh, the first
// draw and reduced motion show the new string at once. Nothing moves at rest.

import { liveMinus, liveNumberFormat, liveNumberLocale } from '@continuum/contracts';
import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { ArchetypeLocale } from '../archetypes/copy';
import { changeIsIntended, duration, easing } from './motion';

type Parsed = { prefix: string; value: number; digits: number; suffix: string };

/** The marks a figure's text was written in: Mexico's for every Spanish figure, whatever its
 *  currency (owner, 2026-12-29), English's in English. */
function marksOf(locale: ArchetypeLocale): string {
  return liveNumberLocale(locale);
}

function separators(tag: string): { group: string; decimal: string } {
  const parts = liveNumberFormat(tag, {}).formatToParts(12345.6);
  return {
    group: parts.find((part) => part.type === 'group')?.value ?? ',',
    decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
  };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A formatted figure as the words around its number and the number itself; null when it has none. */
export function parseFigure(text: string, locale: ArchetypeLocale): Parsed | null {
  const { group, decimal } = separators(marksOf(locale));
  // The sign is Intl's hyphen or the «−» (U+2212) the shared formatter writes.
  const pattern = new RegExp(
    `^(.*?)([-\\u2212]?\\d[\\d${escapeRegExp(group)}\\u00a0\\u202f]*(?:${escapeRegExp(decimal)}\\d+)?)(.*)$`,
    'u',
  );
  const match = pattern.exec(text);
  if (!match) return null;
  const [, prefix = '', number = '', suffix = ''] = match;
  const [whole = '', fraction = ''] = number.replace('\u2212', '-').split(decimal);
  const value = Number(`${whole.replace(/[^\d-]/g, '')}.${fraction || '0'}`);
  if (!Number.isFinite(value)) return null;
  return { prefix, value, digits: fraction.length, suffix };
}

function spell(parsed: Parsed, value: number, locale: ArchetypeLocale): string {
  const number = liveMinus(
    liveNumberFormat(marksOf(locale), {
      minimumFractionDigits: parsed.digits,
      maximumFractionDigits: parsed.digits,
    }).format(value),
  );
  return `${parsed.prefix}${number}${parsed.suffix}`;
}

export function RollingFigure({ value, locale }: { value: string; locale: ArchetypeLocale }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const held = useRef(value);
  useEffect(() => {
    const from = parseFigure(held.current, locale);
    const to = parseFigure(value, locale);
    held.current = value;
    const rolls =
      reduce !== true &&
      changeIsIntended() &&
      from !== null &&
      to !== null &&
      from.prefix === to.prefix &&
      from.suffix === to.suffix &&
      from.value !== to.value;
    if (!rolls || !to || !from) {
      setShown(value);
      return;
    }
    const controls = animate(from.value, to.value, {
      duration: duration.change * 1.5,
      ease: easing.out,
      onUpdate: (current) => setShown(spell(to, current, locale)),
      onComplete: () => setShown(value),
    });
    return () => controls.stop();
  }, [value, locale, reduce]);
  return (
    <span data-rolling={shown === value ? undefined : ''} data-testid="live-form-hero-value">
      {shown}
    </span>
  );
}
