'use client';

import { type ReactNode, useId, useState } from 'react';
// The History tab opens on the version graph alone. Every other section reads only once a person
// opens it, so an operation sends the reads it needs, not the whole tab's.
import { ChevronRight } from '@/components/icons';
import { cn } from '@/lib/utils';
import { rowControl } from './shared';

/**
 * A History section, closed until its heading is pressed. Its content mounts, and so sends its
 * reads, once first opened, then stays mounted (hidden when closed) so an unfinished operation
 * keeps its state. `open`/`onOpenChange` let another section open this one.
 */
export function HistoryFold({
  label,
  open: controlled,
  onOpenChange,
  children,
}: {
  label: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  const toggle = () => {
    setOwn(!open);
    onOpenChange?.(!open);
  };
  return (
    <section aria-label={label} className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">
        <button
          type="button"
          aria-expanded={open}
          onClick={toggle}
          className="flex items-center gap-1 text-left"
        >
          <ChevronRight
            aria-hidden
            className={cn('size-4 transition-transform', open && 'rotate-90')}
          />
          {label}
        </button>
      </h3>
      {opened ? <div hidden={!open}>{children}</div> : null}
    </section>
  );
}

/**
 * A row's details (what a branch or version changed), read only once the row is opened: a list of
 * branches is one read, not a merge base and a compare per branch. `nameId` names the row, so each
 * row's Details is its own control.
 */
export function RowDetails({
  label,
  nameId,
  children,
}: {
  label: string;
  nameId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        {...rowControl(id, nameId)}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-muted-foreground text-xs underline-offset-2 hover:underline"
      >
        {label}
      </button>
      {open ? children : null}
    </>
  );
}
