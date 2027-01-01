// The «Herramientas» group that ends each default Live tab's index (owner, 2026-12-31 night):
// below the tab's own parts, shortcuts to the tool pages that belong to the tab, each with its
// icon, its name, one line of what it does («· 3 listos» on Forge when renders wait) and an ↗.
// Which tools a tab lists comes from the shared catalog (`TAB_TOOLS`), gated as the left menu
// gates them (M6 a hides what the plan lacks; Automatizaciones drops out where it is grey). Inside
// Live the brand has Live, so Escucha always shows. Custom tabs (the «+» ones) have no group.

import type { IconComponent } from '@/components/icons';
import {
  type LiveToolTab,
  shownTabTools,
  type ToolAccess,
  type ToolId,
} from '@/components/navigation/toolCatalog';

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type IndexTool = {
  id: ToolId;
  label: string;
  /** What it does, in one line. */
  line: string;
  /** News after the line, kept whole while the line truncates («3 listos»); null when none. */
  trail: string | null;
  icon: IconComponent;
  /** A page; null for an action (Escucha opens Live's own sheet). */
  href: string | null;
};

/** A default tab's tools as the brand sees them, in the tab's order. */
export function buildIndexTools({
  tab,
  t,
  access,
  rendersReady = 0,
}: {
  tab: LiveToolTab;
  t: Translate;
  access: ToolAccess;
  rendersReady?: number;
}): IndexTool[] {
  return shownTabTools(tab, { ...access, hasLive: true }).map((tool) => {
    const ready = tool.trail === 'forgeReady' && rendersReady > 0;
    return {
      id: tool.id,
      label: t(tool.labelKey),
      line: t(tool.hintKey),
      trail: ready ? t('navTrailReady', { count: rendersReady }) : null,
      icon: tool.icon,
      href: tool.to.kind === 'href' ? tool.to.href : null,
    };
  });
}
