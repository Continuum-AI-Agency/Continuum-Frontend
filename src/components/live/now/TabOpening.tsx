'use client';

// A base tab opens like an answer (owner pick 4B, 2026-12-28): on the left the conclusion in large
// type, naming the metric, its figure in violet; on the right the one drawing that proves it; under
// the sentence a single decision whose button shows the change, before → after. Nothing applies
// from here: "Prepararlo para aprobar" hands the decision to the chat, which prepares it in
// Ejecutar, and only a person's approval there changes anything.
//
// The opening is written from the tab's own modules (contracts `liveTabHeadline`, the same
// function the Backend serves it with), in the brand's content language; its own words (the
// buttons) follow that language too, so the block never reads in two. When the data is not there
// it says so plainly, with no drawing and no decision.

import type {
  LiveAction,
  LiveFigure,
  LiveModule,
  LiveTabDecision,
  LiveTabHeadline,
  LiveTabProof,
} from '@continuum/contracts';
import { Fragment, type ReactNode, useId, useState } from 'react';
import { cn } from '@/lib/utils';
import { useArchetypeAction } from '../archetypes/actions';
import { formatFigureValue } from '../archetypes/format';
import { LIVE_TYPE } from '../layout/typeScale';
import { LiveThumbnail } from '../media/LiveThumbnail';

type Words = {
  decision: string;
  show: string;
  hide: string;
  prepare: string;
  approval: string;
  task: string;
  before: string;
  after: string;
  proof: string;
};

const WORDS: Record<'es' | 'en', Words> = {
  es: {
    decision: 'Qué haría',
    show: 'Ver el cambio',
    hide: 'Ocultar el cambio',
    prepare: 'Prepararlo para aprobar',
    approval: 'Nada cambia hasta que alguien lo apruebe en Ejecutar.',
    task: 'Es una tarea para tu equipo: nada cambia en las plataformas.',
    before: 'Antes',
    after: 'Después',
    proof: 'La prueba',
  },
  en: {
    decision: 'What I would do',
    show: 'See the change',
    hide: 'Hide the change',
    prepare: 'Prepare it for approval',
    approval: 'Nothing changes until someone approves it in Execute.',
    task: 'It is a task for your team: nothing changes on the platforms.',
    before: 'Before',
    after: 'After',
    proof: 'The proof',
  },
};

/** The platform colour each paid channel is drawn in (Live tokens). */
const CHANNEL_TONE: Record<string, string> = {
  meta_ads: 'var(--live-platform-meta)',
  google_ads: 'var(--live-platform-google)',
  tiktok_ads: 'var(--live-platform-tiktok)',
  linkedin_ads: 'var(--live-platform-linkedin)',
};
const toneOf = (key: string, index: number) =>
  CHANNEL_TONE[key] ?? `var(--live-series-${(index % 5) + 1})`;
/** A lone channel's window before (P2 a) is the same channel, muted: «…:before» keeps its tone. */
const EARLIER_OPACITY = 0.45;
const channelOf = (bar: { key: string; earlier?: boolean }) =>
  bar.earlier ? bar.key.replace(/:before$/, '') : bar.key;

/** The sentence, its figure (`emphasis`) in violet. */
function Sentence({ text, emphasis }: { text: string; emphasis?: string }): ReactNode {
  const at = emphasis ? text.indexOf(emphasis) : -1;
  if (!emphasis || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="text-[var(--live-primary)]" data-testid="live-tab-emphasis">
        {emphasis}
      </span>
      {text.slice(at + emphasis.length)}
    </>
  );
}

function value(figure: LiveFigure, locale: 'es' | 'en'): string {
  return formatFigureValue(figure, locale, { compact: true });
}

/** Paid channels: width is what each brings, height what each one costs (the mockup's blocks). */
function ChannelsProof({
  proof,
  locale,
}: {
  proof: Extract<LiveTabProof, { kind: 'channels' }>;
  locale: 'es' | 'en';
}) {
  const total = proof.bars.reduce((sum, bar) => sum + (bar.width.value ?? 0), 0) || 1;
  const tallest = Math.max(...proof.bars.map((bar) => bar.height.value ?? 0), 1);
  const grow = (bar: (typeof proof.bars)[number]) => ({
    flexGrow: Math.max(0.08, (bar.width.value ?? 0) / total),
    flexBasis: 0,
  });
  return (
    <figure
      className="flex min-w-0 flex-col gap-2"
      data-proof="channels"
      data-testid="live-tab-proof"
    >
      <figcaption className={LIVE_TYPE.note}>
        {proof.widthLabel} · {proof.heightLabel}
      </figcaption>
      <div className="flex min-w-0 gap-1.5">
        {proof.bars.map((bar) => (
          <div className="min-w-0" key={bar.key} style={grow(bar)}>
            <p className={cn(LIVE_TYPE.text, 'truncate font-semibold')}>{bar.label}</p>
            <p className={cn(LIVE_TYPE.note, 'truncate font-mono')}>
              {value(bar.width, locale)} · {value(bar.height, locale)}
            </p>
          </div>
        ))}
      </div>
      <div className="flex h-36 min-w-0 items-stretch gap-1.5">
        {proof.bars.map((bar, index) => (
          <div className="flex min-w-0 flex-col justify-end" key={bar.key} style={grow(bar)}>
            <div
              className="w-full rounded-[var(--live-radius-sm)]"
              data-earlier={bar.earlier ? 'true' : undefined}
              data-testid="live-tab-bar"
              style={{
                height: `${Math.max(6, Math.round(((bar.height.value ?? 0) / tallest) * 100))}%`,
                background: toneOf(channelOf(bar), index),
                ...(bar.earlier ? { opacity: EARLIER_OPACITY } : {}),
              }}
            />
          </div>
        ))}
      </div>
    </figure>
  );
}

/** Shares of one total, the bar the sentence names in violet. */
function SharesProof({
  proof,
  locale,
}: {
  proof: Extract<LiveTabProof, { kind: 'shares' }>;
  locale: 'es' | 'en';
}) {
  return (
    <figure
      className="flex min-w-0 flex-col gap-3"
      data-testid="live-tab-proof"
      data-proof="shares"
    >
      <ul className="flex min-w-0 flex-col gap-2.5">
        {proof.bars.map((bar) => {
          const lead = bar.key === proof.lead;
          return (
            <li className="flex min-w-0 flex-col gap-1" key={bar.key}>
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <span className={cn(LIVE_TYPE.text, 'truncate', lead && 'font-semibold')}>
                  {bar.label}
                </span>
                <span className={cn(LIVE_TYPE.note, lead && 'text-[var(--live-primary)]')}>
                  {Math.round(bar.share * 100)}% · {value(bar.figure, locale)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-[var(--live-radius-pill)] bg-[var(--live-sunken)]">
                <div
                  className="h-full rounded-[var(--live-radius-pill)]"
                  data-testid="live-tab-bar"
                  style={{
                    width: `${Math.max(2, Math.round(bar.share * 100))}%`,
                    background: lead ? 'var(--live-primary)' : 'var(--live-ink-faint)',
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <figcaption className={LIVE_TYPE.note}>{proof.label}</figcaption>
    </figure>
  );
}

/** The creatives the sentence names, as their pictures. */
function CreativesProof({
  proof,
  locale,
}: {
  proof: Extract<LiveTabProof, { kind: 'creatives' }>;
  locale: 'es' | 'en';
}) {
  return (
    <figure className="min-w-0" data-testid="live-tab-proof" data-proof="creatives">
      <ul
        className="grid min-w-0 gap-3"
        style={{
          gridTemplateColumns: `repeat(${Math.max(2, proof.items.length)}, minmax(0, 1fr))`,
        }}
      >
        {proof.items.map((item) => {
          const lead = item.id === proof.lead;
          return (
            <li className="flex min-w-0 flex-col gap-1.5" key={item.id}>
              <div
                className={cn(
                  'aspect-[4/5] w-full overflow-hidden rounded-[var(--live-radius-md)] bg-[var(--live-sunken)]',
                  lead && 'outline outline-2 outline-offset-2 outline-[var(--live-primary)]',
                )}
              >
                <LiveThumbnail
                  alt={item.label}
                  className="h-full w-full object-cover"
                  fallback={<div aria-hidden="true" className="h-full w-full" />}
                  src={item.thumbnailUrl}
                />
              </div>
              <p className={cn(LIVE_TYPE.text, 'truncate', lead && 'font-semibold')}>
                {item.label}
              </p>
              <p className={cn(LIVE_TYPE.note, 'truncate')}>
                {item.figures.map((figure) => value(figure, locale)).join(' · ')}
              </p>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

function Proof({ proof, locale }: { proof: LiveTabProof; locale: 'es' | 'en' }) {
  if (proof.kind === 'channels') return <ChannelsProof locale={locale} proof={proof} />;
  if (proof.kind === 'shares') return <SharesProof locale={locale} proof={proof} />;
  return <CreativesProof locale={locale} proof={proof} />;
}

/** The decision's change, before → after, one line per field of each object it touches. */
function ChangeRows({ decision, words }: { decision: LiveTabDecision; words: Words }) {
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="live-tab-change">
      {decision.changes.map((change, index) => (
        <div className="min-w-0" key={`${change.target?.id ?? 'change'}:${index}`}>
          {change.target ? (
            <p className={cn(LIVE_TYPE.text, 'truncate font-semibold')}>{change.target.name}</p>
          ) : null}
          <dl className="mt-1 grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-baseline gap-x-3 gap-y-1">
            {change.rows.map((row) => (
              <Fragment key={row.field}>
                <dt className={cn(LIVE_TYPE.note, 'truncate')}>{row.label}</dt>
                <dd className="text-[var(--live-ink-muted)] tabular-nums line-through decoration-[var(--live-ink-faint)]">
                  <span className="sr-only">{words.before}: </span>
                  {String(row.before ?? '—')}
                </dd>
                <dd aria-hidden="true" className="text-[var(--live-ink-faint)]">
                  →
                </dd>
                <dd className="font-semibold text-[var(--live-ink)] tabular-nums">
                  <span className="sr-only">{words.after}: </span>
                  {String(row.after ?? '—')}
                </dd>
              </Fragment>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function Decision({
  decision,
  source,
  words,
}: {
  decision: LiveTabDecision;
  source: LiveModule;
  words: Words;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const act = useArchetypeAction(source);
  const ask: LiveAction = { kind: 'ask', label: words.prepare, value: decision.ask };
  return (
    <div
      className="flex min-w-0 flex-col gap-3 border-[var(--live-line)] border-t pt-4"
      data-kind={decision.kind}
      data-testid="live-tab-decision"
    >
      <div className="flex min-w-0 flex-col gap-3 @lg:flex-row @lg:items-center @lg:gap-4">
        <p className="shrink-0 font-semibold text-[11px] text-[var(--live-primary)] uppercase tracking-wide">
          {words.decision}
        </p>
        <div className="min-w-0 @lg:flex-1">
          <p className={cn(LIVE_TYPE.text, 'font-medium')}>{decision.title}</p>
          {decision.impact ? (
            <p
              className={cn(
                LIVE_TYPE.note,
                decision.impact.startsWith('+') && 'text-[var(--live-good-ink)]',
              )}
            >
              {decision.impact}
            </p>
          ) : null}
        </div>
        <button
          aria-controls={panel}
          aria-expanded={open}
          className="shrink-0 self-start rounded-[var(--live-radius-md)] bg-[var(--live-primary)] px-3.5 py-1.5 font-medium text-[var(--live-on-primary)] text-sm transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--live-primary)] focus-visible:outline-offset-2 @lg:self-center"
          data-testid="live-tab-show-change"
          onClick={() => setOpen((now) => !now)}
          type="button"
        >
          {open ? words.hide : words.show}
        </button>
      </div>
      {open ? (
        <div
          className="flex min-w-0 flex-col gap-4 rounded-[var(--live-radius-md)] bg-[var(--live-sunken)] p-4"
          id={panel}
        >
          <ChangeRows decision={decision} words={words} />
          <div className="flex min-w-0 flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between">
            <p className={LIVE_TYPE.note}>
              {decision.kind === 'human_task' ? words.task : words.approval}
            </p>
            <button
              className="shrink-0 self-start rounded-[var(--live-radius-pill)] border border-[var(--live-primary)] px-3.5 py-1.5 font-medium text-[var(--live-primary)] text-sm hover:bg-[var(--live-raised)] focus-visible:outline-2 focus-visible:outline-[var(--live-primary)] focus-visible:outline-offset-2"
              data-testid="live-tab-prepare"
              onClick={() => act(ask)}
              type="button"
            >
              {words.prepare}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function TabOpening({
  headline,
  modules,
}: {
  headline: LiveTabHeadline;
  /** The tab's modules: the decision is asked through the one it stands on. */
  modules: readonly LiveModule[];
}) {
  const words = WORDS[headline.locale];
  const source = modules.find((module) => module.id === headline.from[0]);
  const answered = headline.status === 'answer';
  return (
    <section
      aria-label={headline.kicker}
      className="@container grid min-w-0 grid-cols-1 gap-8 px-3.5 pt-1 pb-2 @3xl/live-canvas:grid-cols-12"
      data-status={headline.status}
      data-tab={headline.tab}
      data-testid="live-tab-opening"
    >
      <div
        className={cn(
          'flex min-w-0 flex-col gap-5',
          answered && headline.proof
            ? '@3xl/live-canvas:col-span-7'
            : '@3xl/live-canvas:col-span-12',
        )}
      >
        <p className={cn(LIVE_TYPE.note, 'uppercase tracking-wide')}>{headline.kicker}</p>
        <p
          className={cn(
            'max-w-3xl font-semibold text-[var(--live-ink)] text-balance tracking-tight',
            answered
              ? '[font-size:clamp(1.6rem,2.4vw,2.15rem)] [line-height:1.18]'
              : cn(LIVE_TYPE.page, 'text-[var(--live-ink-muted)]'),
          )}
          data-testid="live-tab-sentence"
        >
          <Sentence emphasis={headline.emphasis} text={headline.text} />
        </p>
        {answered && headline.decision && source ? (
          <Decision decision={headline.decision} source={source} words={words} />
        ) : null}
      </div>
      {answered && headline.proof ? (
        <section aria-label={words.proof} className="min-w-0 @3xl/live-canvas:col-span-5">
          <Proof locale={headline.locale} proof={headline.proof} />
        </section>
      ) : null}
    </section>
  );
}
