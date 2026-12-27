'use client';

// The browser Settings → Skills uses for both skills and prompts. A list beside a detail
// pane: arrow keys walk the list, the selection glides between rows, the pane cross-fades
// to the selected entry, and rows a filter removes slide out rather than vanish. Below
// lg the pane opens under the selected row instead. Motion follows the OS
// reduced-motion setting through MotionConfig.

import { Archive, ChevronRight, Search } from '@/components/icons';
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, type ReactNode, useId, useState } from 'react';
import { Pill } from '@/components/kibo-ui/pill';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { useToast } from '@/components/ui/ToastProvider';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';
import { highlightParts, withoutRepeatedTitle } from './filterSkills';

export type BrowserEntry = {
  id: string;
  title: string;
  badge?: string | null;
  summary?: string | null;
  icon: ReactNode;
};

export type BrowserGroup = {
  id: string;
  label: string;
  // Set apart from the label in tabular figures, e.g. "3" or "2/25" while filtering.
  count: string;
  entries: BrowserEntry[];
  empty: string;
  // A group that folds, like the read-only library. Omitted: always open.
  fold?: { open: boolean; onOpenChange: (open: boolean) => void };
};

const ease = { type: 'spring', bounce: 0, duration: 0.28 } as const;

// Directives and prompt bodies are Markdown, set on the 15px reading step of the app's scale
// (the Jaina body step). Streamdown's own headings run 30px down to 14px with 24px above
// each, which shouts inside a pane: here they step down from 16px and sit close to their text.
const READING_PROSE = [
  'text-md leading-6 text-foreground',
  '[&_h1]:mt-5 [&_h1]:mb-1.5 [&_h1]:text-base [&_h1]:tracking-tight',
  '[&_h2]:mt-5 [&_h2]:mb-1.5 [&_h2]:text-base [&_h2]:tracking-tight',
  '[&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:text-md',
  '[&_h4]:mt-4 [&_h4]:mb-1 [&_h4]:text-sm [&_h5]:text-sm [&_h6]:text-sm',
  '[&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-0.5 [&_li]:pl-0.5',
  '[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:not-italic',
  '[&_strong]:font-semibold [&_code]:font-mono [&_code]:text-sm',
  '[&>*:first-child]:mt-0 [&>*:first-child>*:first-child]:mt-0',
].join(' ');

export function LibraryBrowser({
  toolbar,
  intro,
  groups,
  query,
  selectedId,
  onSelect,
  flashId,
  detailKey,
  detail,
  emptyDetail,
}: {
  toolbar: ReactNode;
  // Shown above the groups, e.g. a new-entry form when the pane is not beside the list.
  intro?: ReactNode;
  groups: BrowserGroup[];
  query: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  // An entry that just saved flashes once so the eye finds it.
  flashId?: string | null;
  // Changes whenever the pane shows something else, so the swap animates.
  detailKey: string | null;
  detail: ReactNode;
  emptyDetail: ReactNode;
}) {
  // With nothing to list and nothing open, the pane would only repeat the empty message.
  const split =
    useMediaQuery('(min-width: 1024px)') &&
    (detailKey !== null || groups.some((group) => group.entries.length > 0));
  const marker = useId();

  // Up/Down/Home/End move through every visible entry, across groups.
  function walk(e: KeyboardEvent<HTMLButtonElement>) {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    const list = e.currentTarget.closest('[data-browser-list]');
    if (!list || !keys.includes(e.key)) return;
    const items = [...list.querySelectorAll<HTMLButtonElement>('[data-browser-entry]')];
    if (items.length === 0) return;
    e.preventDefault();
    const at = items.indexOf(e.currentTarget);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : Math.min(items.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)));
    items[next]?.focus();
    const id = items[next]?.dataset.browserEntry;
    if (id) onSelect(id);
  }

  const pane = (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={detailKey ?? 'empty'}
        initial={split ? { opacity: 0, x: 12 } : { opacity: 0, height: 0 }}
        animate={split ? { opacity: 1, x: 0 } : { opacity: 1, height: 'auto' }}
        exit={split ? { opacity: 0, x: -12 } : { opacity: 0, height: 0 }}
        transition={ease}
        className={split ? undefined : 'overflow-hidden'}
      >
        {detailKey ? detail : emptyDetail}
      </motion.div>
    </AnimatePresence>
  );

  const groupList = (group: BrowserGroup) => (
    <ul className="flex flex-col">
      <AnimatePresence initial={false} mode="popLayout">
        {group.entries.map((entry) => {
          const selected = entry.id === selectedId;
          return (
            <motion.li
              key={entry.id}
              layout="position"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={ease}
            >
              <button
                type="button"
                data-browser-entry={entry.id}
                aria-current={selected || undefined}
                tabIndex={selected || (!selectedId && entry === group.entries[0]) ? 0 : -1}
                onClick={() => onSelect(entry.id)}
                onKeyDown={walk}
                className="group/entry relative flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]"
              >
                {selected && (
                  <motion.span
                    aria-hidden
                    layoutId={`${marker}-selected`}
                    transition={ease}
                    className="absolute inset-0 rounded-md bg-muted"
                  />
                )}
                {flashId === entry.id && (
                  <motion.span
                    aria-hidden
                    initial={{ opacity: 0.55 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 1.4, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-md bg-[var(--ring)]/25"
                  />
                )}
                <span
                  className={cn(
                    'relative grid size-7 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground transition-colors [&_svg]:size-3.5',
                    selected && 'border-[var(--ring)]/40 text-foreground',
                  )}
                >
                  {entry.icon}
                </span>
                <span className="relative flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-sm font-medium tracking-tight">
                      <Highlight text={entry.title} query={query} />
                    </span>
                    {entry.badge && (
                      <Pill className="shrink-0 px-1.5 text-muted-foreground">{entry.badge}</Pill>
                    )}
                  </span>
                  {entry.summary && (
                    <span className="truncate text-xs leading-5 text-muted-foreground">
                      <Highlight text={entry.summary} query={query} />
                    </span>
                  )}
                </span>
              </button>
              {!split && selected && pane}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">{toolbar}</div>
        <div
          className={cn(
            'grid gap-4',
            split && 'grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] items-start gap-6',
          )}
        >
          <LayoutGroup id={marker}>
            <div
              className={cn(
                'flex min-w-0 flex-col gap-4',
                split && 'max-h-[min(36rem,70dvh)] overflow-y-auto pr-1',
              )}
            data-browser-list
            >
              {!split && intro}
              {groups.map((group) => {
                const heading = (
                  <>
                    <span className="text-foreground">{group.label}</span>
                    <span className="font-normal tabular-nums text-muted-foreground">
                      {group.count}
                    </span>
                    {group.entries.length === 0 && <span className="sr-only">: {group.empty}</span>}
                  </>
                );
                const body =
                  group.entries.length > 0 ? (
                    groupList(group)
                  ) : (
                    <p className="px-2 text-sm text-muted-foreground">{group.empty}</p>
                  );
                if (!group.fold) {
                  return (
                    <section key={group.id} className="flex flex-col gap-1">
                      <h3 className="flex items-baseline gap-1.5 px-2 text-xs font-semibold">
                        {heading}
                      </h3>
                      {body}
                    </section>
                  );
                }
                return (
                  <Collapsible
                    key={group.id}
                    open={group.fold.open}
                    onOpenChange={group.fold.onOpenChange}
                    className="flex flex-col gap-1"
                  >
                    <CollapsibleTrigger className="group/fold flex w-fit items-center gap-1.5 rounded-md px-2 text-left text-xs font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                      <ChevronRight
                        aria-hidden
                        className="size-3.5 transition-transform group-data-[panel-open]/fold:rotate-90"
                      />
                      {heading}
                    </CollapsibleTrigger>
                    <CollapsibleContent className="h-[var(--collapsible-panel-height)] overflow-hidden transition-[height] duration-200 ease-out data-[ending-style]:h-0 data-[starting-style]:h-0">
                      {body}
                    </CollapsibleContent>
                  </Collapsible>
                );
              })}
            </div>
          </LayoutGroup>
          {split && <div className="min-w-0 lg:sticky lg:top-4">{pane}</div>}
        </div>
      </div>
    </MotionConfig>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  return highlightParts(text, query).map((part, i) =>
    part.match ? (
      <mark key={i} className="rounded-sm bg-[var(--ring)]/20 text-inherit">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

export function LibrarySearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <InputGroup className="min-w-48 flex-1">
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('');
        }}
        placeholder={label}
        aria-label={label}
      />
    </InputGroup>
  );
}

// The pane's reading view: what the entry is, its full text, its tags, and what can be done.
export function LibraryDetail({
  icon,
  title,
  badge,
  description,
  body,
  tags,
  actions,
}: {
  icon: ReactNode;
  title: string;
  badge?: string | null;
  description?: string | null;
  body: string;
  tags: string[];
  actions: ReactNode;
}) {
  return (
    <article className="flex flex-col gap-4 py-1">
      {/* Below lg the detail sits under its own row, which already names it. */}
      <header className="hidden items-center gap-3 lg:flex">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-background text-foreground [&_svg]:size-4">
          {icon}
        </span>
        <h3 className="flex flex-wrap items-center gap-2 text-xl leading-tight font-semibold tracking-tight text-balance">
          {title}
          {badge && <Pill className="px-1.5 text-muted-foreground">{badge}</Pill>}
        </h3>
      </header>
      {description && (
        <p className="max-w-[65ch] text-md leading-6 text-pretty text-muted-foreground">
          {description}
        </p>
      )}
      <div
        data-directives
        className="max-h-[24rem] overflow-auto border-l-2 border-[var(--ring)]/30 pl-4"
      >
        <div className="max-w-[68ch]">
          <SafeMarkdown
            content={withoutRepeatedTitle(body, title)}
            mode="static"
            className={READING_PROSE}
          />
        </div>
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <Pill key={tag} variant="outline" className="text-muted-foreground">
              {tag}
            </Pill>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">{actions}</div>
    </article>
  );
}

// Archiving has no undo here, so it asks first; a failure keeps the dialog open and says so.
export function ArchiveButton({
  name,
  description,
  failure,
  onArchiveAction,
}: {
  name: string;
  description: string;
  failure: string;
  onArchiveAction: () => Promise<void> | void;
}) {
  const uiText = useTranslations('common');
  const { show } = useToast();
  const [archiving, setArchiving] = useState(false);
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={uiText('m_d1d13bc9f9', { v0: name })}
            className="mr-auto text-muted-foreground hover:text-destructive"
          >
            <Archive aria-hidden />
            {uiText('archive')}
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{uiText('m_d1d13bc9f9', { v0: name })}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{uiText('cancel_19766ed')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={archiving}
            onClick={async () => {
              setArchiving(true);
              try {
                await onArchiveAction();
                setOpen(false);
              } catch {
                show({ title: failure, variant: 'error' });
              } finally {
                setArchiving(false);
              }
            }}
          >
            {uiText('archive')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}