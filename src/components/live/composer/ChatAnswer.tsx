'use client';

// One answer in the Live chat, Jaina's or the Organic agent's, drawn the same way: the first
// sentence large (it is the answer), the rest in the chat grammar (`SafeMarkdown` variant `chat`:
// judged figures with their change, the window and platform names as chips), and the recommended
// actions as rows with a button to Ejecutar.

import type { ChatAction } from '@continuum/contracts';
import { Suspense } from 'react';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { lazyPart } from '../now/lazyPart';
import { SENTENCE_END } from './shortAnswer';

/** The action rows, a chunk loaded when an answer carries one. */
const ChatActionsPart = lazyPart('ChatActions', () =>
  import('./ChatActions').then((loaded) => loaded.ChatActions),
);

/** Loads the action rows ahead of a draw that must not wait for them (the Live gallery). */
export const preloadChatActions = (): Promise<void> => ChatActionsPart.preload();

// A first paragraph that opens with a list, a quote, a heading, a table or code has no lead.
const BLOCK_START = /^\s*([-*+>#|]|\d+[.)]\s|```|~~~)/;

/** Past this a first sentence is a paragraph, not a headline: it stays body text. */
const LEAD_MAX_CHARS = 180;

/**
 * The answer's first sentence, drawn large, and everything after it. A first paragraph that is a
 * block (a list, a heading) or a first sentence too long to read as a headline gives no lead.
 */
export function splitLead(markdown: string): { lead: string; rest: string } {
  const text = markdown.trim();
  const breakAt = text.search(/\n\s*\n/);
  const first = breakAt < 0 ? text : text.slice(0, breakAt);
  const after = breakAt < 0 ? '' : text.slice(breakAt).trim();
  if (!first || BLOCK_START.test(first) || first.includes('\n')) return { lead: '', rest: text };
  const [sentence = '', ...others] = first.split(SENTENCE_END);
  if (sentence.length > LEAD_MAX_CHARS) return { lead: '', rest: text };
  const remainder = others.join(' ').trim();
  return {
    lead: sentence.trim(),
    rest: [remainder, after].filter(Boolean).join('\n\n'),
  };
}

// The lead keeps the size its wrapper sets; the variant's own 14px body must not reset it.
const INHERIT_SIZE = 'text-[length:inherit] leading-[inherit]';

export function ChatAnswer({
  text,
  actions = [],
  mode = 'static',
  brandId,
  turnKey,
}: {
  /** The answer's prose, its action lines already taken out (`splitChatActions`). */
  text: string;
  actions?: readonly ChatAction[];
  mode?: 'streaming' | 'static';
  brandId: string;
  turnKey: string;
}) {
  const { lead, rest } = splitLead(text);
  return (
    <div className="flex flex-col gap-2" data-testid="live-chat-answer-text">
      {lead ? (
        <div
          className="font-semibold text-[15px] text-foreground leading-snug tracking-[-0.005em]"
          data-chat-lead=""
        >
          <SafeMarkdown className={INHERIT_SIZE} content={lead} mode={mode} variant="chat" />
        </div>
      ) : null}
      {rest ? (
        <div className="text-foreground text-sm leading-relaxed" data-chat-body="">
          <SafeMarkdown content={rest} mode={mode} variant="chat" />
        </div>
      ) : null}
      {actions.length > 0 && mode === 'static' ? (
        <Suspense fallback={null}>
          <ChatActionsPart.Component actions={actions} brandId={brandId} turnKey={turnKey} />
        </Suspense>
      ) : null}
    </div>
  );
}
