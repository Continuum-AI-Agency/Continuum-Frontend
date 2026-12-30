'use client';

// L2 — what was said, across the brand's calls: each call that says it, its lines with the minute
// and who said them, and its decisions with their state in Ejecutar. A call whose words are gone is
// searched only in what stayed, and says so. A line or a decision opens the call at its minute.

import type { CallRetention, CallSearchGroup, CallSearchResponse } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { FileX, StickyNote } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { CallsCopy } from './copy';
import { type CallsLang, dayLabel, durationLabel, minuteClock } from './format';
import { Marked, SourceIcon, StatePill, searchDecisionPill } from './parts';

export type CallsSearchOnly = 'all' | 'client' | 'decisions';

export type CallsSearchResultsProps = {
  result: CallSearchResponse;
  retention: CallRetention;
  only: CallsSearchOnly;
  onOnly: (only: CallsSearchOnly) => void;
  copy: CallsCopy;
  lang: CallsLang;
  onOpen: (callId: string, atSeconds: number | null) => void;
  /** The date filter, drawn beside the three choices (L2: «Cualquier fecha»). */
  dateFilter?: ReactNode;
};

const HIT =
  'grid grid-cols-[76px_118px_minmax(0,1fr)_auto] items-baseline gap-3 px-3.5 py-[9px] text-[13px] leading-[1.45]';

export function CallsSearchResults({
  result,
  retention,
  only,
  onOnly,
  copy,
  lang,
  onOpen,
  dateFilter,
}: CallsSearchResultsProps) {
  const { counts } = result;
  return (
    <div className="flex flex-col gap-3.5" data-testid="calls-search">
      <div className="flex flex-wrap items-baseline gap-2.5 text-[13px]">
        <b className="text-[15px]">«{result.q}»</b>
        <span className="text-muted-foreground">
          {copy.searchSummary(
            counts.lines,
            counts.linesCalls,
            counts.decisions,
            counts.decisionsCalls,
          )}
        </span>
        <span className="flex-1" />
        <span className="flex items-center gap-1.5 self-center">
          {(['all', 'client', 'decisions'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={only === value}
              onClick={() => onOnly(value)}
              className={cn(
                'inline-flex h-7 items-center rounded-full border px-2.5 text-[12.5px]',
                only === value
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-background text-foreground hover:bg-accent',
              )}
            >
              {value === 'all'
                ? copy.searchAll
                : value === 'client'
                  ? copy.searchClient
                  : copy.searchDecisions}
            </button>
          ))}
          {dateFilter}
        </span>
      </div>
      {result.groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          {copy.noHits(result.q)}
        </p>
      ) : (
        result.groups.map((group) => (
          <SearchGroup
            key={group.call.id}
            group={group}
            retention={retention}
            copy={copy}
            lang={lang}
            onOpen={onOpen}
          />
        ))
      )}
    </div>
  );
}

function SearchGroup({
  group,
  retention,
  copy,
  lang,
  onOpen,
}: Pick<CallsSearchResultsProps, 'retention' | 'copy' | 'lang' | 'onOpen'> & {
  group: CallSearchGroup;
}) {
  const { call } = group;
  const meta = [
    dayLabel(call.occurredAt, lang),
    durationLabel(call.durationSeconds),
    call.source === 'upload'
      ? `${copy.source.upload.toLowerCase()} (.${call.format})`
      : copy.source[call.source].toLowerCase(),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section
      className="overflow-hidden rounded-xl border border-border bg-background"
      data-testid="search-group"
    >
      <div className="flex items-center gap-2.5 border-b border-[var(--live-line-soft)] bg-[color-mix(in_srgb,var(--card)_50%,var(--background))] px-3.5 py-2.5 text-[12.5px]">
        <SourceIcon source={call.source} className="size-3.5" />
        <b className="text-[13.5px] font-semibold">{call.title}</b>
        <span className="text-muted-foreground">{meta}</span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => onOpen(call.id, null)}
          className="text-xs font-semibold text-[var(--live-chrome-accent-ink)] hover:underline"
        >
          {copy.openCall}
        </button>
      </div>
      {call.words.state === 'gone' ? (
        <div className="flex items-center gap-2 border-b border-[var(--live-line-soft)] px-3.5 py-[9px] text-[12.5px] text-muted-foreground">
          <FileX aria-hidden="true" className="size-3.5" />
          {copy.goneSearch(retention.retainDays)}
        </div>
      ) : null}
      {group.lines.map((line, index) => (
        <button
          key={`l${line.idx}`}
          type="button"
          onClick={() => onOpen(call.id, line.atSeconds)}
          className={cn(
            HIT,
            'w-full text-left hover:bg-accent/40',
            index > 0 && 'border-t border-[var(--live-line-soft)]',
          )}
        >
          <span className="whitespace-nowrap font-mono text-xs font-semibold text-[var(--live-chrome-accent-ink)]">
            {line.atSeconds === null ? '' : copy.minute(minuteClock(line.atSeconds))}
          </span>
          <span
            className={cn(
              'text-[12.5px] font-semibold',
              line.side === 'client' && 'text-[var(--live-chrome-bad)]',
            )}
          >
            {line.speaker ?? '—'}
            {line.side ? (
              <small className="ml-1 font-medium text-muted-foreground">
                {copy.side(line.side)}
              </small>
            ) : null}
          </span>
          <span className="text-foreground">
            <Marked text={line.text} marks={line.marks} />
          </span>
          <span />
        </button>
      ))}
      {group.decisions.map((decision, index) => {
        const pill = searchDecisionPill(decision.state, copy);
        return (
          <button
            key={`d${decision.index}`}
            type="button"
            onClick={() => onOpen(call.id, decision.atSeconds)}
            className={cn(
              HIT,
              'w-full bg-[color-mix(in_srgb,var(--live-chrome-accent-soft)_45%,var(--background))] text-left',
              (index > 0 || group.lines.length > 0 || call.words.state === 'gone') &&
                'border-t border-[var(--live-line-soft)]',
            )}
          >
            <span className="whitespace-nowrap font-mono text-xs font-semibold text-[var(--live-chrome-accent-ink)]">
              {decision.atSeconds === null ? '' : copy.minute(minuteClock(decision.atSeconds))}
            </span>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-[0.05em] text-[var(--live-chrome-accent-ink)]">
              <StickyNote aria-hidden="true" className="size-3" />
              {copy.decisionKind}
            </span>
            <span>
              <b className="font-semibold">
                <Marked text={decision.text} marks={decision.marks} />
              </b>
              {decision.owner ? (
                <span className="text-xs text-muted-foreground"> · {decision.owner}</span>
              ) : null}
            </span>
            <span className="self-center">
              <StatePill tone={pill.tone}>{pill.label}</StatePill>
            </span>
          </button>
        );
      })}
    </section>
  );
}
