'use client';

// The Organic page's one top bar (owner, 2027-01-01: «estas dos barras las tenemos que unificar
// en una sola»): the shared page bar (PageTopBar) with the page's sections on the left and the
// studio's pane switch on the right. The menu already says where you are, so there is no
// «Orgánico» title row. Its test ids keep the `organic-` prefix the page's tests and tours use.

import type { ReactNode } from 'react';
import { PageTopBar, type PageTopBarSection } from '@/components/navigation/PageTopBar';

export type OrganicTopBarSection<V extends string> = PageTopBarSection<V>;

type Props<V extends string> = {
  sections: readonly OrganicTopBarSection<V>[];
  active: V;
  onSelect: (view: V) => void;
  /** The sections' accessible name (the row's nav, the picker's button). */
  label: string;
  /** The pane switch, in the bar on a screen wider than a phone. */
  tools?: ReactNode;
  /** The same controls as rows of «…» on a phone; none, and there is no «…». */
  menuItems?: ReactNode;
  moreLabel: string;
};

export function OrganicTopBar<V extends string>(props: Props<V>) {
  return <PageTopBar {...props} semantics="nav" testIdPrefix="organic" />;
}
