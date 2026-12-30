'use client';

// «Tus preguntas» on Ahora, as the approved S1/S2/S5 draw it: the reader's own questions as one
// list, always last. A row says who answered (Claude or Jaina), the conclusion, the question, where
// its conversation stands with the inbox and how long ago; it opens its conversation (the Sessions
// tab, with the modules it placed). Four show, «Ver las N» opens the rest in place. While the brand
// waits to pay the list stays readable («solo lectura»): those answers were paid for.
//
// Ahora's presentation of the personal layer only: Now without Ahora's plan, a saved board and the
// chat keep drawing the answers as modules. The list publishes the layer's part of the tab's index
// as the module stream did (one row per question, keyed the same), and each row carries its first
// module's id, so the index and the chat's receipt land on it.

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Eye, Sparkles } from '@/components/icons';
import { cn } from '@/lib/utils';
import { contentSizeOf } from '../../forms/size';
import { useInboxList } from '../../inbox/api';
import { publishTabIndex, tabIndexKey } from '../../index/store';
import { solveLiveStream, streamOrder } from '../../layout/solver';
import { useOptionalLiveContext } from '../../shell/LiveContext';
import { useLivePaused } from '../paused';
import { ahoraPlaceCopy } from './copy';
import { type AhoraQuestion, ahoraQuestions, questionWhen } from './questionRows';

const SHOWN = 4;

const STATE_TONE: Record<NonNullable<AhoraQuestion['state']>['tone'], string> = {
  wait: 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-warn-ink)]',
  ok: 'bg-[var(--live-chrome-good-soft)] text-[var(--live-good-ink)]',
  none: 'bg-[var(--live-sunken)] text-[var(--live-ink-muted)]',
};

function Origin({ agent, locale }: { agent: AhoraQuestion['agent']; locale: LiveLocale }) {
  const copy = ahoraPlaceCopy(locale).waiting;
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center justify-center gap-1 justify-self-start whitespace-nowrap rounded-md px-[7px] font-semibold text-[11.5px] [&_svg]:size-3',
        agent === 'claude'
          ? 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-warn-ink)]'
          : 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
      )}
    >
      {agent === 'jaina' ? <Sparkles aria-hidden="true" /> : null}
      {agent === 'claude' ? copy.claude : copy.jaina}
    </span>
  );
}

export function AhoraQuestions({
  modules,
  order,
  locale,
  at,
  timeZone,
  index,
}: {
  /** The reader's personal layer. */
  modules: readonly LiveModule[];
  order?: readonly string[];
  locale: LiveLocale;
  /** The plan's clock: «hace 3 min» is read against it. */
  at: string;
  timeZone: string;
  /** Publishes the layer's part of the tab's index, under the layer's label. */
  index?: { brandId: string; tab: string; label: string };
}) {
  const copy = ahoraPlaceCopy(locale).questions;
  const live = useOptionalLiveContext();
  const brandId = live?.brandId ?? '';
  const paused = useLivePaused();
  const pending = useInboxList(brandId, 'pending', Boolean(brandId));
  const history = useInboxList(brandId, 'history', Boolean(brandId));
  const [all, setAll] = useState(false);

  // The same stream the module layer published, so the index keys and lands on these rows.
  const stream = useMemo(
    () => solveLiveStream(modules, order ?? [], contentSizeOf, { headline: false }),
    [modules, order],
  );
  const ordered = useMemo(() => {
    const byId = new Map(modules.map((module) => [module.id, module]));
    return streamOrder(stream).flatMap((id) => byId.get(id) ?? []);
  }, [modules, stream]);
  const rows = useMemo(
    () =>
      ahoraQuestions({
        modules: ordered,
        pending: pending.data?.actions ?? null,
        history: history.data?.actions ?? null,
        locale,
      }),
    [ordered, pending.data, history.data, locale],
  );

  const indexBrand = index?.brandId;
  const indexTab = index?.tab;
  const indexLabel = index?.label;
  useEffect(() => {
    if (!indexBrand || !indexTab) return;
    return publishTabIndex(tabIndexKey(indexBrand, indexTab), 'personal', {
      stream,
      modules,
      sectionLabels: {},
      ...(indexLabel ? { label: indexLabel } : {}),
    });
  }, [indexBrand, indexTab, indexLabel, stream, modules]);

  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, SHOWN);
  const open = live?.onOpenSession;
  return (
    <section
      aria-label={copy.title}
      className="mt-[30px] min-w-0"
      data-testid="live-now-personal-layer"
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2
          className="font-medium text-[11px] text-[var(--live-ink-muted)] uppercase tracking-[.08em]"
          data-testid="live-now-personal-label"
        >
          {copy.title}
        </h2>
        <span className="text-[12px] text-[var(--live-ink-muted)]">
          {copy.count(rows.length)} · {copy.note}
        </span>
        {paused ? (
          <span
            className="inline-flex items-center gap-1 self-center rounded-full bg-[var(--live-sunken)] px-2 py-px font-semibold text-[11px] text-[var(--live-ink-muted)] [&_svg]:size-[11px]"
            data-testid="live-ahora-questions-readonly"
          >
            <Eye aria-hidden="true" />
            {copy.readOnly}
          </span>
        ) : null}
        <span className="flex-1" />
        {rows.length > SHOWN ? (
          <button
            aria-expanded={all}
            className="font-semibold text-[12.5px] text-[var(--live-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            data-testid="live-ahora-questions-all"
            onClick={() => setAll((now) => !now)}
            type="button"
          >
            {all ? copy.seeFewer : copy.seeAll(rows.length)}
          </button>
        ) : null}
      </div>
      <ul className="mt-2.5 overflow-hidden rounded-xl border border-[var(--live-line)] bg-[var(--live-raised)]">
        {shown.map((row) => {
          const body = (
            <>
              <Origin agent={row.agent} locale={locale} />
              <span className="min-w-0">
                <span className="block truncate font-semibold text-[14px] text-[var(--live-ink)] leading-[1.35]">
                  {row.title}
                </span>
                {row.question ? (
                  <span className="mt-px block truncate text-[12.5px] text-[var(--live-ink-muted)] leading-[1.35]">
                    {row.question}
                  </span>
                ) : null}
              </span>
              {row.state ? (
                <span
                  className={cn(
                    'whitespace-nowrap rounded-full px-2 py-0.5 font-semibold text-[11.5px]',
                    STATE_TONE[row.state.tone],
                  )}
                  data-testid="live-ahora-question-state"
                >
                  {row.state.label}
                </span>
              ) : (
                <span />
              )}
              <span className="whitespace-nowrap text-right text-[12px] text-[var(--live-ink-muted)] tabular-nums">
                {questionWhen(row.at, at, timeZone, locale)}
              </span>
              {row.session && open ? (
                <ChevronRight
                  aria-hidden="true"
                  className="size-3.5 text-[var(--live-ink-faint)]"
                />
              ) : (
                <span />
              )}
            </>
          );
          const grid =
            'grid w-full grid-cols-[58px_minmax(0,1fr)_auto_64px_16px] items-center gap-3 px-3.5 py-2.5 text-left';
          const session = row.session;
          return (
            <li
              className="border-[var(--live-line-soft)] border-t first:border-t-0"
              data-module-id={row.anchor}
              data-testid="live-ahora-question"
              key={row.key}
            >
              {session && open ? (
                <button
                  aria-label={copy.open(row.title)}
                  className={cn(
                    grid,
                    'hover:bg-[var(--live-sunken)] focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2',
                  )}
                  onClick={() => open(session)}
                  type="button"
                >
                  {body}
                </button>
              ) : (
                <div className={grid}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
