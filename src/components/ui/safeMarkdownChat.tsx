// The `chat` variant of `SafeMarkdown`: an answer in the Live chat, Jaina's or the Organic agent's,
// drawn from the grammar both write (`@continuum/contracts` `chat-format.ts`).
//
// Marks have to survive markdown anywhere a sentence can be — a list item, a table cell, a lead —
// so they are not split out around the markdown pass (that is what `JainaProse` does, and it flows
// every paragraph inline). They are encoded first as inline code carrying a private-use sentinel,
// which markdown keeps verbatim, and the inline-code override draws them:
//
//   [risk: $168 MXN | +18%]   → the figure in its judgement colour and a pill with the change
//   [window: últimos 7 días]  → a quiet outlined chip
//   Meta / Google / TikTok    → a chip in the platform's fixed colour
//
// Code fences and the model's own inline code are left alone; a backtick name still reads as the
// answer variant's entity chip.

import { figureChangeDirection, type ProseMarkTone, parseProseMarks } from '@continuum/contracts';
import type { ComponentProps, ReactNode } from 'react';
import type { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';
import { ANSWER_COMPONENTS } from './safeMarkdownAnswer';

type Components = NonNullable<ComponentProps<typeof Streamdown>['components']>;

const OPEN = '';
const SEP = '';

export type ChatPlatform = 'meta' | 'google' | 'tiktok';

// Longest names first, so "Meta Ads" is one chip rather than "Meta" and a stray "Ads".
const PLATFORM_NAMES: readonly [string, ChatPlatform][] = [
  ['Meta Ads', 'meta'],
  ['Facebook', 'meta'],
  ['Instagram', 'meta'],
  ['Meta', 'meta'],
  ['Google Ads', 'google'],
  ['YouTube', 'google'],
  ['Google', 'google'],
  ['TikTok Ads', 'tiktok'],
  ['TikTok', 'tiktok'],
];

const PLATFORM_OF = new Map(PLATFORM_NAMES.map(([name, platform]) => [name, platform]));

// A product of the same company that is not an ad platform keeps its plain name.
const PLATFORM_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}_@/.-])(${PLATFORM_NAMES.map(([name]) => name).join('|')})(?![\\p{L}\\p{N}_])(?!\\s+(?:Analytics|Sheets|Drive|Docs|Business|Merchant|Tag|Search Console)\\b)`,
  'gu',
);

const token = (...parts: string[]) => `\`${OPEN}${parts.join(SEP)}\``;

/** Marks and platform names in one run of prose (no code in it) as sentinel inline code. */
function encodeRun(run: string): string {
  return parseProseMarks(run)
    .map((segment) => {
      if (segment.kind === 'mark') {
        return token(segment.tone, segment.value.replace(/`/g, "'"), segment.change ?? '');
      }
      return segment.value.replace(PLATFORM_PATTERN, (name: string) =>
        token('platform', PLATFORM_OF.get(name) ?? 'meta', name),
      );
    })
    .join('');
}

const FENCE = /^\s*(```|~~~)/;
const INLINE_CODE = /(`+)[\s\S]*?\1/g;

/** The answer with its marks and platform names encoded; code fences and inline code untouched. */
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

const FIGURE_TEXT: Record<Exclude<ProseMarkTone, 'window'>, string> = {
  risk: 'text-destructive-ink',
  watch: 'text-warning',
  positive: 'text-success-ink',
  neutral: 'text-foreground',
};

const CHANGE_PILL: Record<Exclude<ProseMarkTone, 'window'>, string> = {
  risk: 'bg-destructive/10 text-destructive-ink',
  watch: 'bg-warning/10 text-warning',
  positive: 'bg-success/10 text-success-ink',
  neutral: 'bg-muted text-muted-foreground',
};

export const PLATFORM_CHIP: Record<ChatPlatform, string> = {
  meta: 'bg-[var(--platform-meta-soft)] text-[var(--platform-meta-fg)]',
  google: 'bg-[var(--platform-google-soft)] text-[var(--platform-google-fg)]',
  tiktok: 'bg-[var(--platform-tiktok-soft)] text-[var(--platform-tiktok-fg)]',
};

const ARROW = { up: '▲', down: '▼', flat: '=' } as const;

/** "+18%" → "▲ 18%": the arrow carries the direction, the colour the judgement. */
export function changeLabel(change: string): string {
  const direction = figureChangeDirection(change);
  if (!direction) return change.trim();
  const amount = change.trim().replace(/^[+\-−–▲▼↑↓=±]\s*/u, '');
  return `${ARROW[direction]} ${amount}`;
}

const CHIP =
  'inline-flex items-center rounded-md px-1.5 py-px text-[12px] font-medium leading-[1.5]';

function ChatToken({ parts }: { parts: string[] }) {
  const [kind = '', value = '', extra = ''] = parts;
  if (kind === 'platform') {
    return (
      <span
        className={cn(CHIP, PLATFORM_CHIP[value as ChatPlatform] ?? PLATFORM_CHIP.meta)}
        data-chat-platform={value}
      >
        {extra}
      </span>
    );
  }
  if (kind === 'window') {
    return (
      <span className={cn(CHIP, 'border border-border text-muted-foreground')} data-chat-window="">
        {value}
      </span>
    );
  }
  const tone = (kind in FIGURE_TEXT ? kind : 'neutral') as Exclude<ProseMarkTone, 'window'>;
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

const AnswerInlineCode = ANSWER_COMPONENTS.inlineCode as (props: {
  children?: ReactNode;
  className?: string;
  node?: unknown;
}) => ReactNode;

function ChatInlineCode(props: { children?: ReactNode; className?: string; node?: unknown }) {
  const text = textOf(props.children);
  if (text.startsWith(OPEN)) return <ChatToken parts={text.slice(OPEN.length).split(SEP)} />;
  return <AnswerInlineCode {...props} />;
}

export const CHAT_COMPONENTS: Components = { ...ANSWER_COMPONENTS, inlineCode: ChatInlineCode };
