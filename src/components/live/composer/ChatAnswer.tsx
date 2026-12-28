'use client';

// One answer in the Live chat, Jaina's or the Organic agent's, drawn the same way (the owner's
// format, 2026-12-16): the first sentence in bold (it is the answer), the rest in the chat grammar
// (`SafeMarkdown` variant `chat`: judged figures with their change, names in bold, tables, the
// summary's coloured sections), then the lines the answer lifted out — notices of what could not
// be read, content ideas as cards, options to tap and the recommended actions as rows with a
// button to Ejecutar, so a summary's actions sit right under its "Qué sigue" — and last the
// "Detalle" section, folded.

import {
  type ChatAction,
  type ChatNotice,
  type ChatPost,
  dropProcessOpener,
  splitChatDetail,
} from '@continuum/contracts';
import { Suspense } from 'react';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { lazyPart } from '../now/lazyPart';
import { type AskFromChat, ChatNotices, ChatOptions, ChatPosts } from './ChatLines';
import { useChatCopy } from './copy';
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
  options = [],
  notices = [],
  posts = [],
  mode = 'static',
  brandId,
  turnKey,
  onAsk,
}: {
  /** The answer's prose, its lifted lines already taken out (`splitChatAnswer`). */
  text: string;
  actions?: readonly ChatAction[];
  options?: readonly string[];
  notices?: readonly ChatNotice[];
  posts?: readonly ChatPost[];
  mode?: 'streaming' | 'static';
  brandId: string;
  turnKey: string;
  /** Sends a follow-up from the answer itself (an option, a post to the planner, a change to
   *  prepare). */
  onAsk?: AskFromChat;
}) {
  const copy = useChatCopy();
  const { lead, rest } = splitLead(dropProcessOpener(text));
  const { open, detail } = splitChatDetail(rest);
  const done = mode === 'static';
  return (
    <div className="flex flex-col gap-2" data-testid="live-chat-answer-text">
      {lead ? (
        <div className="font-semibold text-foreground text-sm leading-snug" data-chat-lead="">
          <SafeMarkdown className={INHERIT_SIZE} content={lead} mode={mode} variant="chat" />
        </div>
      ) : null}
      {open ? (
        <div className="text-foreground text-sm leading-relaxed" data-chat-body="">
          <SafeMarkdown content={open} mode={mode} variant="chat" />
        </div>
      ) : null}
      {done ? <ChatNotices brandId={brandId} notices={notices} /> : null}
      {done ? <ChatPosts onAsk={onAsk} posts={posts} /> : null}
      {done ? <ChatOptions onAsk={onAsk} options={options} /> : null}
      {actions.length > 0 && done ? (
        <Suspense fallback={null}>
          <ChatActionsPart.Component
            actions={actions}
            brandId={brandId}
            onAsk={onAsk}
            turnKey={turnKey}
          />
        </Suspense>
      ) : null}
      {detail ? (
        <details className="border-border border-t pt-1.5" data-chat-detail="">
          <summary className="cursor-pointer font-medium text-primary text-xs hover:underline">
            {copy.showDetail}
          </summary>
          <div className="mt-1.5 text-muted-foreground text-sm leading-relaxed">
            <SafeMarkdown content={detail} mode={mode} variant="chat" />
          </div>
        </details>
      ) : null}
    </div>
  );
}
