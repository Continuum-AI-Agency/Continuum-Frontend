'use client';

// Two small composer controls, side by side in the existing actions row (no extra row):
//   Contexto   — accounts the agent reads for analysis. Says so, and never names a target.
//   Publicar en — the explicit destination per network, with its icon and @handle or Page name.
// Each opens a popover of per-network radio groups (arrow keys move, a click or tap chooses),
// so both work by keyboard, mouse and touch. Labels are always handles or names, never ids.

import { Radio as RadioPrimitive } from '@base-ui/react/radio';
import { PUBLISH_PLATFORM_LABELS, type PublishPlatform } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { ChevronDown, ScanSearch, TriangleAlert } from '@/components/icons';
import type {
  DestinationIssue,
  OrganicAccountScope,
  ResolvedDestination,
} from '@/components/organic/hooks/useOrganicAccountScope';
import { INTEGRATIONS_SETTINGS_HREF } from '@/components/organic/primitives/DraftReviewChrome';
import { PlatformIcon } from '@/components/organic/primitives/PlatformSelector';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RadioGroup } from '@/components/ui/radio-group';
import {
  accountName,
  accountsForPlatform,
  type PublishAccount,
} from '@/lib/organic/publishTargets';
import { cn } from '@/lib/utils';

const NONE = '__none__';

const triggerClass =
  'h-8 max-w-[min(100%,14rem)] gap-1.5 px-2 text-xs font-normal @max-[20rem]/organic-composer:gap-1 @max-[20rem]/organic-composer:px-1.5';
const optionClass =
  'flex min-h-8 min-w-0 flex-1 cursor-default items-center gap-2 rounded-md px-2 py-1 text-sm outline-none select-none hover:bg-muted focus-visible:bg-accent focus-visible:ring-1 focus-visible:ring-ring data-checked:font-medium data-disabled:cursor-not-allowed data-disabled:text-muted-foreground data-disabled:hover:bg-transparent';

type UiText = ReturnType<typeof useTranslations<'organic'>>;

export function destinationIssueText(
  issue: DestinationIssue,
  destinations: readonly ResolvedDestination[],
  uiText: UiText,
): string {
  const reconnect = destinations.find((row) => row.status === 'reconnect');
  return uiText('accountScopeIssue', {
    reason: issue,
    account: reconnect && 'label' in reconnect ? reconnect.label : '',
  });
}

export function OrganicAccountScopeControls({
  scope,
  disabled = false,
}: {
  scope: OrganicAccountScope;
  disabled?: boolean;
}) {
  const uiText = useTranslations('organic');
  if (scope.platforms.length === 0 && !scope.accountsLoading) return null;
  return (
    <>
      <ContextControl scope={scope} disabled={disabled} uiText={uiText} />
      <DestinationControl scope={scope} disabled={disabled} uiText={uiText} />
    </>
  );
}

function ContextControl({
  scope,
  disabled,
  uiText,
}: {
  scope: OrganicAccountScope;
  disabled: boolean;
  uiText: UiText;
}) {
  const names = scope.context.map((row) => `${PUBLISH_PLATFORM_LABELS[row.platform]} ${row.label}`);
  const summary = names.length > 0 ? names.join(', ') : uiText('accountScopeNoContext');
  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled || scope.accountsLoading}
        render={
          <Button
            variant="outline"
            size="sm"
            className={triggerClass}
            aria-label={uiText('accountScopeContextAria', { accounts: summary })}
            title={summary}
            data-scope="context"
          >
            <ScanSearch
              className="size-3.5 shrink-0 opacity-70 @max-[20rem]/organic-composer:hidden"
              aria-hidden="true"
            />
            <span className="font-medium">{uiText('accountScopeContext')}</span>
            <span className="min-w-0 truncate text-muted-foreground @max-[26rem]/organic-composer:hidden">
              {uiText('accountScopeCount', { count: scope.context.length })}
            </span>
            <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden="true" />
          </Button>
        }
      />
      <PopoverContent
        align="start"
        side="top"
        className="max-h-(--available-height) w-72 max-w-(--available-width) overflow-y-auto p-1.5"
      >
        <MenuHeading
          title={uiText('accountScopeContext')}
          hint={uiText('accountScopeContextHint')}
        />
        {scope.platforms.map((platform) => (
          <NetworkGroup
            key={platform}
            platform={platform}
            accounts={accountsForPlatform(scope.accounts, platform)}
            selectedId={scope.context.find((row) => row.platform === platform)?.account.id ?? null}
            groupLabel={uiText('accountScopeContextGroup', {
              platform: PUBLISH_PLATFORM_LABELS[platform],
            })}
            noneLabel={uiText('accountScopeNoContextHere')}
            allowReauth
            onSelect={(accountId) => scope.setContextAccount(platform, accountId)}
            uiText={uiText}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}

function DestinationControl({
  scope,
  disabled,
  uiText,
}: {
  scope: OrganicAccountScope;
  disabled: boolean;
  uiText: UiText;
}) {
  const issue = scope.issue;
  const ready = scope.destinations.filter((row) => row.status === 'ready');
  const summary =
    ready.length > 0
      ? ready
          .map(
            (row) => `${PUBLISH_PLATFORM_LABELS[row.platform]} ${'label' in row ? row.label : ''}`,
          )
          .join(', ')
      : uiText('accountScopeChooseDestination');
  const issueText = issue ? destinationIssueText(issue, scope.destinations, uiText) : null;
  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled || scope.accountsLoading}
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn(triggerClass, issue && 'border-amber-500/60 text-foreground')}
            aria-label={uiText('accountScopePostToAria', {
              accounts: issueText ? `${summary}. ${issueText}` : summary,
            })}
            title={issueText ?? summary}
            data-scope="posting"
            data-issue={issue ?? undefined}
          >
            <span className="font-medium">{uiText('accountScopePostTo')}</span>
            {ready[0] && (
              <span className="inline-flex shrink-0">
                <PlatformIcon platform={ready[0].platform} className="size-3.5" />
              </span>
            )}
            <span className="min-w-0 truncate text-muted-foreground @max-[20rem]/organic-composer:hidden">
              {ready[0]?.label ?? uiText('accountScopeChooseDestination')}
            </span>
            {ready.length > 1 && (
              <span className="shrink-0 text-muted-foreground">
                {uiText('accountScopeMore', { count: ready.length - 1 })}
              </span>
            )}
            {issue ? (
              <TriangleAlert className="size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            ) : null}
            <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden="true" />
          </Button>
        }
      />
      <PopoverContent
        align="start"
        side="top"
        className="max-h-(--available-height) w-72 max-w-(--available-width) overflow-y-auto p-1.5"
      >
        <MenuHeading title={uiText('accountScopePostTo')} hint={uiText('accountScopePostToHint')} />
        {issueText ? (
          <p
            role="status"
            className="mx-1 mb-1 rounded-md bg-amber-500/10 px-2 py-1 text-xs text-pretty"
          >
            {issueText}
          </p>
        ) : null}
        {scope.platforms.map((platform) => {
          const row = scope.destinations.find((destination) => destination.platform === platform);
          return (
            <NetworkGroup
              key={platform}
              platform={platform}
              accounts={accountsForPlatform(scope.accounts, platform)}
              selectedId={row && 'account' in row ? row.account.id : null}
              groupLabel={uiText('accountScopePostGroup', {
                platform: PUBLISH_PLATFORM_LABELS[platform],
              })}
              noneLabel={uiText('accountScopeDontPost')}
              allowReauth={false}
              onSelect={(accountId) => scope.setDestination(platform, accountId)}
              uiText={uiText}
            />
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

function MenuHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="px-2 pt-1 pb-1.5">
      <p className="text-xs font-medium">{title}</p>
      <p className="text-xs text-muted-foreground text-pretty">{hint}</p>
    </div>
  );
}

function NetworkGroup({
  platform,
  accounts,
  selectedId,
  groupLabel,
  noneLabel,
  allowReauth,
  onSelect,
  uiText,
}: {
  platform: PublishPlatform;
  accounts: PublishAccount[];
  selectedId: string | null;
  groupLabel: string;
  noneLabel: string;
  /** Reading an account that needs reconnecting is still useful; posting to one is not. */
  allowReauth: boolean;
  onSelect: (accountId: string | null) => void;
  uiText: UiText;
}) {
  const headingId = useId();
  return (
    <div className="border-t border-border/60 py-1 first-of-type:border-t-0">
      <p
        id={headingId}
        className="flex items-center gap-1.5 px-2 pb-0.5 text-xs text-muted-foreground"
      >
        <PlatformIcon platform={platform} className="size-3.5" />
        {PUBLISH_PLATFORM_LABELS[platform]}
      </p>
      <RadioGroup
        aria-label={groupLabel}
        value={selectedId ?? NONE}
        onValueChange={(value) => {
          const choice = String(value);
          onSelect(choice === NONE ? null : choice);
        }}
        className="gap-0.5"
      >
        <RadioPrimitive.Root value={NONE} className={optionClass}>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{noneLabel}</span>
        </RadioPrimitive.Root>
        {accounts.map((account) => {
          const blocked = account.needsReauth && !allowReauth;
          return (
            <div key={account.id} className="flex items-center gap-1">
              <RadioPrimitive.Root
                value={account.id}
                disabled={blocked}
                data-account-id={account.id}
                className={optionClass}
              >
                <span className="min-w-0 flex-1 truncate">
                  {account.kind === 'member'
                    ? uiText('linkedin_personal_profile', { name: accountName(account) })
                    : accountName(account)}
                </span>
              </RadioPrimitive.Root>
              {account.needsReauth ? (
                <a
                  href={INTEGRATIONS_SETTINGS_HREF}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={uiText('reconnectAccount', { account: accountName(account) })}
                  className="shrink-0 rounded px-1.5 text-xs text-primary underline-offset-2 hover:underline"
                >
                  {uiText('reconnect_bf8a9ea')}
                </a>
              ) : null}
            </div>
          );
        })}
      </RadioGroup>
    </div>
  );
}
