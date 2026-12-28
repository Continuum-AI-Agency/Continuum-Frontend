// The `chat` variant of `SafeMarkdown`: an answer in the Live chat, Jaina's or the Organic agent's,
// drawn from the grammar both write (`@continuum/contracts` `chat-format.ts`). The owner's format
// (2026-12-16): no chips — names read bold, the window and platforms are plain words —, judged
// figures in their colour with a pill for their change, and the summary headings ("Lo bueno",
// "Lo malo", "Qué sigue") as coloured section labels.
//
// The marks survive markdown as `proseTokens`: sentinel inline code, which the override here draws.

import {
  type ChatSection,
  chatSectionOf,
  figureChangeDirection,
  type ProseMarkTone,
  parseProseMarks,
} from '@continuum/contracts';
import type { ComponentProps, ReactNode } from 'react';
import type { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';
import { encodeProse, proseToken, readProseToken, textOf } from './proseTokens';
import { ANSWER_COMPONENTS } from './safeMarkdownAnswer';

type Components = NonNullable<ComponentProps<typeof Streamdown>['components']>;

/** The marks in one run of prose (no code in it) as sentinel inline code; windows as plain text. */
function encodeRun(run: string): string {
  return parseProseMarks(run)
    .map((segment) => {
      if (segment.kind !== 'mark') return segment.value;
      if (segment.tone === 'window') return segment.value;
      return proseToken(segment.tone, segment.value, segment.change ?? '');
    })
    .join('');
}

/** The answer with its marks encoded; code fences and inline code untouched. */
export const encodeChatMarkdown = (markdown: string): string => encodeProse(markdown, encodeRun);

type FigureTone = Exclude<ProseMarkTone, 'window'>;

const FIGURE_TEXT: Record<FigureTone, string> = {
  risk: 'text-destructive-ink',
  watch: 'text-warning',
  positive: 'text-success-ink',
  neutral: 'text-foreground',
};

const CHANGE_PILL: Record<FigureTone, string> = {
  risk: 'bg-destructive/10 text-destructive-ink',
  watch: 'bg-warning/10 text-warning',
  positive: 'bg-success/10 text-success-ink',
  neutral: 'bg-muted text-muted-foreground',
};

const ARROW = { up: '▲', down: '▼', flat: '=' } as const;

/** "+18%" → "▲ 18%": the arrow carries the direction, the colour the judgement. */
export function changeLabel(change: string): string {
  const direction = figureChangeDirection(change);
  if (!direction) return change.trim();
  const amount = change.trim().replace(/^[+\-−–▲▼↑↓=±]\s*/u, '');
  return `${ARROW[direction]} ${amount}`;
}

function ChatFigure({ parts }: { parts: string[] }) {
  const [kind = '', value = '', extra = ''] = parts;
  const tone = (kind in FIGURE_TEXT ? kind : 'neutral') as FigureTone;
  return (
    <span className="whitespace-nowrap" data-chat-figure={tone}>
      <span className={cn('font-semibold tabular-nums', FIGURE_TEXT[tone])}>{value}</span>
      {extra ? (
        <span
          className={cn(
            'ml-1 rounded-md px-1.5 py-px align-[1px] text-[11.5px] font-semibold tabular-nums',
            // No move is no judgement: a flat change reads grey whatever the figure's tone.
            figureChangeDirection(extra) === 'flat' ? CHANGE_PILL.neutral : CHANGE_PILL[tone],
          )}
          data-chat-change=""
        >
          {changeLabel(extra)}
        </span>
      ) : null}
    </span>
  );
}

/** A name in backticks reads bold; a sentinel is a figure. */
function ChatInlineCode({
  children,
}: {
  children?: ReactNode;
  className?: string;
  node?: unknown;
}) {
  const mark = readProseToken(textOf(children));
  if (mark) return <ChatFigure parts={mark} />;
  return (
    <span className="font-semibold text-foreground" data-chat-name="">
      {children}
    </span>
  );
}

const SECTION_TONE: Record<Exclude<ChatSection, 'detail'>, { text: string; dot: string }> = {
  good: { text: 'text-success-ink', dot: 'bg-success' },
  bad: { text: 'text-destructive-ink', dot: 'bg-destructive' },
  next: { text: 'text-primary', dot: 'bg-primary' },
};

type HeadingProps = { children?: ReactNode; className?: string; node?: unknown };

/** "Lo bueno", "Lo malo", "Qué sigue" as coloured labels; any other heading as the answer draws it. */
const chatHeading = (Tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6') => {
  const Base = ANSWER_COMPONENTS[Tag] as (props: HeadingProps) => ReactNode;
  return function ChatHeading(props: HeadingProps) {
    const section = chatSectionOf(textOf(props.children));
    if (!section || section === 'detail') return <Base {...props} />;
    const tone = SECTION_TONE[section];
    return (
      <Tag
        className={cn(
          'mt-3 mb-0.5 flex items-center gap-1.5 font-semibold text-[11.5px] uppercase tracking-[0.05em]',
          tone.text,
        )}
        data-chat-section={section}
      >
        <span aria-hidden="true" className={cn('size-1.5 rounded-full', tone.dot)} />
        {props.children}
      </Tag>
    );
  };
};

export const CHAT_COMPONENTS: Components = {
  ...ANSWER_COMPONENTS,
  inlineCode: ChatInlineCode,
  h1: chatHeading('h1'),
  h2: chatHeading('h2'),
  h3: chatHeading('h3'),
  h4: chatHeading('h4'),
  h5: chatHeading('h5'),
  h6: chatHeading('h6'),
};
