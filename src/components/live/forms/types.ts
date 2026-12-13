// A visual form: one way to draw a shape. Every form answers the same card: an optional hero
// figure, the chart, and one line that says what it means (`read`). The chooser picks among the
// forms that `fit` a shape, best `rank` first, never repeating a form already on the canvas.

import type { ComponentType } from 'react';
import type { ArchetypeLocale } from '../archetypes/copy';
import type { ArchetypeSize } from '../archetypes/types';
import type { FormPrefers } from './prefers';
import type { ShapeKind, ShapeOf, VisualShape } from './shape';

export type FormFamily =
  | 'one'
  | 'time'
  | 'rank'
  | 'compare'
  | 'parts'
  | 'relations'
  | 'creative'
  | 'status'
  | 'flow'
  | 'map';

export type FormReading = {
  /** The figure that answers the question, formatted, with a short caption beside it. */
  hero?: { value: string; caption?: string };
  /** What the drawing means, in one line (aim for under 70 characters), in the brand's language. */
  take: string;
};

export type FormChartProps<K extends ShapeKind> = {
  shape: ShapeOf<K>;
  size: ArchetypeSize;
  locale: ArchetypeLocale;
};

export type FormSpec<K extends ShapeKind = ShapeKind> = {
  /** Kebab-case, unique across all forms. */
  id: string;
  kind: K;
  family: FormFamily;
  /** Higher draws first when several forms fit. */
  rank: number;
  /** True when the form can draw this shape honestly (enough points, additive values, thumbnails…). */
  fits: (shape: ShapeOf<K>) => boolean;
  Chart: ComponentType<FormChartProps<K>>;
  read: (shape: ShapeOf<K>, locale: ArchetypeLocale) => FormReading;
  /** The form projects or simulates: the card says "Estimado". */
  estimate?: boolean;
  /** The room this drawing of the shape needs, in grid columns and a row class (prefers.ts).
   *  Absent: the layout gives the module the size it asked for, as before. */
  prefers?: (shape: ShapeOf<K>) => FormPrefers;
};

/** A form of any shape kind, as the registry holds it. The chooser only ever hands a form a
 *  shape of its own `kind`, so the narrowing `defineForm` erases is never violated. */
export type AnyFormSpec = Omit<FormSpec, 'fits' | 'Chart' | 'read' | 'prefers'> & {
  fits: (shape: VisualShape) => boolean;
  prefers?: (shape: VisualShape) => FormPrefers;
  Chart: ComponentType<{ shape: VisualShape; size: ArchetypeSize; locale: ArchetypeLocale }>;
  read: (shape: VisualShape, locale: ArchetypeLocale) => FormReading;
};

/** Declares a form; `kind` narrows the shape its `fits`, `Chart` and `read` receive. */
export function defineForm<K extends ShapeKind>(spec: FormSpec<K>): AnyFormSpec {
  return spec as unknown as AnyFormSpec;
}

/** es / en in one call, for the few words a form says on its own. */
export function say(locale: ArchetypeLocale, es: string, en: string): string {
  return locale === 'es' ? es : en;
}
