'use client';

// Emphasis inside a sentence — the one place a prose mark or a `**bold**` run becomes pixels.
//
// The structured blocks were already coloured: a metric grid reads `severity`, an insight
// card draws its rule from it. The PROSE was not. The executive summary, a narrative body,
// an insight's own sentence and an action's clause all arrived as flat ink, because two
// different things were true at once: the model was never asked to emphasise anything
// (`PROSE_EMPHASIS_RULE` on the Backend), and three of the four surfaces printed the raw
// string with no markdown pass at all — `InsightListBlock` and `ActionsBlock` would have
// shown a literal `**ITESO**` had the model ever written one.
//
// The grammar lives in `@continuum/contracts` (`parseProseMarks`): `[risk: 0.90 ROAS]`,
// `[watch: …]`, `[positive: …]`, `[neutral: …]`, `[window: last 30 days]`. Colour comes from
// `reading.ts` and nowhere else, so a marked figure in a sentence is the same red as the
// same figure in a grid. `neutral` is set in the ink colour on purpose — judged, and fine —
// and `window` in the muted one. Weight carries hierarchy: a judged figure is bold and
// tabular whatever its tone, and an entity name in bold is set in ink even inside muted
// supporting prose, because it is the thing the sentence is about.
//
// Two renderers, one grammar:
//   `JainaProse`  — long prose (summary, narrative body, a chat turn). One `SafeMarkdown` pass in
//                   its `answer` variant (small section labels, plain inline names, medium-weight
//                   bold); marks and `[cite:id]` chips ride through it as `proseTokens`.
//   `InlineProse` — a short structured string (an insight's summary, an action's clause).
//                   No Streamdown: bold, marks and the item's own `highlight`, nothing else.

import {
  PROSE_MARK_TONES,
  type ProseMarkTone,
  parseProseMarks,
  stripChatActions,
} from '@continuum/contracts';
import { createContext, memo, type ReactNode, useContext, useMemo } from 'react';
import { encodeProse, proseToken, readProseToken, textOf } from '@/components/ui/proseTokens';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { ANSWER_COMPONENTS, InlineCode } from '@/components/ui/safeMarkdownAnswer';
import type { Severity } from '@/lib/jaina/schemas';
import { cn } from '@/lib/utils';
import { type AnswerLanguage, readsAsSpanish, windowLabel } from '../answerLanguage';
import { JUDGEMENT_TEXT, judgeValue } from '../reading';
import {
  type BlockCitation,
  CitationChip,
  parseNarrativeCitations,
} from './citations';
import { MediaText } from './mediaText';

/** A judged figure is emphasised whatever its tone; only the colour says which tone. */
const JUDGED_FIGURE = 'font-semibold tabular-nums';

/** The text class per mark tone. The four judgements come from `reading.ts`. */
const MARK_TEXT: Record<ProseMarkTone, string> = {
  risk: cn(JUDGEMENT_TEXT.risk, JUDGED_FIGURE),
  watch: cn(JUDGEMENT_TEXT.watch, JUDGED_FIGURE),
  positive: cn(JUDGEMENT_TEXT.positive, JUDGED_FIGURE),
  neutral: cn(JUDGEMENT_TEXT.neutral, JUDGED_FIGURE),
  window: 'text-muted-foreground',
};

/** The language a run of prose is written in, so a window mark's words can follow it. */
const proseLanguage = (text: string): AnswerLanguage => (readsAsSpanish(text) ? 'es' : 'en');

type ProseMarkProps = {
  tone: ProseMarkTone;
  value: string;
  language: AnswerLanguage;
  /** What the figure moved, when the mark carries it (`[risk: $168 MXN | +18%]`). */
  change?: string;
};

export function ProseMark({ tone, value, language, change }: ProseMarkProps) {
  return (
    <span className={MARK_TEXT[tone]} data-prose-mark={tone}>
      {tone === 'window' ? windowLabel(value, language) : value}
      {change ? ` (${change})` : null}
    </span>
  );
}

// ---------------------------------------------------------------------------
// InlineProse
// ---------------------------------------------------------------------------

const BOLD_PATTERN = /\*\*([^*\n]+)\*\*/g;

/** Streamdown sets bold with no colour of its own; here the entity is set in ink. */
const ENTITY = 'font-semibold text-foreground';

function renderBold(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(BOLD_PATTERN)) {
    if (match.index > last) {
      nodes.push(
        <MediaText key={`${keyPrefix}-t${last}`}>{text.slice(last, match.index)}</MediaText>,
      );
    }
    nodes.push(
      <strong key={`${keyPrefix}-b${match.index}`} className={ENTITY}>
        {match[1]}
      </strong>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    nodes.push(<MediaText key={`${keyPrefix}-t${last}`}>{text.slice(last)}</MediaText>);
  }
  return nodes;
}

/** Where the highlight sits in a run: verbatim first, then forgiving the model's casing. */
function findHighlight(run: string, highlight: string): number {
  const exact = run.indexOf(highlight);
  return exact >= 0 ? exact : run.toLowerCase().indexOf(highlight.toLowerCase());
}

type InlineProseProps = {
  text: string;
  /** The span of `text` that `severity` judges — an insight item's `highlight`. */
  highlight?: string | null;
  severity?: Severity | null;
};

export function InlineProse({ text, highlight, severity }: InlineProseProps) {
  const nodes: ReactNode[] = [];
  const language = proseLanguage(text);
  let pending = highlight?.trim() || null;
  parseProseMarks(text).forEach((segment, index) => {
    if (segment.kind === 'mark') {
      nodes.push(
        <ProseMark
          key={`m${index}`}
          tone={segment.tone}
          value={segment.value}
          change={segment.change}
          language={language}
        />,
      );
      return;
    }
    let run = segment.value;
    if (pending) {
      const at = findHighlight(run, pending);
      if (at >= 0) {
        nodes.push(...renderBold(run.slice(0, at), `${index}a`));
        nodes.push(
          <span
            key={`h${index}`}
            className={cn(JUDGEMENT_TEXT[judgeValue(severity)], JUDGED_FIGURE)}
            data-prose-highlight=""
          >
            {run.slice(at, at + pending.length)}
          </span>,
        );
        run = run.slice(at + pending.length);
        pending = null;
      }
    }
    nodes.push(...renderBold(run, `${index}b`));
  });
  return <>{nodes}</>;
}

// ---------------------------------------------------------------------------
// JainaProse
// ---------------------------------------------------------------------------

const CITATION = 'cite';

/** The prose with every mark and resolvable citation as a token; a dangling `[cite:id]` is dropped. */
const encodeJainaProse = (content: string, citations: readonly BlockCitation[] | undefined) =>
  // A Live chat answer's action lines read as plain bullets here; the rows are the chat's.
  encodeProse(stripChatActions(content), (run) =>
    parseNarrativeCitations(run, citations)
      .map((segment) =>
        segment.kind === 'citation'
          ? proseToken(CITATION, String(segment.resolved.index))
          : parseProseMarks(segment.value)
              .map((part) =>
                part.kind === 'mark' ? proseToken(part.tone, part.value, part.change ?? '') : part.value,
              )
              .join(''),
      )
      .join(''),
  );

/** What a token needs that its own text does not carry. */
const ProseContext = createContext<{
  language: AnswerLanguage;
  citations?: readonly BlockCitation[];
}>({ language: 'en' });

const isTone = (value: string): value is ProseMarkTone =>
  (PROSE_MARK_TONES as readonly string[]).includes(value);

function ProseInlineCode(props: { children?: ReactNode; className?: string; node?: unknown }) {
  const { language, citations } = useContext(ProseContext);
  const token = readProseToken(textOf(props.children));
  if (!token) return <InlineCode {...props} />;
  const [kind = '', value = '', change] = token;
  if (kind === CITATION) {
    const index = Number(value);
    const citation = citations?.[index - 1];
    return citation ? <CitationChip resolved={{ citation, index }} /> : null;
  }
  return (
    <ProseMark
      tone={isTone(kind) ? kind : 'neutral'}
      value={value}
      change={change || undefined}
      language={language}
    />
  );
}

const PROSE_COMPONENTS = { ...ANSWER_COMPONENTS, inlineCode: ProseInlineCode };

const ENTITY_INK = '[&_[data-streamdown=strong]]:text-foreground';

type JainaProseProps = {
  content: string;
  className?: string;
  mode?: 'streaming' | 'static';
  isAnimating?: boolean;
  /** The block's citations, for `[cite:id]` markers in the prose. */
  citations?: readonly BlockCitation[];
};

// Memoized with `SafeMarkdown`: a settled turn is neither encoded nor parsed again.
export const JainaProse = memo(function JainaProse({
  content,
  className,
  mode = 'static',
  isAnimating,
  citations,
}: JainaProseProps) {
  const markdown = useMemo(() => encodeJainaProse(content, citations), [content, citations]);
  const context = useMemo(
    () => ({ language: proseLanguage(content), citations }),
    [content, citations],
  );
  return (
    <ProseContext.Provider value={context}>
      <SafeMarkdown
        content={markdown}
        className={cn(ENTITY_INK, className)}
        mode={mode}
        isAnimating={isAnimating}
        variant="answer"
        components={PROSE_COMPONENTS}
      />
    </ProseContext.Provider>
  );
});
