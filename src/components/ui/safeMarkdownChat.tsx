// The `chat` variant of `SafeMarkdown`: an answer in the Live chat, Jaina's or the Organic agent's,
// drawn from the grammar both write (`@continuum/contracts` `chat-format.ts`). The owner's format
// (2026-12-16): no chips — names read bold, the window and platforms are plain words —, judged
// figures in their colour with a pill for their change, and the summary headings ("Lo bueno",
// "Lo malo", "Qué sigue") as coloured section labels.
//
// Marks have to survive markdown anywhere a sentence can be — a list item, a table cell, a lead —
// so they are not split out around the markdown pass. They are encoded first as inline code
// carrying a private-use sentinel, which markdown keeps verbatim, and the inline-code override
// draws them. Code fences and the model's own inline code are left alone. A call's minute cited as
// `[min 22:02](call:<id>#1322)` rides the same way: the link hardening allows https only, so as a
// link it would not survive; as a sentinel it is drawn as the button that opens the transcript.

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
import { ChatCallCite } from './chatCallCite';
import { ANSWER_COMPONENTS } from './safeMarkdownAnswer';

type Components = NonNullable<ComponentProps<typeof Streamdown>['components']>;

// Private-use code points: no answer types them, and markdown keeps them verbatim.
const OPEN = '\uE000';
const SEP = '\uE001';

const token = (...parts: string[]) => `\`${OPEN}${parts.join(SEP)}\``;

/** `[min 22:02](call:<uuid>#1322)`: a call's minute an answer cites (chat-format.ts). */
const CALL_CITE_LINK = /\[([^\]\n]{1,40})\]\((call:[0-9a-fA-F-]{36}(?:#\d{1,6})?)\)/g;

/** The run's cited minutes as sentinels, and its marks around them. */
function encodeRun(run: string): string {
  let out = '';
  let last = 0;
  for (const match of run.matchAll(CALL_CITE_LINK)) {
    out += encodeMarks(run.slice(last, match.index));
    out += token('cite', (match[1] ?? '').replace(/`/g, "'"), match[2] ?? '');
    last = match.index + match[0].length;
  }
  return out + encodeMarks(run.slice(last));
}

/** The marks in one run of prose (no code in it) as sentinel inline code; windows as plain text. */
function encodeMarks(run: string): string {
  return parseProseMarks(run)
    .map((segment) => {
      if (segment.kind !== 'mark') return segment.value;
      if (segment.tone === 'window') return segment.value;
      return token(segment.tone, segment.value.replace(/`/g, "'"), segment.change ?? '');
    })
    .join('');
}

const FENCE = /^\s*(```|~~~)/;
const INLINE_CODE = /(`+)[\s\S]*?\1/g;

/** The answer with its marks encoded; code fences and inline code untouched. */
export function encodeChatMarkdown(markdown: string): string {
  let fenced = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (FENCE.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      let out = '';
      let last = 0;
      for (const match of line.matchAll(INLINE_CODE)) {
        out += encodeRun(line.slice(last, match.index)) + match[0];
        last = match.index + match[0].length;
      }
      return out + encodeRun(line.slice(last));
    })
    .join('\n');
}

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

const textOf = (children: ReactNode): string => {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(textOf).join('');
  return '';
};

/** A name in backticks reads bold; a sentinel is a figure, or a call's cited minute. */
function ChatInlineCode({
  children,
}: {
  children?: ReactNode;
  className?: string;
  node?: unknown;
}) {
  const text = textOf(children);
  if (text.startsWith(OPEN)) {
    const parts = text.slice(OPEN.length).split(SEP);
    if (parts[0] === 'cite') return <ChatCallCite label={parts[1] ?? ''} href={parts[2] ?? ''} />;
    return <ChatFigure parts={parts} />;
  }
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
