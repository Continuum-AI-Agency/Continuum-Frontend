import type { ArchetypeData, LiveArchetype, LiveModule, LiveSize } from '@continuum/contracts';
import type { ComponentType } from 'react';

/** S = 3 cols, M = 4 (rail), L = 8 (focus), XL = 12. */
export type ArchetypeSize = LiveSize;

/** What the registry hands a renderer: the module, its payload as received, and its size. */
export type ArchetypeRendererProps = {
  module: LiveModule;
  data: unknown;
  size: ArchetypeSize;
};

/** What a renderer draws with once its payload has passed the archetype's schema. */
export type ArchetypeViewProps<A extends LiveArchetype> = {
  module: LiveModule;
  data: ArchetypeData[A];
  size: ArchetypeSize;
};

export type ArchetypeRenderer = ComponentType<ArchetypeRendererProps>;

/** How many rows a list-shaped archetype shows at each size before "N more". */
export const ROWS_BY_SIZE: Record<ArchetypeSize, number> = { S: 3, M: 5, L: 8, XL: 12 };
