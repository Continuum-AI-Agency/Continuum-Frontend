import { type ComponentProps, memo, useMemo, useState } from 'react';
import { harden } from 'rehype-harden';
import { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';
import { useMarkdownPlugins } from './markdownPlugins';
import { ANSWER_BODY, ANSWER_COMPONENTS, keepAnswerLines } from './safeMarkdownAnswer';
import { CHAT_COMPONENTS, encodeChatMarkdown } from './safeMarkdownChat';
import { rehypeSmartText } from './smartText';

/**
 * The one renderer of text an agent wrote. Every surface goes through it, so what makes it fast
 * holds everywhere: one markdown pass per answer, finished blocks never parsed again, and nothing
 * downloaded that the answer does not use.
 *
 * `default` is Streamdown's own typography, which every product surface uses.
 * `answer` is an analyst's answer read as prose: 14px body, small section labels instead of
 * 30px headings, plain inline names instead of grey code boxes, bold at medium weight.
 * `chat` is an answer in the Live chat: the `answer` typography plus the chat grammar drawn —
 * judged figures with their change, the window and platform names as chips (`safeMarkdownChat`).
 */
export type SafeMarkdownVariant = 'default' | 'answer' | 'chat';

export type MarkdownComponents = NonNullable<ComponentProps<typeof Streamdown>['components']>;

type SafeMarkdownProps = {
  content: string;
  className?: string;
  isAnimating?: boolean;
  mode?: 'streaming' | 'static';
  variant?: SafeMarkdownVariant;
  /** Element overrides in place of the variant's. A module constant: Streamdown does not compare it. */
  components?: MarkdownComponents;
};

const getDefaultOrigin = () => {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://example.com';
};

// Streamdown 2.5 turned link safety ON by default, which renders EVERY markdown link as a
// confirm-first <button> holding the url in a closure — no href in the DOM. That default is the
// library's, not ours, and it reaches every call site including Jaina's chat: it costs
// middle-click, copy-link and keyboard navigation, and in a `mode="static"` render with no JS the
// button does nothing at all. The `harden` plugin below is what actually polices links here — it
// already restricts protocols to https and forbids data images — so the interstitial adds a
// confirmation step on top of a link that was already vetted.
const LINK_SAFETY: ComponentProps<typeof Streamdown>['linkSafety'] = { enabled: false };
// A table in a chat answer is a few rows to read, not a dataset: no copy/download/fullscreen bar.
const CHAT_CONTROLS = { table: false };
// Module constants, not literals in the render. Streamdown memoizes per markdown block, and both
// its own memo and each block's compare `plugins`/`rehypePlugins` BY IDENTITY: a fresh literal per
// render re-parsed every block of a streaming answer on every chunk (2,359 wasted block renders on
// a 40-delta answer), not just the tail that changed. The origin is per page, so it is fixed too.
const REHYPE_PLUGINS: ComponentProps<typeof Streamdown>['rehypePlugins'] = [
  [
    harden,
    {
      defaultOrigin: getDefaultOrigin(),
      allowedProtocols: ['https'],
      allowedLinkPrefixes: ['*'],
      allowedImagePrefixes: [],
      allowDataImages: false,
    },
  ],
  rehypeSmartText,
];

/** A mark the stream has only half delivered: held back until its bracket closes. */
const OPEN_MARK = /\[(?:risk|watch|positive|neutral|window|trend|cite):[^\]\n]*$/u;

const VARIANTS: Record<
  SafeMarkdownVariant,
  { components?: MarkdownComponents; prepare: (content: string) => string }
> = {
  default: { prepare: (content) => content },
  answer: { components: ANSWER_COMPONENTS, prepare: keepAnswerLines },
  chat: {
    components: CHAT_COMPONENTS,
    prepare: (content) => keepAnswerLines(encodeChatMarkdown(content)),
  },
};

// Memoized because a transcript re-renders all its turns while one of them streams.
export const SafeMarkdown = memo(function SafeMarkdown({
  content,
  className,
  mode,
  isAnimating = mode === 'streaming',
  variant = 'default',
  components,
}: SafeMarkdownProps) {
  const streaming = mode !== 'static';
  // Streamdown builds a different tree for each mode, so changing it when the last token lands
  // would throw the finished answer away and parse it all again. An answer that has streamed keeps
  // its blocks and only stops repairing unfinished markdown.
  const [hasStreamed, setHasStreamed] = useState(streaming);
  if (streaming && !hasStreamed) setHasStreamed(true);

  const { components: variantComponents, prepare } = VARIANTS[variant];
  const markdown = useMemo(
    () => prepare(streaming ? content.replace(OPEN_MARK, '') : content),
    [content, prepare, streaming],
  );
  const plugins = useMarkdownPlugins(markdown);
  if (!markdown.trim()) return null;

  return (
    <Streamdown
      className={variant === 'default' ? className : cn(ANSWER_BODY, className)}
      isAnimating={isAnimating}
      mode={hasStreamed ? 'streaming' : 'static'}
      parseIncompleteMarkdown={streaming}
      linkSafety={LINK_SAFETY}
      plugins={plugins}
      rehypePlugins={REHYPE_PLUGINS}
      components={components ?? variantComponents}
      {...(variant === 'chat' ? { controls: CHAT_CONTROLS } : {})}
    >
      {markdown}
    </Streamdown>
  );
});
