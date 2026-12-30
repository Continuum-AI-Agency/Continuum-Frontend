'use client';

// The small pieces every «Llamadas» screen shares: the state pill (an item's state in Ejecutar,
// a card's on the platform), the people's avatars, the origin of a call, a phrase with its search
// hits marked, and what the retention (L4) and «Borrar» dialogs share: the choice cards with what
// goes and what stays, the warning box and its «Entiendo…» checkbox. Colors are the Live tokens (tokens.generated.css), never a raw hex but the
// avatars', which only tell people apart.

import type {
  CallItemState,
  CallLibraryRow,
  CallPageItem,
  CallParticipant,
  CallTextMark,
} from '@continuum/contracts';
import { type ReactNode, useId } from 'react';
import {
  ArrowUpFromLine,
  Check,
  CircleCheck,
  CircleX,
  ClipboardPaste,
  FileText,
  Radio,
} from '@/components/icons';
import { RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import type { CallsCopy } from './copy';
import { initialsOf, personKey, shortDate } from './format';

export type PillTone = 'good' | 'bad' | 'prog' | 'warn' | 'neu';

/**
 * The scrim behind the section's dialogs: Live's ink at a third, as the approved L4 draws it. The
 * app's default (bg-black/10) is repainted opaque in the light theme (globals.css), which would
 * hide the list the setting talks about.
 */
export const CALLS_SCRIM =
  'bg-[color-mix(in_oklab,var(--live-ink)_34%,transparent)] supports-backdrop-filter:backdrop-blur-none';

const TONE: Record<PillTone, string> = {
  good: 'bg-[var(--live-chrome-good-soft)] text-[var(--live-chrome-good)]',
  bad: 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]',
  prog: 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  warn: 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-warn-ink)]',
  neu: 'bg-[var(--live-sunken)] text-[var(--live-ink-muted)]',
};

export function StatePill({
  tone,
  children,
  dot = true,
}: {
  tone: PillTone;
  children: ReactNode;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-[5px] whitespace-nowrap rounded-full px-[7px] text-[11px] font-semibold',
        TONE[tone],
      )}
    >
      {dot ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export const PLATFORM_NAME = { meta: 'Meta', google: 'Google' } as const;

/** What a decision, a platform change or a task says of its state. */
export function itemPill(
  item: Pick<CallPageItem, 'state' | 'executionState' | 'cardStatus' | 'platform' | 'dueAt'>,
  kind: 'decision' | 'platform' | 'task',
  copy: CallsCopy,
  lang: 'es' | 'en',
): { tone: PillTone; label: string } {
  const platform = PLATFORM_NAME[item.platform ?? 'meta'];
  if (kind === 'platform' && item.cardStatus) {
    if (item.cardStatus === 'applied') return { tone: 'good', label: copy.state.applied(platform) };
    if (item.cardStatus === 'proposed') return { tone: 'neu', label: copy.state.proposed };
    if (item.cardStatus === 'applying') return { tone: 'prog', label: copy.state.applying };
    if (item.cardStatus === 'added' || item.cardStatus === 'changed')
      return { tone: 'good', label: copy.state.done };
    if (item.cardStatus === 'discarded') return { tone: 'neu', label: copy.state.discarded };
    if (item.cardStatus === 'undone') return { tone: 'neu', label: copy.state.undone };
    return { tone: 'bad', label: copy.state.notApplied };
  }
  switch (item.executionState) {
    case 'to_approve':
      return { tone: 'warn', label: copy.state.toApprove };
    case 'applying':
      return { tone: 'prog', label: copy.state.applying };
    case 'waiting_admin':
      return { tone: 'warn', label: copy.state.waitingAdmin };
    case 'applied':
      return {
        tone: 'good',
        label: kind === 'task' ? copy.state.done : copy.state.applied(platform),
      };
    case 'not_applied':
      return { tone: 'bad', label: copy.state.notApplied };
    case 'undone':
      return { tone: 'neu', label: copy.state.undone };
    case 'task_open':
      return {
        tone: 'prog',
        label:
          kind === 'decision' && item.dueAt
            ? copy.state.scheduledOn(shortDate(item.dueAt, lang))
            : copy.state.scheduled,
      };
    case 'task_done':
      return { tone: 'good', label: copy.state.done };
    case 'discarded':
      return { tone: 'neu', label: copy.state.discarded };
    default:
      return stateOnly(item.state, kind, copy);
  }
}

function stateOnly(state: CallItemState, kind: 'decision' | 'platform' | 'task', copy: CallsCopy) {
  if (state === 'done') return { tone: 'good' as const, label: copy.state.done };
  if (state === 'in_progress') return { tone: 'prog' as const, label: copy.state.scheduled };
  if (state === 'not_yet') return { tone: 'warn' as const, label: copy.state.toApprove };
  return {
    tone: 'neu' as const,
    label: kind === 'task' ? copy.state.noTask : copy.state.annotated,
  };
}

/** A search hit's decision: its state said in Ejecutar's words (L2). */
export function searchDecisionPill(
  state: CallItemState,
  copy: CallsCopy,
): { tone: PillTone; label: string } {
  if (state === 'done') return { tone: 'good', label: copy.state.doneInExecute };
  if (state === 'in_progress') return { tone: 'prog', label: copy.state.underWay };
  if (state === 'not_yet') return { tone: 'warn', label: copy.state.pendingInExecute };
  return { tone: 'neu', label: copy.state.annotated };
}

export function Avatar({
  person,
  color,
  size = 23,
}: {
  person: CallParticipant;
  color: string;
  size?: number;
}) {
  return (
    <i
      title={person.name}
      className="grid shrink-0 place-items-center rounded-full border-2 border-background font-bold not-italic tracking-[-0.02em] text-[#fff]"
      style={{ width: size, height: size, background: color, fontSize: size >= 23 ? 8.5 : 8 }}
    >
      {initialsOf(person.name)}
    </i>
  );
}

export function Avatars({
  people,
  colors,
}: {
  people: readonly CallParticipant[];
  colors: Map<string, string>;
}) {
  return (
    <span className="inline-flex items-center [&>i:not(:first-child)]:-ml-1">
      {people.map((person) => (
        <Avatar
          key={personKey(person)}
          person={person}
          color={colors.get(personKey(person)) ?? '#7c5cff'}
        />
      ))}
    </span>
  );
}

export function SourceIcon({
  source,
  className,
}: {
  source: CallLibraryRow['source'];
  className?: string;
}) {
  const Icon =
    source === 'listen'
      ? Radio
      : source === 'upload'
        ? ArrowUpFromLine
        : source === 'paste'
          ? ClipboardPaste
          : FileText;
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        'shrink-0',
        source === 'listen' ? 'text-[var(--live-bad)]' : 'text-muted-foreground',
        className,
      )}
    />
  );
}

/** «Escuchada en Live» · «Subida · .vtt» · «Pegada» · «De Granola». */
export function SourceLabel({
  row,
  copy,
}: {
  row: Pick<CallLibraryRow, 'source' | 'format'>;
  copy: CallsCopy;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
      <SourceIcon source={row.source} className="size-[13px]" />
      {copy.source[row.source]}
      {row.source === 'upload' ? <span>· .{row.format}</span> : null}
    </span>
  );
}

/** A phrase with the search's hits marked. */
export function Marked({ text, marks }: { text: string; marks: readonly CallTextMark[] }) {
  if (marks.length === 0) return <>{text}</>;
  const out: ReactNode[] = [];
  let at = 0;
  for (const mark of [...marks].sort((a, b) => a.start - b.start)) {
    if (mark.start < at) continue;
    if (mark.start > at) out.push(text.slice(at, mark.start));
    out.push(
      <mark
        key={mark.start}
        className="rounded-[3px] bg-amber-200 px-0.5 text-yellow-900 dark:bg-amber-800 dark:text-amber-50"
      >
        {text.slice(mark.start, mark.end)}
      </mark>,
    );
    at = mark.end;
  }
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

/**
 * One choice of a dialog's radio group, drawn as a card (L4, «Borrar»): the circle top left, the
 * title, then what it means. The whole card is the label; the radio is the app's Base UI one.
 */
export function ChoiceCard({
  value,
  title,
  badge = null,
  disabled = false,
  children,
}: {
  value: string;
  title: string;
  badge?: string | null;
  /** This one choice is off (the group's own `disabled` turns them all off). */
  disabled?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the RadioGroupItem inside (Base UI's radio, with its own input).
    <label
      className={cn(
        'relative flex cursor-pointer flex-col rounded-xl border border-[var(--live-chrome-line)] bg-[var(--live-raised)] py-[11px] pr-3 pb-3 pl-9 text-left text-xs leading-[1.4] text-[var(--live-chrome-ink-muted)]',
        'has-[[data-checked]]:border-[1.5px] has-[[data-checked]]:border-[var(--live-chrome-accent)] has-[[data-checked]]:bg-[color-mix(in_srgb,var(--live-chrome-accent-soft)_55%,var(--live-raised))]',
        'has-[[data-disabled]]:cursor-default has-[[data-disabled]:not([data-checked])]:opacity-60',
      )}
    >
      <RadioGroupItem
        value={value}
        disabled={disabled || undefined}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint`}
        className="absolute top-[13px] left-3 border-[1.5px] border-[var(--live-ink-faint)] bg-[var(--live-raised)] disabled:opacity-100 data-checked:border-[5px] data-checked:border-[var(--live-chrome-accent)] data-checked:bg-[var(--live-raised)] dark:data-checked:bg-[var(--live-raised)] [&>[data-slot=radio-group-indicator]]:hidden"
      />
      {badge ? (
        <span className="absolute top-2.5 right-2.5 rounded-full bg-[var(--live-sunken)] px-[7px] py-px text-[10.5px] font-semibold text-[var(--live-chrome-ink-muted)]">
          {badge}
        </span>
      ) : null}
      <b
        id={`${id}-title`}
        className="mb-[3px] block text-sm font-semibold text-[var(--live-chrome-ink)]"
      >
        {title}
      </b>
      <div id={`${id}-hint`}>{children}</div>
    </label>
  );
}

/** What a choice deletes (✗) and what stays (✓), one line each (L4's cards). */
export function ChoiceList({
  items,
}: {
  items: readonly (readonly [string, string])[] | readonly string[][];
}) {
  return (
    <div className="mt-1.5 grid gap-[3px]">
      {items.map(([kind, text]) => (
        <span key={text} className="flex items-start gap-1.5">
          {kind === 'y' ? (
            <CircleCheck
              aria-hidden="true"
              className="mt-px size-[13px] shrink-0 text-[var(--live-chrome-good)]"
            />
          ) : (
            <CircleX
              aria-hidden="true"
              className="mt-px size-[13px] shrink-0 text-[var(--live-chrome-bad)]"
            />
          )}
          {text}
        </span>
      ))}
    </div>
  );
}

/** The warm box that says what a change deletes before it is confirmed (L4). */
export function CallsWarning({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div
      className="rounded-xl border border-[color-mix(in_srgb,var(--live-chrome-warn)_30%,transparent)] bg-[var(--live-chrome-warn-soft)] px-3.5 py-3 text-[12.5px] leading-normal text-[color-mix(in_oklab,var(--live-warn-ink)_45%,var(--live-ink))] [&_b]:text-[color-mix(in_oklab,var(--live-warn-ink)_30%,var(--live-ink))]"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

/** «Entiendo que … no se pueden recuperar»: the box's checkbox; nothing is deleted without it. */
export function UnderstandCheck({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          'grid size-4 place-items-center rounded-[4px] border border-[var(--live-chrome-line)] bg-[var(--live-raised)] peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
          checked && 'border-[var(--live-chrome-accent)] bg-[var(--live-chrome-accent)]',
        )}
      >
        {checked ? (
          <Check className="size-[11px] stroke-[3] text-[var(--live-chrome-on-accent)]" />
        ) : null}
      </span>
      {children}
    </label>
  );
}
