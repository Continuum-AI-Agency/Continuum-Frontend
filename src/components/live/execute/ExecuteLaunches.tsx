'use client';

// 3 · Lanzamientos: each open launch with its preflight, one line per check (naming, budget,
// pixel and events, UTMs, dates…). "Lanzar" stays off while any check is yellow or red; once all
// pass it approves and runs the plan (or runs it, when it is already approved). The client view
// hides the technical names and approves instead of launching.

import type { Execution, ExecutionCheck } from '@continuum/contracts';
import { CalendarClock, Check, Hammer, Megaphone, Minus, Rocket, Sprout } from '@/components/icons';
import { useExecuteCopy, useExecuteLocale } from './copy';
import { dayTime } from './format';
import { type Audience, launchChecks, launchesOf, missingChecks } from './model';
import { CreditsChip, type Runner } from './parts';
import {
  type CheckTone,
  EX_EMPTY,
  EX_LAUNCHES,
  EX_LC,
  EX_SEC,
  EX_SH,
  EX_SH_COUNT,
  EX_SH_SUB,
  EX_SH_TITLE,
  exButton,
  exCheckIcon,
  exSectionIcon,
  exStatus,
} from './styles';

const TONE: Record<ExecutionCheck['status'], CheckTone> = {
  green: 'ok',
  yellow: 'warn',
  red: 'bad',
  skipped: 'na',
};

function CheckIcon({ tone }: { tone: CheckTone }) {
  return (
    <span className={exCheckIcon(tone)} aria-hidden="true">
      {tone === 'ok' ? (
        <Check />
      ) : tone === 'na' ? (
        <Minus />
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
        >
          <path d="M12 8v5" />
          <path d="M12 16.5h.01" />
        </svg>
      )}
    </span>
  );
}

function kindOf(execution: Execution) {
  const step = execution.steps[0];
  const target = step?.diff.target ?? null;
  if (step?.kind === 'forge_render') return { Icon: Hammer, target };
  if (step?.kind === 'organic') return { Icon: Sprout, target };
  return { Icon: Megaphone, target };
}

function LaunchCard({
  execution,
  audience,
  canApprove,
  runner,
  onOpen,
}: {
  execution: Execution;
  audience: Audience;
  canApprove: boolean;
  runner: Runner;
  onOpen: (id: string) => void;
}) {
  const copy = useExecuteCopy();
  const locale = useExecuteLocale();
  const checks = launchChecks(execution, audience);
  const missing = missingChecks(checks);
  const { Icon, target } = kindOf(execution);
  const step = execution.steps[0];
  const platform =
    target?.platform && target.platform !== 'continuum'
      ? target.platform.charAt(0).toUpperCase() + target.platform.slice(1)
      : null;
  const what =
    (target && copy.level[target.level.toLowerCase()]) ?? (step ? copy.kind[step.kind] : null);
  const kindLine = [what, platform].filter(Boolean).join(' · ');
  const waiting = execution.status === 'pending_approval';
  const launch = () =>
    waiting
      ? runner.run({ kind: 'approve', id: execution.id, execute: true }, copy.done.ran)
      : runner.run({ kind: 'execute', id: execution.id }, copy.done.ran);
  return (
    <div className={EX_LC} data-testid="execute-launch" data-execution-id={execution.id}>
      <div className="grid gap-[6px] border-b border-[var(--live-chrome-line)] px-[12px] py-[10px]">
        <span className="flex items-center gap-[6px] text-[11px] font-medium text-[var(--live-chrome-ink-muted)] [&_svg]:size-[14px] [&_svg]:stroke-[1.75]">
          <Icon aria-hidden="true" />
          {kindLine}
        </span>
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-left leading-[1.35] font-semibold [overflow-wrap:anywhere] hover:underline"
          onClick={() => onOpen(execution.id)}
        >
          {execution.title}
          {audience === 'agency' && target && target.name !== execution.title ? (
            <code
              className="block font-[inherit] text-[11.5px] font-medium text-[var(--live-chrome-ink-muted)]"
              data-testid="execute-launch-code"
            >
              {target.name}
            </code>
          ) : null}
        </button>
        <span className="flex flex-wrap items-center gap-[8px] text-[11px] text-[var(--live-chrome-ink-muted)] [&_svg]:size-[13px] [&_svg]:stroke-[1.75]">
          {waiting ? (
            <span className={exStatus('teal')}>
              {audience === 'client' ? copy.waitsYourApproval : copy.waitsClientApproval}
            </span>
          ) : execution.scheduledFor ? (
            <>
              <CalendarClock aria-hidden="true" />
              {dayTime(execution.scheduledFor, locale)}
            </>
          ) : null}
          <CreditsChip execution={execution} audience={audience} />
        </span>
      </div>
      <ul className="m-0 list-none px-[12px] py-[4px]">
        {checks.map((check) => {
          const tone = TONE[check.status];
          return (
            <li
              key={check.key}
              className="grid grid-cols-[18px_minmax(0,1fr)] items-start gap-[8px] border-t border-[var(--live-chrome-line)] py-[6px] first:border-t-0"
              data-check={check.key}
              data-tone={tone}
            >
              <CheckIcon tone={tone} />
              <span className="grid min-w-0">
                <b className="font-medium">{copy.checkName[check.key]}</b>
                <small
                  className={`text-[11px] leading-[1.4] ${
                    tone === 'warn'
                      ? 'text-[var(--live-chrome-warn)]'
                      : tone === 'bad'
                        ? 'text-[var(--live-chrome-bad)]'
                        : 'text-[var(--live-chrome-ink-muted)]'
                  }`}
                >
                  {check.reason[locale]}
                </small>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-[8px] border-t border-[var(--live-chrome-line)] bg-[var(--live-chrome-side)] px-[12px] py-[10px]">
        <span
          className={`min-w-0 flex-1 text-[11px] font-semibold ${
            missing > 0 ? 'text-[var(--live-chrome-warn)]' : 'text-[var(--live-chrome-good)]'
          }`}
          data-testid="execute-launch-state"
        >
          {missing > 0 ? copy.missingChecks(missing) : copy.allClear}
        </span>
        {audience === 'client' ? (
          waiting && canApprove ? (
            <button
              type="button"
              className={exButton('pri')}
              onClick={() =>
                void runner.run(
                  { kind: 'approve', id: execution.id, execute: false },
                  copy.done.approved,
                )
              }
              disabled={runner.pending}
              data-testid="execute-launch-approve"
            >
              <Check aria-hidden="true" />
              {copy.approve}
            </button>
          ) : (
            <span className={exStatus('prog')}>{copy.status[execution.status]}</span>
          )
        ) : (
          <button
            type="button"
            className={exButton('pri')}
            disabled={missing > 0 || runner.pending || !canApprove}
            title={missing > 0 ? copy.missingChecksTitle : undefined}
            onClick={() => void launch()}
            data-testid="execute-launch-go"
          >
            <Rocket aria-hidden="true" />
            {copy.launch}
          </button>
        )}
      </div>
    </div>
  );
}

export function ExecuteLaunches({
  executions,
  audience,
  canApprove,
  runner,
  onOpen,
}: {
  executions: readonly Execution[];
  audience: Audience;
  canApprove: boolean;
  runner: Runner;
  onOpen: (id: string) => void;
}) {
  const copy = useExecuteCopy();
  const launches = launchesOf(executions, audience);
  return (
    <section className={EX_SEC} id="execute-lanzamientos" data-testid="execute-launches">
      <div className={EX_SH}>
        <h3 className={EX_SH_TITLE}>
          <span className={exSectionIcon()}>
            <Rocket aria-hidden="true" />
          </span>
          {copy.launches}
        </h3>
        <span className={EX_SH_COUNT}>{launches.length}</span>
        <span className={EX_SH_SUB}>
          {audience === 'client' ? copy.launchesSubClient : copy.launchesSubAgency}
        </span>
      </div>
      {launches.length === 0 ? (
        <p
          className={`${EX_EMPTY} rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)]`}
        >
          {copy.launchesEmpty}
        </p>
      ) : (
        <div className={EX_LAUNCHES}>
          {launches.map((execution) => (
            <LaunchCard
              key={execution.id}
              execution={execution}
              audience={audience}
              canApprove={canApprove}
              runner={runner}
              onOpen={onOpen}
            />
          ))}
        </div>
      )}
    </section>
  );
}
