'use client';

import { findStampedCandidate, publishAccountLabel } from '@continuum/contracts';
import { CalendarClock, Check, Loader2, X } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  AgentButton,
  AgentDecisionCard,
  PlatformTag,
} from '@/components/shared/agent-cards/agentCardKit';
import { MediaCostPlanList } from '@/components/shared/agent-cards/MediaCostPlanList';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { CardContent, CardFooter } from '@/components/ui/card';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { type PublishAccount, usePublishAccountsState } from '@/lib/organic/publishTargets';
import { DraftMediaApprovalCard } from './DraftMediaCards';
import { HeadlessBatchApprovalCard } from './HeadlessBatchApprovalCard';
import type { ToolApproval } from './types';

type ContentInput = {
  platform?: string;
  format?: string;
  /**
   * The publishing tools send `scheduledFor` (see PublishInputSchema). The card only ever read
   * `scheduledAt`/`scheduled_at`, so the date on a publish approval never rendered at all.
   */
  scheduledFor?: string;
  scheduledAt?: string;
  scheduled_at?: string;
  scheduledDate?: string | null;
  /**
   * The exact caption that will publish. The publishing tools' own descriptions tell the model
   * "the user is approving this string" — yet it used to appear only inside a truncated JSON dump
   * behind a 400ms hover delay. The one field the gate exists to show is now in the card body.
   */
  finalCaption?: string;
  angle?: string;
  topic?: string;
  description?: string;
  objective?: string;
  /**
   * Batch gates (buildDraftBlueprint) approve a SET of drafts, not one post. Without
   * this the card fell through to rendering the bare tool name — "Approve" over a
   * label, which is not informed consent for a step that spends on rendering media.
   */
  draftIds?: unknown;
  /**
   * approveDraft / publishDraft: where it posts, as getDraft printed it ('@handle', or
   * 'unavailable (why)' when the draft's stamp does not resolve). The human approves the
   * destination, not only the caption.
   */
  account?: string;
  accountId?: string;
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const isUuid = (value: string) => new RegExp(`^${UUID.source}$`, 'i').test(value.trim());
const sameLabel = (a: string, b: string) =>
  a.trim().replace(/^@/, '').toLowerCase() === b.trim().replace(/^@/, '').toLowerCase();

function matchAccount(
  accounts: PublishAccount[],
  { account, accountId, platform }: { account: string; accountId?: string; platform?: string },
): { candidate: PublishAccount; needsReauth: boolean } | null {
  if (accountId) return findStampedCandidate(accounts, accountId);
  const matches = accounts.filter(
    (option) =>
      (!platform || option.platform === platform) &&
      sameLabel(publishAccountLabel(option), account),
  );
  const candidate = matches.length === 1 ? matches[0] : null;
  return candidate ? { candidate, needsReauth: candidate.needsReauth } : null;
}

function ApprovalAccount({
  account,
  match,
}: {
  account: string;
  match: ReturnType<typeof matchAccount>;
}) {
  const uiText = useTranslations('organic');
  if (account.trim().startsWith('unavailable')) {
    return (
      <div data-slot="approval-account" className="text-sm text-amber-700 dark:text-amber-300">
        <p className="font-medium">{uiText('account_unavailable_7283040')}</p>
      </div>
    );
  }

  const name = match
    ? publishAccountLabel(match.candidate)
    : isUuid(account)
      ? uiText('publishUnknownAccount')
      : account.trim();
  return (
    <div
      data-slot="approval-account"
      data-account-reauth={match?.needsReauth ? 'true' : undefined}
      className="flex min-w-0 items-center gap-2"
    >
      <Avatar className="size-6">
        {match?.candidate.avatarUrl ? <AvatarImage src={match.candidate.avatarUrl} alt="" /> : null}
        <AvatarFallback className="text-sm">
          {name.replace(/^@/, '').charAt(0).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="break-all text-sm font-medium text-foreground">{name}</p>
        {match?.needsReauth ? (
          <p className="text-sm text-amber-700 dark:text-amber-300">
            {uiText('needsReconnecting')} ·{' '}
            <Link
              href="/settings?section=integrations"
              className="underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {uiText('reconnect_bf8a9ea')}
            </Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function parseContentInput(input: unknown): ContentInput {
  if (input == null || typeof input !== 'object' || Array.isArray(input)) return {};
  return input as ContentInput;
}

function formatScheduledAt(
  raw: string | undefined,
  locale: import('@/i18n/config').UiLocale,
): string | null {
  if (!raw || !Number.isFinite(Date.parse(raw))) return null;
  try {
    return new Date(raw).toLocaleString(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZoneName: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

function inputSummary(input: unknown): string {
  try {
    const raw = typeof input === 'string' ? input : JSON.stringify(input, null, 2);
    const text = raw.replace(UUID, '…');
    return text.length > 400 ? `${text.slice(0, 400)}…` : text;
  } catch {
    return String(input);
  }
}

type ToolApprovalCardProps = {
  approval: ToolApproval;
  /** Resolves the destination account's avatar and reconnect state; the label shows without it. */
  brandId?: string | null;
  onApproveAction: () => void;
  onDenyAction: () => void;
  disabled?: boolean;
};

export function ToolApprovalCard(props: ToolApprovalCardProps) {
  const { approval, brandId } = props;
  // An approval id and tool call bind the server's signed payload. Never carry a
  // confirmation or the local submit lock into a replacement request.
  const key = JSON.stringify([
    brandId,
    approval.approvalId,
    approval.toolCallId,
    approval.toolName,
    approval.input,
    approval.costPlan,
    approval.batchPreview,
  ]);
  return <Decision key={key} {...props} />;
}

function Decision(props: ToolApprovalCardProps) {
  const { approval } = props;
  const lock = useRef(false);
  const [sending, setSending] = useState(false);
  const decide = (approve: boolean) => {
    if (lock.current || props.disabled) return;
    lock.current = true;
    setSending(true);
    // The owner removes this card synchronously and restores undelivered requests.
    if (approve) props.onApproveAction();
    else props.onDenyAction();
  };
  const actions = {
    disabled: props.disabled || sending,
    onApproveAction: () => decide(true),
    onDenyAction: () => decide(false),
  };
  // The specialized batch card checks both the quoted maximum and remaining window.
  if (approval.toolName === 'headlessBatchCreate')
    return (
      <HeadlessBatchApprovalCard
        quote={approval.batchPreview ?? null}
        costPlan={approval.costPlan ?? null}
        {...actions}
      />
    );
  // generate_draft_media is retired: media comes only from a visible Canvas proposal. A saved
  // session can still carry its card, which shows what was asked and can only be declined.
  if (approval.toolName === 'generate_draft_media')
    return (
      <DraftMediaApprovalCard
        quote={approval.draftMediaQuote ?? null}
        costPlan={approval.costPlan ?? null}
        onDenyAction={actions.onDenyAction}
        disabled={actions.disabled}
      />
    );
  const content = parseContentInput(approval.input);
  const account = typeof content.account === 'string' ? content.account.trim() : '';
  const details = { ...props, ...actions, content, account, sending };
  return account ? <AccountDecision {...details} /> : <Review {...details} match={null} />;
}

type ReviewProps = ToolApprovalCardProps & {
  content: ContentInput;
  account: string;
  sending: boolean;
};
function AccountDecision(props: ReviewProps) {
  const { accounts } = usePublishAccountsState(props.brandId);
  const { accountId, platform } = props.content;
  const match = matchAccount(accounts, { account: props.account, accountId, platform });
  return <Review {...props} match={match} />;
}

function Review({
  approval,
  account,
  content,
  match,
  disabled,
  sending,
  onApproveAction,
  onDenyAction,
}: ReviewProps & { match: ReturnType<typeof matchAccount> }) {
  const t = useTranslations('organic');
  const studio = useTranslations('studio');
  const locale = useLocale();
  const heading = useId();
  const details = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const { toolName } = approval;
  const publish = toolName === 'publishDraft';
  const schedule = toolName === 'approveDraft';
  const action = (() => {
    switch (toolName) {
      case 'publishDraft':
        return t('approvalPublishNow');
      case 'approveDraft':
        return t('approve_schedule_aa6cea6');
      case 'updateDraft':
        return t('approvalUpdateCalendar');
      case 'applyBrandBookEdit':
        return t('approvalBrandBook');
      case 'deleteDraft':
        return t('approvalDeleteDraft');
      case 'cancelPostJob':
        return t('approvalCancelPost');
      case 'createDraft':
        return studio('create_draft_07d07af2');
      case 'assign_creative_to_draft':
        return t('attach_creative_20bedb6');
      case 'setTrialReel':
        return t('publishOptionLabel', { option: 'trial' });
      default:
        return null;
    }
  })();
  const title = action ?? toolName;
  const platform =
    typeof content.platform === 'string' ? content.platform : match?.candidate.platform;
  const format = typeof content.format === 'string' ? content.format : null;
  const raw =
    content.scheduledFor ?? content.scheduledAt ?? content.scheduled_at ?? content.scheduledDate;
  const scheduledAt = !publish && typeof raw === 'string' ? formatScheduledAt(raw, locale) : null;
  const caption = typeof content.finalCaption === 'string' ? content.finalCaption : '';
  const angle = [content.angle, content.topic, content.description, content.objective].find(
    (v): v is string => typeof v === 'string' && !!v.trim(),
  );
  const batchSize = Array.isArray(content.draftIds) ? content.draftIds.length : 0;
  const missingDestination =
    !account || account.startsWith('unavailable') || (!match && isUuid(account));
  const mismatch =
    match &&
    (platform !== match.candidate.platform ||
      (!isUuid(account) && !sameLabel(account, publishAccountLabel(match.candidate))));
  const blocked =
    disabled ||
    ((schedule || publish) &&
      (missingDestination || match?.needsReauth || !caption.trim() || !!mismatch));
  if (blocked && pending) setPending(false);
  const restoring = useRef(false);
  useLayoutEffect(() => {
    if (!pending && restoring.current) trigger.current?.focus();
    restoring.current = false;
  }, [pending]);
  const cancel = () => {
    restoring.current = true;
    setPending(false);
  };
  const summary = inputSummary(approval.input);
  const card = (
    <HoverCard openDelay={400}>
      <HoverCardTrigger
        render={
          <AgentDecisionCard
            role="group"
            aria-labelledby={heading}
            aria-busy={disabled || undefined}
            className="mt-0 w-80 max-w-full shrink-0 rounded-xl border-foreground/15 bg-background text-foreground"
          >
            <CardContent className="flex min-w-0 flex-col gap-2 px-3.5 pb-2.5 pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3
                  id={heading}
                  className="mr-auto break-words text-[16px] font-semibold tracking-tight"
                >
                  {title}
                </h3>
                {platform ? <PlatformTag platform={platform} /> : null}
                {format ? <span className="text-sm text-muted-foreground">{format}</span> : null}
              </div>
              <div id={details} className="flex min-w-0 flex-col gap-2 text-sm leading-relaxed">
                {account ? (
                  <ApprovalAccount account={account} match={match} />
                ) : schedule || publish ? (
                  <p role="alert">{t('publishUnknownAccount')}</p>
                ) : null}
                {(schedule || publish) && (!caption.trim() || mismatch) ? (
                  <p role="alert" className="text-destructive">
                    {mismatch ? t('account_unavailable_7283040') : t('no_caption_b7e50ba')}
                  </p>
                ) : null}
                {scheduledAt ? (
                  <p className="flex items-center gap-1.5 tabular-nums">
                    <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                    {scheduledAt}
                  </p>
                ) : null}
                {caption ? (
                  <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words border-t border-foreground/10 pt-2 text-[14px]">
                    {caption}
                  </p>
                ) : angle ? (
                  <p className="break-words">{angle}</p>
                ) : null}
                {schedule && !scheduledAt ? (
                  <p className="text-muted-foreground">{t('approvalSchedulePlanned')}</p>
                ) : null}
                {batchSize > 0 ? <p>{t('generate_batch_creative', { count: batchSize })}</p> : null}
                {!caption && !angle && !batchSize ? (
                  <details open>
                    <summary className="cursor-pointer text-muted-foreground">
                      {t('details_45989de')}
                    </summary>
                    <code className="block max-h-40 overflow-y-auto whitespace-pre-wrap break-all">
                      {summary}
                    </code>
                  </details>
                ) : null}
              </div>
              {approval.costPlan ? <MediaCostPlanList plan={approval.costPlan} /> : null}
            </CardContent>
            <CardFooter className="flex flex-wrap items-center justify-end gap-1 border-t border-foreground/10 px-3 py-2">
              {pending ? (
                <div
                  role="alertdialog"
                  aria-modal="false"
                  aria-labelledby={heading}
                  aria-describedby={details}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.stopPropagation();
                      event.preventDefault();
                      cancel();
                    }
                  }}
                  className="flex w-full flex-wrap justify-end gap-1"
                >
                  <Button size="sm" variant="ghost" onClick={cancel} autoFocus>
                    {t('cancel_19766ed')}
                  </Button>
                  <Button
                    size="sm"
                    variant={publish || toolName === 'deleteDraft' ? 'destructive' : 'default'}
                    disabled={blocked}
                    onClick={(e) => {
                      if (e.detail < 2) onApproveAction();
                    }}
                    className="h-auto min-h-9 max-w-full whitespace-normal border-transparent bg-foreground px-4 text-sm font-semibold text-background [--btn-fill:var(--foreground)] hover:text-background"
                  >
                    {t('approvalConfirm', { action: title })}
                  </Button>
                </div>
              ) : (
                <>
                  <AgentButton
                    variant="ghost"
                    className="min-h-8 px-2 text-sm"
                    disabled={disabled}
                    onClick={onDenyAction}
                  >
                    <X aria-hidden className="size-3.5" />
                    {t('deny_05a2d73')}
                  </AgentButton>
                  <Button
                    ref={trigger}
                    size="sm"
                    disabled={blocked}
                    aria-describedby={details}
                    onClick={() => {
                      if (!blocked) setPending(true);
                    }}
                    className="h-auto min-h-9 max-w-full whitespace-normal border-transparent bg-foreground px-4 text-sm font-semibold text-background [--btn-fill:var(--foreground)] hover:text-background"
                  >
                    {sending ? (
                      <>
                        <Loader2 aria-hidden className="size-3.5 animate-spin" />
                        {t('approvalSubmitting')}
                      </>
                    ) : (
                      <>
                        <Check aria-hidden className="size-3.5" />
                        {action ?? t('approve_6007acb')}
                      </>
                    )}
                  </Button>
                </>
              )}
            </CardFooter>
          </AgentDecisionCard>
        }
      />
      <HoverCardContent side="top" align="start" className="w-72 p-3.5">
        <p className="mb-2 text-sm font-semibold">{toolName}</p>
        <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-2.5 text-sm text-muted-foreground">
          {summary}
        </pre>
      </HoverCardContent>
    </HoverCard>
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger className="max-w-full shrink-0 select-text">{card}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuLabel>{title}</ContextMenuLabel>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={blocked || pending} onClick={() => setPending(true)}>
          {t('review_aff0766')}
        </ContextMenuItem>
        <ContextMenuItem
          disabled={disabled || pending}
          variant="destructive"
          onClick={onDenyAction}
        >
          {t('deny_05a2d73')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
