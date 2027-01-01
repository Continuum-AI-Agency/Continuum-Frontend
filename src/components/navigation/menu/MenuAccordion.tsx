'use client';

// The open menu (248 px) and the phone drawer (312 px, 46 px rows): Live and Chat, then each group
// as an accordion that opens in place to its sections and tools. Ajustes is the same kind of group,
// at the foot beside the profile.

import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight } from '@/components/icons';
import { Link } from '@/i18n/navigation';
import { intentProps } from '@/lib/intent';
import { cn } from '@/lib/utils';
import type { MenuEntry, MenuGroup, MenuModel, MenuRow } from './menuModel';
import type { RowHandlers } from './NavGroupMenu';
import {
  HOT_TRAIL,
  NAV_GLYPH,
  WIDE_SECTION_LABEL,
  WIDE_TRAIL,
  wideRow,
  wideSubRow,
} from './navStyles';

const CHEVRON = 'size-[16px] shrink-0 text-[var(--live-chrome-ink-faint)]';

function EntryLink({
  entry,
  tall,
  onIntent,
  testId,
}: {
  entry: MenuEntry;
  tall: boolean;
  onIntent?: () => void;
  testId: string;
}) {
  const Icon = entry.icon;
  return (
    <Link
      href={entry.href}
      aria-current={entry.current ? 'page' : undefined}
      className={wideRow(tall, entry.current)}
      data-testid={testId}
      {...(onIntent ? intentProps(onIntent) : {})}
    >
      <Icon
        className={cn(NAV_GLYPH, !entry.current && 'text-[var(--live-chrome-ink-muted)]')}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 truncate">{entry.label}</span>
    </Link>
  );
}

function SubRow({ row, tall, handlers }: { row: MenuRow; tall: boolean; handlers: RowHandlers }) {
  const Icon = row.icon;
  const body = (
    <>
      <Icon aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.trail ? <span className={cn(WIDE_TRAIL, row.hot && HOT_TRAIL)}>{row.trail}</span> : null}
    </>
  );
  const className = wideSubRow(tall, row.current);
  if (row.soon) {
    return (
      <div
        aria-disabled="true"
        className={cn(
          className,
          'cursor-default text-[var(--live-chrome-ink-muted)] [&>svg]:opacity-55',
        )}
        data-testid={`nav-row-${row.id}`}
      >
        {body}
      </div>
    );
  }
  if (row.href) {
    return (
      <Link
        href={row.href}
        aria-current={row.current ? 'page' : undefined}
        className={className}
        onClick={() => handlers.onPick?.(row)}
        data-testid={`nav-row-${row.id}`}
        {...(handlers.onIntent ? intentProps(() => handlers.onIntent?.(row)) : {})}
      >
        {body}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        handlers.onPick?.(row);
        handlers.onAction(row);
      }}
      data-testid={`nav-row-${row.id}`}
    >
      {body}
    </button>
  );
}

export function AccordionGroup({
  group,
  tall,
  open,
  onToggle,
  handlers,
}: {
  group: MenuGroup;
  tall: boolean;
  open: boolean;
  onToggle: () => void;
  handlers: RowHandlers;
}) {
  const Icon = group.icon;
  const listId = `nav-accordion-${group.id}`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={group.news ?? undefined}
        onClick={onToggle}
        className={cn(
          wideRow(tall),
          group.current && !open && 'text-[var(--live-chrome-accent-ink)]',
        )}
        data-testid={`nav-accordion-${group.id}`}
      >
        <span className="relative inline-flex">
          <Icon
            className={cn(
              NAV_GLYPH,
              group.current && !open
                ? 'text-[var(--live-chrome-accent-ink)]'
                : 'text-[var(--live-chrome-ink-muted)]',
            )}
            aria-hidden="true"
          />
          {group.news ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-[3px] -right-[5px] size-[8px] rounded-full bg-[var(--live-chrome-accent)] ring-2 ring-[var(--live-surface)]"
            />
          ) : null}
        </span>
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        {open ? (
          <ChevronDown className={CHEVRON} aria-hidden="true" />
        ) : (
          <ChevronRight className={CHEVRON} aria-hidden="true" />
        )}
      </button>
      {open ? (
        <div id={listId} className="flex flex-col gap-px pb-[4px]">
          {group.sections.map((section, index) => (
            <div key={section.label ?? `section-${index}`} className="flex flex-col gap-px">
              {section.label ? <div className={WIDE_SECTION_LABEL}>{section.label}</div> : null}
              {section.rows.map((row) => (
                <SubRow key={row.id} row={row} tall={tall} handlers={handlers} />
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function MenuAccordion({
  model,
  tall,
  openGroups,
  onToggleGroup,
  handlers,
  onIntent,
}: {
  model: MenuModel;
  tall: boolean;
  openGroups: ReadonlySet<string>;
  onToggleGroup: (id: string) => void;
  handlers: RowHandlers;
  onIntent?: (href: string) => void;
}) {
  const t = useTranslations('navigation');
  return (
    <nav aria-label={t('navMenuLabel')} className="flex flex-col gap-[2px] px-[10px] pt-[10px]">
      <EntryLink
        entry={model.home}
        tall={tall}
        onIntent={onIntent ? () => onIntent(model.home.href) : undefined}
        testId="nav-home"
      />
      <EntryLink
        entry={model.chat}
        tall={tall}
        onIntent={onIntent ? () => onIntent(model.chat.href) : undefined}
        testId="nav-chat"
      />
      <div className="my-[6px] h-px bg-[var(--live-chrome-line)]" />
      {model.groups.map((group) => (
        <AccordionGroup
          key={group.id}
          group={group}
          tall={tall}
          open={openGroups.has(group.id)}
          onToggle={() => onToggleGroup(group.id)}
          handlers={handlers}
        />
      ))}
    </nav>
  );
}
