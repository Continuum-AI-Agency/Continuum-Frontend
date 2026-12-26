'use client';

// The brand's connections as one calm list: per platform its state, the accounts or pages the
// brand reads, when data last arrived and, when something is wrong, the problem in plain words
// with its one fix. Nothing moves at rest; violet marks only what is connected and the fix.

import { useFormatter } from 'next-intl';
import { FileSpreadsheet, type IconComponent, TriangleAlert } from '@/components/icons';
import { type IconComponent as BrandIconComponent, FacebookIcon } from '@/components/shared/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { PLATFORM_ICONS } from '../shell/platformIcons';
import { type BoardFix, type BoardRow, type BoardRowId, boardCounts } from './connectionBoard';
import { useBoardCopy } from './connectionBoardCopy';

/** Where a sales source (CRM / sheet webhook) is set up. */
export const SALES_SOURCES_HREF = '/scale?tab=conversions';

const ACCOUNTS_SHOWN = 3;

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
  /** Opens the brand's account picker, which also connects and reconnects platforms. */
  onAssign: () => void;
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
          onClick={onAssign}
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
  onAssign: () => void;
  assignDisabled?: boolean;
  teammateName: (userId: string) => string;
  now?: Date;
}) {
  const { copy } = useBoardCopy();
  const format = useFormatter();
  const label = copy.label[row.id];
  const Icon = ICON[row.id];
  const when = (at: string) => format.relativeTime(new Date(at), now ?? new Date());

  const shown = row.accounts.slice(0, ACCOUNTS_SHOWN);
  const hidden = row.accounts.length - shown.length;
  const syncLine = row.lastSyncAt
    ? copy.lastSync(when(row.lastSyncAt))
    : row.linkedAt
      ? copy.linked(when(row.linkedAt))
      : row.id === 'crm' && row.accounts.length > 0
        ? copy.noDataYet
        : null;

  return (
    <li
      className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between"
      data-testid={`connection-row-${row.id}`}
      data-status={row.status}
    >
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
          </div>
          {row.status !== 'loading' ? (
            <p className="break-words text-xs text-muted-foreground">
              {shown.length === 0
                ? row.id === 'crm'
                  ? copy.noSources
                  : copy.noAccounts
                : shown.map((account, index) => (
                    <span key={account.id}>
                      {index > 0 ? ', ' : null}
                      <span className={cn(account.broken ? 'text-warning' : 'text-foreground')}>
                        {account.name}
                      </span>
                      {account.isAds ? ` (${copy.ads})` : null}
                      {row.id === 'crm' && account.broken ? ` (${copy.paused})` : null}
                      {account.viaUserId ? ` · ${copy.via(teammateName(account.viaUserId))}` : null}
                    </span>
                  ))}
              {hidden > 0 ? ` ${copy.more(hidden)}` : null}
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
      {row.fix ? (
        <FixAction
          fix={row.fix}
          label={label}
          onAssign={onAssign}
          disabled={assignDisabled}
          primary={row.status === 'attention'}
        />
      ) : null}
    </li>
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
