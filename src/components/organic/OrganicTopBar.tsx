'use client';

// The Organic page's one top bar (owner, 2027-01-01: «estas dos barras las tenemos que unificar
// en una sola»). It is drawn inside the app header (AppHeaderSlot), between the brand switcher
// and the bell, as Live's tabs are: the page's sections on the left, the studio's pane switch on
// the right. The menu already says where you are, so there is no «Orgánico» title row.
//
// It uses the shared top-bar parts (topbarStyles, TopbarMenu) and nothing from Live's tab strip
// or the left menu, so it stands under any navigation.
//
// When the sections do not fit (measured, as Live's tabs are) they become one picker: the open
// section, which opens the list. On a phone (TOPBAR_PHONE_QUERY) the pane switch also leaves the
// bar for «…», so nothing scrolls sideways.

import {
  type ButtonHTMLAttributes,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ChevronDown, Ellipsis } from '@/components/icons';
import {
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuRadioGroup,
  TopbarMenuRadioItem,
  TopbarMenuTrigger,
} from '@/components/live/header/TopbarMenu';
import {
  TOPBAR_PHONE_QUERY,
  topbarIconButton,
  topbarTab,
} from '@/components/live/header/topbarStyles';
import { AppHeaderSlot } from '@/components/navigation/AppHeaderSlot';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';

export type OrganicTopBarSection<V extends string> = {
  view: V;
  label: string;
  /** Extra props for the section's button in the row (prefetch on intent, a tour anchor). */
  buttonProps?: ButtonHTMLAttributes<HTMLButtonElement> & { 'data-tour-id'?: string };
};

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
  return (
    <AppHeaderSlot fallbackClassName="flex h-[43px] shrink-0 items-center border-b border-[var(--live-chrome-line)] bg-[var(--live-surface)] px-[12px] max-sm:h-[49px]">
      <OrganicTopBarRow {...props} />
    </AppHeaderSlot>
  );
}

function OrganicTopBarRow<V extends string>({
  sections,
  active,
  onSelect,
  label,
  tools,
  menuItems,
  moreLabel,
}: Props<V>) {
  const phone = useMediaQuery(TOPBAR_PHONE_QUERY);
  const areaRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  const [needed, setNeeded] = useState<number | null>(null);
  const labels = sections.map((section) => section.label).join('\u0000');

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when a label changes
  useLayoutEffect(() => {
    const measure = measureRef.current;
    if (measure) setNeeded(measure.getBoundingClientRect().width);
  }, [labels, active]);
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const update = () => setRoom(area.getBoundingClientRect().width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);
  // Not laid out yet (or no layout at all): the row shows until the area has a width.
  const compact = phone || (room !== null && room > 0 && needed !== null && needed > room);
  const activeLabel = sections.find((section) => section.view === active)?.label ?? '';

  return (
    <div className="flex h-full min-w-0 flex-1 items-center gap-[8px]" data-testid="organic-topbar">
      <div ref={areaRef} className="relative flex h-full min-w-0 flex-1 items-center">
        {/* The invisible copy the row is measured in. */}
        <div
          ref={measureRef}
          aria-hidden="true"
          className="pointer-events-none invisible absolute top-0 left-0 flex items-center gap-[2px]"
        >
          {sections.map((section) => (
            <span key={section.view} className={topbarTab(section.view === active)}>
              {section.label}
            </span>
          ))}
        </div>
        {compact ? (
          <TopbarMenu>
            <TopbarMenuTrigger
              aria-label={`${label}: ${activeLabel}`}
              className={topbarTab(
                true,
                'min-w-0 max-w-[210px] shrink [&>svg]:transition-transform data-[popup-open]:[&>svg]:rotate-180',
              )}
              data-testid="organic-section-picker"
            >
              <span className="min-w-0 truncate">{activeLabel}</span>
              <ChevronDown aria-hidden="true" />
            </TopbarMenuTrigger>
            <TopbarMenuContent
              align="start"
              className="w-[240px] max-w-[calc(100vw-16px)]"
              data-testid="organic-section-menu"
            >
              <TopbarMenuRadioGroup value={active} onValueChange={(value) => onSelect(value as V)}>
                {sections.map((section) => (
                  <TopbarMenuRadioItem key={section.view} value={section.view}>
                    {section.label}
                  </TopbarMenuRadioItem>
                ))}
              </TopbarMenuRadioGroup>
            </TopbarMenuContent>
          </TopbarMenu>
        ) : (
          <nav aria-label={label} className="flex h-full shrink-0 items-center gap-[2px]">
            {sections.map((section) => {
              const isActive = section.view === active;
              return (
                <button
                  key={section.view}
                  type="button"
                  {...section.buttonProps}
                  onClick={() => onSelect(section.view)}
                  className={topbarTab(isActive)}
                  aria-pressed={isActive}
                >
                  {section.label}
                </button>
              );
            })}
          </nav>
        )}
      </div>
      {phone ? (
        menuItems ? (
          <TopbarMenu>
            <TopbarMenuTrigger
              className={topbarIconButton(true)}
              aria-label={moreLabel}
              title={moreLabel}
              data-testid="organic-topbar-menu"
            >
              <Ellipsis aria-hidden="true" />
            </TopbarMenuTrigger>
            <TopbarMenuContent
              className={cn('w-[260px] max-w-[calc(100vw-16px)]')}
              data-testid="organic-topbar-menu-panel"
            >
              {menuItems}
            </TopbarMenuContent>
          </TopbarMenu>
        ) : null
      ) : tools ? (
        <div className="flex shrink-0 items-center">{tools}</div>
      ) : null}
    </div>
  );
}
