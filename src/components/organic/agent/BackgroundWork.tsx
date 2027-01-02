'use client';
import {
  type AgentMentionReference,
  type AssignmentCommand,
  type AssignmentRole,
  assignmentCommandSchema,
  assignmentRoleSchema,
  assignmentsResponseSchema,
  ORGANIC_ASSIGNMENTS_ROUTE,
  type OrganicAssignment,
  type OrganicPerformanceSignal,
  type OrganicPostingAccounts,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '@/lib/api/http';
import { isActive, type KnownAssignments, watchAssignments } from './assignmentEvents';
import { parseLimit, suggestedLimit } from './parseLimit';
import { plannerTurn } from './plannerTurn';

type Props = {
  brandId: string;
  sessionId: string;
  accounts: Record<string, string>;
  posting?: OrganicPostingAccounts;
  text: string;
  references: AgentMentionReference[];
  clear: () => void;
  disabled: boolean;
  hasAttachments: boolean;
  onSignals?: (signals: OrganicPerformanceSignal[]) => void;
  onStarted: () => void;
  lastUserText?: string;
  preferences: string;
  prepareTurn?: (id: string) => Promise<boolean>;
  refresh?: () => Promise<boolean>;
  onPrepare: (text: string, jobId: string) => void;
};
const needsAttention = (j: OrganicAssignment) =>
  ['waiting', 'failed', 'uncertain'].includes(j.phase);
const button =
  'rounded-md border bg-background px-2 py-1 hover:bg-muted disabled:opacity-50 max-w-full whitespace-normal';
const field = 'min-w-0 w-full rounded-md border bg-background px-2 py-1';
const usd = (minor: number) => '$' + (minor / 100).toFixed(2);
const send = (body: AssignmentCommand, signal?: AbortSignal) =>
  request<ReturnType<typeof assignmentsResponseSchema.parse>>({
    path: ORGANIC_ASSIGNMENTS_ROUTE,
    method: 'POST',
    schema: assignmentsResponseSchema,
    body: assignmentCommandSchema.parse(body),
    signal,
    // The server holds a read for about 20 seconds. Writes keep the default bound.
    timeoutMs: body.action === 'list' ? 35_000 : undefined,
  });
type Action = Extract<AssignmentCommand, { id: string }>;
type Delta<T> = T extends Action ? Omit<T, 'id' | 'revision' | 'sessionId' | 'brandId'> : never;
function JobRow({
  job,
  lastUserText,
  update,
  onPrepare,
  busy,
}: {
  job: OrganicAssignment;
  lastUserText?: string;
  update: (action: Delta<Action>) => Promise<boolean>;
  onPrepare: Props['onPrepare'];
  busy: boolean;
}) {
  const t = useTranslations('organic');
  const uiLocale = useLocale();
  const [direction, setDirection] = useState('');
  const [limit, setLimit] = useState('');
  const cents = parseLimit(limit);
  const { phase, question, proposal } = job;
  const controls: Extract<Action, { action: 'control' }>['command'][] = [];
  if (!job.runId && (phase === 'running' || phase === 'queued')) controls.push('pause');
  if (phase === 'paused') controls.push('resume');
  if (phase === 'failed' && job.pending.length) controls.push('retry');
  const editable =
    !job.runId && !['uncertain', 'complete', 'committing', 'cancelled'].includes(phase);
  if (editable) controls.push('cancel');
  const title = job.objective.split('\n\nUser-approved creative preferences')[0] ?? job.objective;
  const suggestion =
    lastUserText === title &&
    phase === 'waiting' &&
    !question &&
    !job.pending.length &&
    !job.budgetMinor &&
    !job.reservedMinor &&
    proposal?.maximumMinor != null &&
    !job.activity.some((a) => a.detail === 'direct' || a.detail === 'budget')
      ? suggestedLimit(title)
      : null;
  const grant =
    suggestion && proposal?.maximumMinor != null && suggestion >= proposal.maximumMinor
      ? suggestion
      : null;
  return (
    <details className="border-t py-1" open={!!question || !!grant}>
      <summary className="cursor-pointer">
        <strong
          className={needsAttention(job) ? 'text-amber-700 dark:text-amber-300' : 'text-primary'}
        >
          {t(`work${phase}`)}
        </strong>{' '}
        · {title.slice(0, 72)}
      </summary>
      <div className="grid min-w-0 gap-2 py-2">
        <p>{title}</p>
        {phase === 'running' && job.activity.at(-1)?.detail !== 'started' && (
          <p aria-live="polite">{job.activity.at(-1)?.detail}</p>
        )}
        {job.pending.length > 0 && (
          <p className="text-muted-foreground">
            {job.pending.map((r) => t(`work${r}`)).join(' → ')}
          </p>
        )}
        {job.reports.map((r, i) => (
          <details
            key={job.id + '-' + r.role + '-' + job.activity[i]?.at + '-' + i}
            open={i === job.reports.length - 1}
          >
            <summary className="cursor-pointer font-medium">{t(`work${r.role}`)}</summary>
            <p className="whitespace-pre-wrap">{r.summary}</p>
          </details>
        ))}
        {job.runId && <p>{t('workRun')}</p>}
        {question && <p className="font-medium">{question}</p>}
        {proposal && phase === 'waiting' && !question && (
          <p>
            {proposal.maximumMinor === null
              ? t('workReview')
              : t('workPrice', { amount: usd(proposal.maximumMinor) })}
          </p>
        )}
        {grant !== null && (
          <div className="grid gap-1">
            <p>{t('workScope')}</p>
            <button
              className={button}
              type="button"
              disabled={busy}
              onClick={() => void update({ action: 'budget', budgetMinor: grant })}
            >
              {t('workGrant', { amount: usd(grant) })}
            </button>
          </div>
        )}
        {job.budgetMinor > 0 && (
          <p>{t('workReserved', { held: usd(job.reservedMinor), total: usd(job.budgetMinor) })}</p>
        )}
        <div className="flex flex-wrap gap-1">
          {controls.map((command) => (
            <button
              key={command}
              type="button"
              className={button}
              disabled={busy}
              onClick={() => void update({ action: 'control', command })}
            >
              {t(`work${command}`)}
            </button>
          ))}
          {!!job.reports.length && (
            <button
              type="button"
              className={button}
              onClick={() => onPrepare(t('workDiscussPrompt', { id: title.slice(0, 72) }), job.id)}
            >
              {t('workDiscuss')}
            </button>
          )}
        </div>
        {editable &&
          (job.pending.includes('creative') ||
            job.pending.includes('review') ||
            proposal ||
            job.budgetMinor > 0) && (
            <details>
              <summary className="cursor-pointer">{t('workBudget')}</summary>
              <p className="my-1 text-muted-foreground">{t('workScope')}</p>
              <input
                className={field}
                inputMode="decimal"
                placeholder="0.00"
                aria-label={t('workBudget')}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
              <button
                className={button}
                type="button"
                disabled={busy || cents === null || cents === job.budgetMinor}
                onClick={async () => {
                  if (cents !== null && (await update({ action: 'budget', budgetMinor: cents })))
                    setLimit('');
                }}
              >
                {cents === 0
                  ? t('workRevoke')
                  : t('workGrant', { amount: cents ? usd(cents) : '…' })}
              </button>
            </details>
          )}
        {editable && (
          <div className="flex flex-wrap gap-1">
            <input
              className={field}
              aria-label={t('workAnswer')}
              placeholder={t('workAnswer')}
              value={direction}
              maxLength={1200}
              onChange={(e) => setDirection(e.target.value)}
            />
            <button
              type="button"
              className={button}
              disabled={busy || !direction.trim()}
              onClick={async () => {
                if (await update({ action: 'direct', instruction: direction })) setDirection('');
              }}
            >
              {t('workSend')}
            </button>
          </div>
        )}
        <details>
          <summary className="cursor-pointer text-muted-foreground">{t('workHistory')}</summary>
          {job.reports.length > 0 && (
            <p>
              {t(
                'workUsage',
                job.reports.reduce(
                  (acc, r) => ({
                    input: acc.input + r.inputTokens,
                    output: acc.output + r.outputTokens,
                    cached: acc.cached + r.cachedInputTokens,
                    hits: acc.hits + r.cacheHits,
                  }),
                  { input: 0, output: 0, cached: 0, hits: 0 },
                ),
              )}
            </p>
          )}
          {job.activity.map((a, i) => (
            <p key={a.at + a.detail + i}>
              {new Date(a.at).toLocaleTimeString(uiLocale)} · {a.detail}
            </p>
          ))}
        </details>
      </div>
    </details>
  );
}

export function BackgroundWork({
  brandId,
  sessionId,
  accounts,
  posting,
  text,
  references,
  hasAttachments,
  preferences,
  lastUserText,
  onStarted,
  onSignals,
  clear,
  prepareTurn,
  refresh,
  onPrepare,
  disabled,
}: Props) {
  const t = useTranslations('organic');
  const [jobs, setJobs] = useState<OrganicAssignment[]>([]);
  const [roles, setRoles] = useState<AssignmentRole[]>([]);
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const scopeSerial = useRef(0);
  const postingNow = useRef(false);
  const watching = useRef<AbortController | null>(null);
  const watch = useRef<((after?: OrganicAssignment[] | null) => void) | null>(null);
  const lastProposal = useRef('');
  const retry = useRef<{ key: string; id: string } | null>(null);
  const currentText = useRef({ text, references });
  useEffect(() => {
    currentText.current = { text, references };
  }, [text, references]);
  const show = useCallback(
    ({ assignments, signals }: Awaited<ReturnType<typeof send>>) => {
      if (signals) onSignals?.(signals);
      setJobs(assignments);
      setError(false);
      const proposal = assignments.find((j) => j.proposal);
      const signature =
        proposal &&
        [proposal.proposal?.id, proposal.proposal?.revision, proposal.phase, proposal.runId].join(
          '/',
        );
      if (signature && lastProposal.current !== signature) {
        lastProposal.current = signature;
        void refresh?.();
      }
    },
    [refresh, onSignals],
  );
  const write = async (command: AssignmentCommand) => {
    if (postingNow.current) return false;
    postingNow.current = true;
    // A held read must not land over the result of this write.
    watching.current?.abort();
    setBusy(true);
    const seq = scopeSerial.current;
    let after: OrganicAssignment[] | null | undefined = null;
    try {
      if (
        command.action === 'start' &&
        command.roles.includes('creative') &&
        prepareTurn &&
        !(await prepareTurn(sessionId))
      )
        throw new Error('Canvas busy');
      if (seq !== scopeSerial.current) return false;
      const result = await send(command);
      if (seq !== scopeSerial.current) return false;
      after = result.assignments;
      show(result);
      return true;
    } catch {
      if (seq === scopeSerial.current) setError(true);
      return false;
    } finally {
      postingNow.current = false;
      setBusy(false);
      watch.current?.(seq === scopeSerial.current ? after : undefined);
    }
  };
  useEffect(() => {
    const read = async (known: KnownAssignments, signal: AbortSignal) => {
      try {
        const result = await send(
          { action: 'list', brandId, sessionId, includeSignals: true, known },
          signal,
        );
        if (!signal.aborted) show(result);
        return result.assignments;
      } catch (error) {
        if (!signal.aborted) setError(true);
        throw error;
      }
    };
    const start = (after?: OrganicAssignment[] | null) => {
      watching.current?.abort();
      // A write in progress restarts the watch when it settles.
      if (document.hidden || postingNow.current) return;
      const controller = new AbortController();
      watching.current = controller;
      void watchAssignments({ read, signal: controller.signal, chatBusy: disabled, after });
    };
    const onVisibility = () => start();
    watch.current = start;
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      watch.current = null;
      watching.current?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [brandId, sessionId, show, disabled]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new scope discards older writes
  useEffect(
    () => () => {
      scopeSerial.current++;
    },
    [brandId, sessionId],
  );
  const creative = roles.includes('creative');
  const amount = creative && limit.trim() ? parseLimit(limit) : 0;
  const start = async () => {
    if (amount === null) return;
    const brief = {
      ...plannerTurn(brandId),
      objective: [text.trim(), preferences.slice(0, Math.max(0, 3198 - text.trim().length))]
        .filter(Boolean)
        .join('\n\n'),
      roles,
      accounts,
      postingAccountIds: posting,
      references,
      budgetMinor: amount || undefined,
    };
    const key = JSON.stringify(brief);
    if (retry.current?.key !== key) retry.current = { key, id: crypto.randomUUID() };
    if (
      await write({ action: 'start', brandId, sessionId, requestId: retry.current.id, ...brief })
    ) {
      retry.current = null;
      onStarted();
      if (currentText.current.text === text && currentText.current.references === references)
        clear();
      setLimit('');
      setRoles([]);
    }
  };
  const attention = jobs.find(needsAttention);
  const current = attention ?? jobs.find(isActive) ?? jobs[0];
  return (
    <details className="min-w-0 grow text-xs [overflow-wrap:anywhere]">
      <summary className="cursor-pointer py-1 font-medium">
        {t('workTitle')}{' '}
        <span aria-live="polite" className="text-muted-foreground">
          {current &&
            (current.question?.slice(0, 96) ||
              (attention ? t('workAttention') : t(`work${current.phase}`)))}
        </span>
      </summary>
      {error && <p role="alert">{t('workError')}</p>}
      {error && (
        <button type="button" className={button} disabled={busy} onClick={() => watch.current?.()}>
          {t('workSync')}
        </button>
      )}
      {jobs.map((job) => (
        <JobRow
          key={job.id}
          job={job}
          lastUserText={job === jobs[0] ? lastUserText : undefined}
          onPrepare={onPrepare}
          busy={busy || error}
          update={(action) =>
            write({ ...action, brandId, sessionId, id: job.id, revision: job.revision })
          }
        />
      ))}
      <div className="grid gap-2 border-t py-2">
        <p>{t('workHelp')}</p>
        <div className="flex flex-wrap gap-2">
          {assignmentRoleSchema.options.map((role) => (
            <label key={role} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={roles.includes(role) || (role === 'review' && creative)}
                disabled={busy || (role === 'review' && creative)}
                onChange={(e) =>
                  setRoles(e.target.checked ? [...roles, role] : roles.filter((r) => r !== role))
                }
              />
              {t(`work${role}`)}
            </label>
          ))}
        </div>
        {creative && (
          <label>
            {t('workBudget')}
            <input
              className={field}
              inputMode="decimal"
              value={limit}
              disabled={busy}
              onChange={(e) => setLimit(e.target.value)}
              placeholder="0.00"
            />
            <span className="text-muted-foreground">{t('workScope')}</span>
          </label>
        )}
        {hasAttachments && <p>{t('workClear')}</p>}
        <button
          type="button"
          disabled={
            hasAttachments ||
            error ||
            busy ||
            disabled ||
            amount === null ||
            !roles.length ||
            !text.trim() ||
            text.trim().length > 3200
          }
          className={button}
          onClick={() => void start()}
        >
          {amount ? t('workGrant', { amount: usd(amount) }) + ' · ' : ''}
          {t('workStart')}
        </button>
      </div>
    </details>
  );
}
