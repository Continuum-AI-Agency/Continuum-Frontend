'use client';

// The brand's connections as one calm list: per platform its state, every account or page the
// brand reads (a brand can use many per platform, so each gets its own line and the row always
// offers another), when data last arrived and, when something is wrong, the problem in plain words
// with its one fix. Nothing moves at rest; violet marks only what is connected and the fix.

import { useFormatter } from 'next-intl';
import { useId, useState } from 'react';
import { FileSpreadsheet, type IconComponent, Plus, TriangleAlert } from '@/components/icons';
import { type IconComponent as BrandIconComponent, FacebookIcon } from '@/components/shared/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { PLATFORM_ICONS } from '../shell/platformIcons';
import {
  type BoardAccount,
  type BoardFix,
  type BoardRow,
  type BoardRowId,
  boardCounts,
  listedAccounts,
} from './connectionBoard';
import { useBoardCopy } from './connectionBoardCopy';

/** Where a sales source (CRM / sheet webhook) is set up. */
export const SALES_SOURCES_HREF = '/scale?tab=conversions';

/** A longer list folds to this many accounts until the member opens it. */
const ACCOUNTS_SHOWN = 5;

const ICON: Record<BoardRowId, IconComponent | BrandIconComponent> = {
  metaAds: PLATFORM_ICONS.facebook,
  facebookPage: FacebookIcon,
  instagram: PLATFORM_ICONS.instagram,
  googleAds: PLATFORM_ICONS.googleAds,
  tiktok: PLATFORM_ICONS.tiktok,
  googleAnalytics: PLATFORM_ICONS.googleAnalytics,
  crm: FileSpreadsheet,
  youtube: PLATFORM_ICONS.youtube,
  linkedin: PLATFORM_ICONS.linkedin,
  x: PLATFORM_ICONS.x,
  threads: PLATFORM_ICONS.threads,
  amazonAds: PLATFORM_ICONS.amazonAds,
  dv360: PLATFORM_ICONS.dv360,
  openai: PLATFORM_ICONS.openai,
};

const DOT: Record<BoardRow['status'], string> = {
  connected: 'bg-primary',
  attention: 'bg-warning',
  off: 'bg-muted-foreground/40',
  loading: 'bg-muted-foreground/25',
};

export type BrandConnectionsBoardProps = {
  rows: BoardRow[];
  /** Opens the brand's account picker, with the accounts of `row` listed first. */
  onAssign: (row?: BoardRowId) => void;
  assignDisabled?: boolean;
  /** Display name of a teammate whose connection an account comes through. */
  teammateName: (userId: string) => string;
  now?: Date;
};

export function BrandConnectionsBoard({
  rows,
  onAssign,
  assignDisabled,
  teammateName,
  now,
}: BrandConnectionsBoardProps) {
  const { copy } = useBoardCopy();
  const counts = boardCounts(rows);

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="connections-board">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground" data-testid="connections-board-counts">
          {copy.counts(counts)}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="w-full sm:w-auto"
          onClick={() => onAssign()}
          disabled={assignDisabled}
        >
          {copy.manage}
        </Button>
      </div>
      <ul
        aria-label={copy.listLabel}
        className="divide-y divide-border/60 rounded-xl border border-border/60"
      >
        {rows.map((row) => (
          <BoardRowItem
            key={row.id}
            row={row}
            onAssign={onAssign}
            assignDisabled={assignDisabled}
            teammateName={teammateName}
            now={now}
          />
        ))}
      </ul>
    </div>
  );
}

function BoardRowItem({
  row,
  onAssign,
  assignDisabled,
  teammateName,
  now,
}: {
  row: BoardRow;
  onAssign: (row?: BoardRowId) => void;
  assignDisabled?: boolean;
  teammateName: (userId: string) => string;
  now?: Date;
}) {
  const { copy } = useBoardCopy();
  const format = useFormatter();
  const label = copy.label[row.id];
  const Icon = ICON[row.id];
  const when = (at: string) => format.relativeTime(new Date(at), now ?? new Date());

  const count = row.accounts.length;
  const syncLine = row.lastSyncAt
    ? copy.lastSync(when(row.lastSyncAt))
    : row.linkedAt
      ? copy.linked(when(row.linkedAt))
      : row.id === 'crm' && count > 0
        ? copy.noDataYet
        : null;

  return (
    <li
      className="px-4 py-4"
      data-testid={`connection-row-${row.id}`}
      data-status={row.status}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted/50">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-sm font-medium text-foreground">{label}</h3>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                className={cn('inline-block size-2 shrink-0 rounded-full', DOT[row.status])}
                aria-hidden="true"
              />
              {copy.status[row.status]}
            </span>
            {count > 0 ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {row.id === 'crm' ? copy.sourceCount(count) : copy.accountCount(count)}
              </span>
            ) : null}
          </div>
          {row.status !== 'loading' && count === 0 ? (
            <p className="text-xs text-muted-foreground">
              {row.id === 'crm' ? copy.noSources : copy.noAccounts}
            </p>
          ) : null}
          {syncLine ? <p className="text-xs text-muted-foreground">{syncLine}</p> : null}
          {row.problem ? (
            <p className="flex items-start gap-1.5 text-xs text-foreground" role="note">
              <TriangleAlert
                className={cn(
                  'mt-px size-3.5 shrink-0',
                  row.status === 'attention' ? 'text-warning' : 'text-muted-foreground',
                )}
                aria-hidden="true"
              />
              <span>{copy.problem(row.problem, label, row.brokenCount)}</span>
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
        {row.fix ? (
          <FixAction
            fix={row.fix}
            label={label}
            onAssign={() => onAssign(row.id)}
            disabled={assignDisabled}
            primary={row.status === 'attention'}
          />
        ) : null}
        {count > 0 ? (
          <AddAccount
            isCrm={row.id === 'crm'}
            label={label}
            onAssign={() => onAssign(row.id)}
            disabled={assignDisabled}
          />
        ) : null}
      </div>
      </div>
      {count > 0 ? (
        <AccountList
          label={label}
          accounts={row.accounts}
          isCrm={row.id === 'crm'}
          teammateName={teammateName}
        />
      ) : null}
    </li>
  );
}

function AccountList({
  label,
  accounts,
  isCrm,
  teammateName,
}: {
  label: string;
  accounts: BoardAccount[];
  isCrm: boolean;
  teammateName: (userId: string) => string;
}) {
  const { copy } = useBoardCopy();
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  return (
    <div className="mt-3 sm:pl-12">
      <ul id={listId} aria-label={label} className="divide-y divide-border/40">
        {listedAccounts(accounts, expanded, ACCOUNTS_SHOWN).map((account) => (
          <li
            key={account.id}
            className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 text-sm"
          >
            <span className="min-w-0 truncate text-foreground">{account.name}</span>
            {account.externalId && account.externalId !== account.name ? (
              <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
                {account.externalId}
              </span>
            ) : null}
            {account.isAds ? (
              <span className="text-xs text-muted-foreground">{copy.ads}</span>
            ) : null}
            {account.viaUserId ? (
              <span className="text-xs text-muted-foreground">
                {copy.via(teammateName(account.viaUserId))}
              </span>
            ) : null}
            {account.broken ? (
              <span className="text-xs text-warning">{isCrm ? copy.paused : copy.broken}</span>
            ) : null}
          </li>
        ))}
      </ul>
      {accounts.length > ACCOUNTS_SHOWN ? (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 mt-1 text-muted-foreground"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? copy.showFewer : copy.showAll(accounts.length)}
        </Button>
      ) : null}
    </div>
  );
}

function AddAccount({
  isCrm,
  label,
  onAssign,
  disabled,
}: {
  isCrm: boolean;
  label: string;
  onAssign: () => void;
  disabled?: boolean;
}) {
  const { copy } = useBoardCopy();
  const text = isCrm ? copy.addSource : copy.addAccount;
  const className = 'w-full shrink-0 gap-1.5 sm:w-auto';
  if (isCrm)
    return (
      <Link
        href={SALES_SOURCES_HREF}
        aria-label={`${text} · ${label}`}
        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), className)}
      >
        <Plus className="size-3.5" aria-hidden="true" />
        {text}
      </Link>
    );
  return (
    <Button
      variant="outline"
      size="sm"
      className={className}
      onClick={onAssign}
      disabled={disabled}
      aria-label={`${text} · ${label}`}
    >
      <Plus className="size-3.5" aria-hidden="true" />
      {text}
    </Button>
  );
}

function FixAction({
  fix,
  label,
  onAssign,
  disabled,
  primary,
}: {
  fix: BoardFix;
  label: string;
  onAssign: () => void;
  disabled?: boolean;
  primary: boolean;
}) {
  const { copy } = useBoardCopy();
  const variant = primary ? 'default' : 'outline';
  const className = 'w-full shrink-0 sm:w-auto';
  const ariaLabel = `${copy.fix[fix]} · ${label}`;
  if (fix === 'crm_setup' || fix === 'crm_review')
    return (
      <Link
        href={SALES_SOURCES_HREF}
        aria-label={ariaLabel}
        className={cn(buttonVariants({ variant, size: 'sm' }), className)}
      >
        {copy.fix[fix]}
      </Link>
    );
  return (
    <Button
      variant={variant}
      size="sm"
      className={className}
      onClick={onAssign}
      disabled={disabled}
      aria-label={ariaLabel}
    >
      {copy.fix[fix]}
    </Button>
  );
}
