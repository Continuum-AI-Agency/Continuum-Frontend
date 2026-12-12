// The `answer` variant of `SafeMarkdown`: Streamdown's element overrides for an analyst's
// answer read as prose.
//
// Streamdown's defaults are document typography — h1/h2/h3 at 30/24/20px, bold at semibold,
// and every backtick run as a grey monospace box. In an answer those defaults turned a
// campaign name in backticks into a code chip, a `##` into a banner and a bolded entity into
// a wall of semibold. Here a heading is a section label, bold is medium weight in ink, and
// inline code is plain text — or, when the run reads as a name, a quiet chip.
//
// The map is a module constant: Streamdown memoizes its merged component map on the
// `components` prop's identity, so a fresh object per render would re-render every block.

import type { ComponentProps, ReactNode } from 'react';
import type { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';

/** The answer's body: 14px at a 1.6 line height. A caller's className layers over it. */
export const ANSWER_BODY = 'text-sm leading-[1.6]';

type Components = NonNullable<ComponentProps<typeof Streamdown>['components']>;

type ElementProps = {
  children?: ReactNode;
  className?: string;
  node?: unknown;
};

/** h1/h2: a 14px semibold section label. */
const SECTION_LABEL = 'mt-4 mb-1 text-sm font-semibold leading-[1.6] text-foreground';
/** h3 and below: a 12px uppercase muted label. */
const MINOR_LABEL = 'mt-3 mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground';
/** Bold is emphasis, not a headline: medium weight, set in ink. */
const STRONG = 'font-medium text-foreground';
/** A name the model put in backticks: a faint violet chip in ink, never a code box. */
const ENTITY_CHIP = 'rounded-md bg-violet-500/[0.06] px-1.5 font-medium text-foreground';

// Characters and shapes only source code has: brackets, operators, a call, a path, a
// snake_case or camelCase identifier with no space in it.
const CODE_SHAPE =
  /[{}()[\];=<>|\\`$]|=>|::|^[\w-]+\.\w+\(|^\.{0,2}\/|^[a-z]+(?:_[a-z0-9]+)+$|^[a-z]+[A-Z]\w*$/u;

/**
 * Whether a backtick run reads as a name — a campaign, an ad set, a brand — rather than code.
 * A name has a letter, fits on a line and has none of code's shapes.
 */
const BLOCK_LINE = /^\s*([-*+>#|]|\d+[.)]\s|```)/;

/**
 * An answer keeps the lines its author broke: Jaina writes its key figures one per line, and
 * Markdown would run them into one paragraph. A line followed by another plain line ends in a hard
 * break; lists, tables, headings, quotes and blank lines are left to Markdown.
 */
export function keepAnswerLines(text: string): string {
  const lines = text.split('\n');
  return lines
    .map((line, index) => {
      const next = lines[index + 1];
      const plain = (value: string | undefined) =>
        value !== undefined && value.trim() !== '' && !BLOCK_LINE.test(value);
      return plain(line) && plain(next) ? `${line.replace(/\s+$/, '')}  ` : line;
    })
    .join('\n');
}

export function looksLikeEntity(text: string): boolean {
  const value = text.trim();
  if (!value || value.length > 80) return false;
  if (!/\p{L}/u.test(value)) return false;
  return !CODE_SHAPE.test(value);
}

const textOf = (children: ReactNode): string => {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(textOf).join('');
  return '';
};

function InlineCode({ children, className: _className, node: _node, ...rest }: ElementProps) {
  const entity = looksLikeEntity(textOf(children));
  return (
    <span
      {...rest}
      className={entity ? ENTITY_CHIP : undefined}
      data-streamdown="inline-code"
      data-answer-code={entity ? 'entity' : 'plain'}
    >
      {children}
    </span>
  );
}

const heading = (Tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6', level: number) =>
  function AnswerHeading({ children, className, node: _node, ...rest }: ElementProps) {
    return (
      <Tag
        {...rest}
        className={cn(level <= 2 ? SECTION_LABEL : MINOR_LABEL, className)}
        data-streamdown={`heading-${level}`}
      >
        {children}
      </Tag>
    );
  };

function Strong({ children, className, node: _node, ...rest }: ElementProps) {
  return (
    <span {...rest} className={cn(STRONG, className)} data-streamdown="strong">
      {children}
    </span>
  );
}

export const ANSWER_COMPONENTS: Components = {
  inlineCode: InlineCode,
  h1: heading('h1', 1),
  h2: heading('h2', 2),
  h3: heading('h3', 3),
  h4: heading('h4', 4),
  h5: heading('h5', 5),
  h6: heading('h6', 6),
  strong: Strong,
};
