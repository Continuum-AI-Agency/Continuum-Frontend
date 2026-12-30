'use client';

// The menu parts of the Live top bars ("…", "N más", "+", Compartir, a tab's own menu) and of the
// profile menu: Base UI Menu (keyboard, focus, typeahead, ARIA) dressed in the mockup's `.menu`
// geometry. Not the shared dropdown-menu: its rows carry the app's 14px rhythm and an accent
// fill that recolours every descendant, which the mockup's rows (muted icon, muted trailing note)
// do not have.

import { ContextMenu as ContextMenuPrimitive } from '@base-ui/react/context-menu';
import { Menu as MenuPrimitive } from '@base-ui/react/menu';
import type { ComponentProps, ReactNode } from 'react';
import { ChevronRight } from '@/components/icons';
import { cn } from '@/lib/utils';
import '../tokens.generated.css';
import {
  TOPBAR_MENU_ICON,
  TOPBAR_MENU_ITEM,
  TOPBAR_MENU_LABEL,
  TOPBAR_MENU_PANEL,
  TOPBAR_MENU_SEP,
  TOPBAR_MENU_TRAIL,
} from './topbarStyles';

export const TopbarMenu = MenuPrimitive.Root;
export const TopbarMenuTrigger = MenuPrimitive.Trigger;
/** A bare menu item, for a control styled on its own (the profile menu's theme switch). */
export const TopbarMenuPrimitiveItem = MenuPrimitive.Item;
export const TopbarContextMenu = ContextMenuPrimitive.Root;
export const TopbarContextMenuTrigger = ContextMenuPrimitive.Trigger;

type Placement = Pick<
  MenuPrimitive.Positioner.Props,
  'align' | 'alignOffset' | 'side' | 'sideOffset' | 'collisionPadding'
>;

export function TopbarMenuContent({
  align = 'end',
  alignOffset = 0,
  side = 'bottom',
  sideOffset = 2,
  collisionPadding = 8,
  className,
  ...props
}: MenuPrimitive.Popup.Props & Placement) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate z-50 outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
      >
        <MenuPrimitive.Popup
          className={cn(
            TOPBAR_MENU_PANEL,
            'max-h-(--available-height) origin-(--transform-origin) overflow-y-auto',
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export function TopbarSubmenuContent(props: ComponentProps<typeof TopbarMenuContent>) {
  return (
    <TopbarMenuContent side="right" align="start" sideOffset={4} alignOffset={-7} {...props} />
  );
}

/** A tab's own menu, opened with a right-click (or the keyboard's menu key) on the tab. */
export function TopbarContextMenuContent({
  className,
  ...props
}: ContextMenuPrimitive.Popup.Props) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Positioner className="isolate z-50 outline-none" collisionPadding={8}>
        <ContextMenuPrimitive.Popup
          className={cn(TOPBAR_MENU_PANEL, 'max-h-(--available-height) overflow-y-auto', className)}
          {...props}
        />
      </ContextMenuPrimitive.Positioner>
    </ContextMenuPrimitive.Portal>
  );
}

export type TopbarMenuItemProps = MenuPrimitive.Item.Props & {
  icon?: ReactNode;
  trail?: ReactNode;
  /** The trailing note in the warning colour (`.r.warn`: "7 de 9"). */
  warn?: boolean;
  /** The row has news (`.mi.hl`): drawn highlighted while closed. */
  news?: boolean;
};

export function TopbarMenuItem({
  icon,
  trail,
  warn,
  news,
  className,
  children,
  ...props
}: TopbarMenuItemProps) {
  return (
    <MenuPrimitive.Item
      className={cn(TOPBAR_MENU_ITEM, news && 'bg-[var(--live-chrome-accent-soft)]', className)}
      data-news={news ? 'true' : undefined}
      {...props}
    >
      {icon ? <span className={cn('inline-flex', TOPBAR_MENU_ICON)}>{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trail !== undefined && trail !== null ? (
        <span
          className={cn(TOPBAR_MENU_TRAIL, warn && 'font-semibold text-[var(--live-chrome-warn)]')}
        >
          {trail}
        </span>
      ) : null}
    </MenuPrimitive.Item>
  );
}

/** A row that opens a submenu ("Fondo › Puntos finos", "Idioma › Español"). */
export function TopbarSubmenuTrigger({
  icon,
  trail,
  className,
  children,
  ...props
}: MenuPrimitive.SubmenuTrigger.Props & { icon?: ReactNode; trail?: ReactNode }) {
  return (
    <MenuPrimitive.SubmenuTrigger className={cn(TOPBAR_MENU_ITEM, className)} {...props}>
      {icon ? <span className={cn('inline-flex', TOPBAR_MENU_ICON)}>{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span className={TOPBAR_MENU_TRAIL}>
        {trail}
        <ChevronRight aria-hidden="true" />
      </span>
    </MenuPrimitive.SubmenuTrigger>
  );
}

export function TopbarMenuRadioItem({
  className,
  children,
  ...props
}: MenuPrimitive.RadioItem.Props) {
  return (
    <MenuPrimitive.RadioItem className={cn(TOPBAR_MENU_ITEM, className)} {...props}>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <MenuPrimitive.RadioItemIndicator className="ml-auto inline-flex text-[var(--live-chrome-accent)]">
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor">
          <path d="M3.5 8.5l3 3 6-7" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </MenuPrimitive.RadioItemIndicator>
    </MenuPrimitive.RadioItem>
  );
}

export const TopbarMenuRadioGroup = MenuPrimitive.RadioGroup;
export const TopbarSubmenu = MenuPrimitive.SubmenuRoot;

/** A section (`.lbl` + its rows); `trail` is a quiet note at the label's right ("Actualizado…"). */
export function TopbarMenuGroup({
  label,
  trail,
  children,
  ...props
}: {
  label?: string;
  trail?: string;
  children: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <MenuPrimitive.Group className="flex flex-col gap-px" {...props}>
      {label ? (
        <MenuPrimitive.GroupLabel className={cn(TOPBAR_MENU_LABEL, trail && 'flex items-baseline')}>
          {trail ? (
            <>
              <span className="min-w-0 truncate">{label}</span>
              <span
                className="ml-auto shrink-0 pl-[8px] text-[10.5px] tracking-normal normal-case"
                data-testid="topbar-menu-group-trail"
              >
                {trail}
              </span>
            </>
          ) : (
            label
          )}
        </MenuPrimitive.GroupLabel>
      ) : null}
      {children}
    </MenuPrimitive.Group>
  );
}

export function TopbarMenuSeparator({ className }: { className?: string }) {
  return <MenuPrimitive.Separator className={cn(TOPBAR_MENU_SEP, className)} />;
}
