'use client';

// The brand's connections as one calm list: per platform its state, every account or page the
// brand reads (a brand can use many per platform, so each gets its own line and the row always
// offers another), when data last arrived and, when something is wrong, the problem in plain words
// with its one fix. Nothing moves at rest; violet marks only what is connected and the fix.

import { useFormatter } from 'next-intl';
import { useId, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  type IconComponent,
  Plus,
  TriangleAlert,
  Zap,
} from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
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
  twinGroups,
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
  /** Takes one link off the brand (the unused twin of an account linked twice). */
  onRemove?: (accountId: string) => void;
  assignDisabled?: boolean;
  /** Display name of a teammate whose connection an account comes through. */
  teammateName: (userId: string) => string;
  now?: Date;
};

export function BrandConnectionsBoard({
  rows,
  onAssign,
  onRemove,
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
            onRemove={onRemove}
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
  onRemove,
  assignDisabled,
  teammateName,
  now,
}: {
  row: BoardRow;
  onAssign: (row?: BoardRowId) => void;
  onRemove?: (accountId: string) => void;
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
    <li className="px-4 py-4" data-testid={`connection-row-${row.id}`} data-status={row.status}>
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
          twinActions={{
            onRemove: (id) => onRemove?.(id),
            onReconnect: () => onAssign(row.id),
            disabled: assignDisabled || !onRemove,
          }}
        />
      ) : null}
    </li>
  );
}

type TwinActions = {
  onRemove: (accountId: string) => void;
  onReconnect: () => void;
  disabled?: boolean;
};

function AccountList({
  label,
  accounts,
  isCrm,
  teammateName,
  twinActions,
}: {
  label: string;
  accounts: BoardAccount[];
  isCrm: boolean;
  teammateName: (userId: string) => string;
  twinActions: TwinActions;
}) {
  const { copy } = useBoardCopy();
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  return (
    <div className="mt-3 sm:pl-12">
      <ul id={listId} aria-label={label} className="divide-y divide-border/40">
        {twinGroups(listedAccounts(accounts, expanded, ACCOUNTS_SHOWN)).map((group) =>
          group.kind === 'twins' ? (
            <TwinGroup
              key={`twins-${group.externalId}`}
              name={group.name}
              accounts={group.accounts}
              teammateName={teammateName}
              actions={twinActions}
            />
          ) : (
            <AccountLine
              key={group.account.id}
              account={group.account}
              isCrm={isCrm}
              teammateName={teammateName}
            />
          ),
        )}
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

function AccountLine({
  account,
  isCrm,
  teammateName,
}: {
  account: BoardAccount;
  isCrm: boolean;
  teammateName: (userId: string) => string;
}) {
  const { copy } = useBoardCopy();
  return (
    <li className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 text-sm">
      <span className="min-w-0 truncate text-foreground">{account.name}</span>
      {account.externalId && account.externalId !== account.name ? (
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
          {account.externalId}
        </span>
      ) : null}
      {account.isAds ? <span className="text-xs text-muted-foreground">{copy.ads}</span> : null}
      {account.viaUserId ? (
        <span className="text-xs text-muted-foreground">
          {copy.via(teammateName(account.viaUserId))}
        </span>
      ) : null}
      {account.broken ? (
        <span className="text-xs text-warning">{isCrm ? copy.paused : copy.broken}</span>
      ) : null}
    </li>
  );
}

/**
 * One account linked twice (mockup 04, approved 2026-12-29): reads take the up-to-date link; the
 * other is marked «No se usa», with «Quitar esta conexión» first (the read link already covers the
 * account) and «Volver a conectar».
 */
function TwinGroup({
  name,
  accounts,
  teammateName,
  actions,
}: {
  name: string;
  accounts: BoardAccount[];
  teammateName: (userId: string) => string;
  actions: TwinActions;
}) {
  const { copy } = useBoardCopy();
  const format = useFormatter();
  const dateOf = (at: string | null) =>
    at && !Number.isNaN(Date.parse(at))
      ? format.dateTime(new Date(at), { day: 'numeric', month: 'short', year: 'numeric' })
      : null;
  return (
    <li className="py-2" data-testid="connection-twins">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate text-sm text-foreground">{name}</span>
        <Pill variant="warning">{copy.twin.pill}</Pill>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">{copy.twin.note}</p>
      <ul className="mt-2 divide-y divide-border/40 border-l-2 border-border/60 pl-3">
        {accounts.map((account) => {
          const twin = account.twin;
          if (!twin) return null;
          const owner = copy.twin.owner(account.viaUserId ? teammateName(account.viaUserId) : null);
          const date = dateOf(twin.renewedAt);
          const when = date
            ? twin.readFrom
              ? copy.twin.renewed(date)
              : copy.twin.lastTime(date)
            : null;
          const grant =
            twin.readGrant === 'granted'
              ? copy.twin.granted
              : twin.readGrant === 'lacking'
                ? copy.twin.lacking
                : null;
          const line = [
            grant,
            twin.needsReconnect ? copy.twin.expired : null,
            twin.readFrom ? copy.twin.readHere : copy.twin.notUsed,
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li
              key={account.id}
              className="flex flex-col gap-2 py-2 sm:flex-row sm:items-start sm:justify-between"
              data-testid="connection-twin"
              data-read={twin.readFrom ? 'true' : 'false'}
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-foreground">
                  {when ? `${owner} · ${when}` : owner}
                </p>
                <p className="text-xs text-muted-foreground">{line}</p>
                {twin.readFrom ? null : (
                  <div className="flex flex-wrap gap-2 pt-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-destructive/40 text-destructive hover:text-destructive"
                      onClick={() => actions.onRemove(account.id)}
                      disabled={actions.disabled}
                    >
                      {copy.twin.remove}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5"
                      onClick={actions.onReconnect}
                      disabled={actions.disabled}
                    >
                      <Zap className="size-3.5" aria-hidden="true" />
                      {copy.twin.reconnect}
                    </Button>
                  </div>
                )}
              </div>
              {twin.readFrom ? (
                <Pill variant="success" className="self-start">
                  <Check className="size-3" aria-hidden="true" />
                  {copy.twin.pillRead}
                </Pill>
              ) : (
                <Pill variant="destructive" className="self-start">
                  {copy.twin.pillUnused}
                </Pill>
              )}
            </li>
          );
        })}
      </ul>
    </li>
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
