'use client';

// A page's one top bar (owner, 2027-01-01: one bar, not a title row under the app header). It is
// drawn inside the app header (AppHeaderSlot), between the brand switcher and the bell, as Live's
// tabs and the Performance+ bar are. Left: an optional leading control (a way back), then the
// page's sections, or its name when it has no sections. Right: the page's own actions.
//
// It uses the shared top-bar parts (topbarStyles, TopbarMenu) and nothing from Live's tab strip
// or the left menu, so it stands under any navigation.
//
// When the sections do not fit (measured, as Live's tabs are) they become one picker: the open
// section, which opens the list. On a phone (TOPBAR_PHONE_QUERY) the actions leave the bar for
// «…» (or give way to the smaller set a page names for the phone), so nothing scrolls sideways.
//
// The page keeps its own h1 (visually hidden) in its body: the name shown here is a label, so a
// screen reader hears the page's name once, and a heading that takes focus keeps working.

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
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

export type PageTopBarSection<V extends string> = {
  view: V;
  label: string;
  /** A section that is its own page: a link in the row, a navigation from the picker. */
  href?: string;
  /** After the label, in the row and the picker: a count that waits (the ledger's approvals). */
  badge?: ReactNode;
  /** Extra props for the section's button in the row (prefetch on intent, a tour anchor). */
  buttonProps?: ButtonHTMLAttributes<HTMLButtonElement> & { 'data-tour-id'?: string };
};

export type PageTopBarProps<V extends string> = {
  /** The page's name, shown when it has no sections. */
  title?: ReactNode;
  /** Beside the name: a status the page is known by (a goal's state, the queue's live dot). */
  titleAddon?: ReactNode;
  /** Before the name or the sections: a way back to the list this page belongs to. */
  leading?: ReactNode;
  sections?: readonly PageTopBarSection<V>[];
  active?: V;
  onSelect?: (view: V) => void;
  /** The sections' accessible name (the row, the picker's button). */
  label?: string;
  /**
   * `tabs` when the sections switch panels of this page (role tab, as the strip they replace);
   * `nav` when they are buttons that pick a view (aria-pressed).
   */
  semantics?: 'tabs' | 'nav';
  /** The page's actions, in the bar on a screen wider than a phone. */
  tools?: ReactNode;
  /** What stays in the bar on a phone (small icon buttons); the rest goes into «…». */
  phoneTools?: ReactNode;
  /** The actions as rows of «…» on a phone; none, and there is no «…». */
  menuItems?: ReactNode;
  moreLabel?: string;
  /** The test ids' prefix: `<prefix>-topbar`, `<prefix>-section-picker`… */
  testIdPrefix?: string;
};

function sectionText<V extends string>(section: PageTopBarSection<V>) {
  return section.badge ? (
    <>
      {section.label} {section.badge}
    </>
  ) : (
    section.label
  );
}

export function PageTopBar<V extends string>(props: PageTopBarProps<V>) {
  return (
    <AppHeaderSlot fallbackClassName="flex h-[43px] shrink-0 items-center border-b border-[var(--live-chrome-line)] bg-[var(--live-surface)] px-[12px] max-sm:h-[49px]">
      <PageTopBarRow {...props} />
    </AppHeaderSlot>
  );
}

function PageTopBarRow<V extends string>({
  title,
  titleAddon,
  leading,
  sections = [],
  active,
  onSelect,
  label,
  semantics = 'nav',
  tools,
  phoneTools,
  menuItems,
  moreLabel,
  testIdPrefix = 'page',
}: PageTopBarProps<V>) {
  const phone = useMediaQuery(TOPBAR_PHONE_QUERY);
  const router = useRouter();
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
  const choose = (view: V) => {
    const section = sections.find((entry) => entry.view === view);
    if (section?.href) router.push(section.href);
    else onSelect?.(view);
  };
  const tabs = semantics === 'tabs';

  return (
    <div
      className="flex h-full min-w-0 flex-1 items-center gap-[8px]"
      data-testid={`${testIdPrefix}-topbar`}
    >
      {leading ? <div className="flex shrink-0 items-center">{leading}</div> : null}
      <div ref={areaRef} className="relative flex h-full min-w-0 flex-1 items-center">
        {sections.length === 0 ? (
          title ? (
            <div className="flex min-w-0 items-center gap-[8px]">
              {/* A label, not a heading: the page's h1 lives in its body (top of the file). */}
              <span
                aria-hidden="true"
                className="min-w-0 truncate text-[14px] font-semibold text-foreground"
                data-testid={`${testIdPrefix}-topbar-title`}
              >
                {title}
              </span>
              {titleAddon ? <span className="flex shrink-0 items-center">{titleAddon}</span> : null}
            </div>
          ) : null
        ) : (
          <>
            {/* The invisible copy the row is measured in. */}
            <div
              ref={measureRef}
              aria-hidden="true"
              className="pointer-events-none invisible absolute top-0 left-0 flex items-center gap-[2px]"
            >
              {sections.map((section) => (
                <span key={section.view} className={topbarTab(section.view === active)}>
                  {section.label}
                  {/* The badge's room, without a second copy of what it says. */}
                  {section.badge ? <span className="ml-1.5 inline-block w-6" /> : null}
                </span>
              ))}
            </div>
            {compact ? (
              <TopbarMenu>
                <TopbarMenuTrigger
                  aria-label={label ? `${label}: ${activeLabel}` : activeLabel}
                  className={topbarTab(
                    true,
                    'min-w-0 max-w-[210px] shrink [&>svg]:transition-transform data-[popup-open]:[&>svg]:rotate-180',
                  )}
                  data-testid={`${testIdPrefix}-section-picker`}
                >
                  <span className="min-w-0 truncate">{activeLabel}</span>
                  <ChevronDown aria-hidden="true" />
                </TopbarMenuTrigger>
                <TopbarMenuContent
                  align="start"
                  className="w-[240px] max-w-[calc(100vw-16px)]"
                  data-testid={`${testIdPrefix}-section-menu`}
                >
                  <TopbarMenuRadioGroup
                    value={active ?? ''}
                    onValueChange={(value) => choose(value as V)}
                  >
                    {sections.map((section) => (
                      <TopbarMenuRadioItem key={section.view} value={section.view}>
                        {sectionText(section)}
                      </TopbarMenuRadioItem>
                    ))}
                  </TopbarMenuRadioGroup>
                </TopbarMenuContent>
              </TopbarMenu>
            ) : tabs ? (
              <div
                role="tablist"
                aria-label={label}
                className="flex h-full shrink-0 items-center gap-[2px]"
              >
                {sections.map((section) => {
                  const isActive = section.view === active;
                  return (
                    <button
                      key={section.view}
                      type="button"
                      role="tab"
                      {...section.buttonProps}
                      onClick={() => choose(section.view)}
                      className={topbarTab(isActive)}
                      aria-selected={isActive}
                    >
                      {sectionText(section)}
                    </button>
                  );
                })}
              </div>
            ) : (
              <nav aria-label={label} className="flex h-full shrink-0 items-center gap-[2px]">
                {sections.map((section) => {
                  const isActive = section.view === active;
                  return section.href ? (
                    <Link
                      key={section.view}
                      href={section.href}
                      className={topbarTab(isActive)}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      {sectionText(section)}
                    </Link>
                  ) : (
                    <button
                      key={section.view}
                      type="button"
                      {...section.buttonProps}
                      onClick={() => choose(section.view)}
                      className={topbarTab(isActive)}
                      aria-pressed={isActive}
                    >
                      {sectionText(section)}
                    </button>
                  );
                })}
              </nav>
            )}
          </>
        )}
      </div>
      {phone ? (
        <>
          {phoneTools ? <div className="flex shrink-0 items-center">{phoneTools}</div> : null}
          {menuItems ? (
            <TopbarMenu>
              <TopbarMenuTrigger
                className={topbarIconButton(true)}
                aria-label={moreLabel}
                title={moreLabel}
                data-testid={`${testIdPrefix}-topbar-menu`}
              >
                <Ellipsis aria-hidden="true" />
              </TopbarMenuTrigger>
              <TopbarMenuContent
                className={cn('w-[260px] max-w-[calc(100vw-16px)]')}
                data-testid={`${testIdPrefix}-topbar-menu-panel`}
              >
                {menuItems}
              </TopbarMenuContent>
            </TopbarMenu>
          ) : null}
        </>
      ) : tools ? (
        <div className="flex shrink-0 items-center gap-[6px]">{tools}</div>
      ) : null}
    </div>
  );
}
