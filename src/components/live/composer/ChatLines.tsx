'use client';

// The lines an answer in the Live chat lifts out of its prose (contracts `chat-format.ts`), drawn
// the way the owner chose (2026-12-16):
//   - options, when the agent asks which one: buttons that send the choice as the next question;
//   - notices of what could not be read: a warning that still sits under the part that could be
//     read, with a link to make the connection again when one expired;
//   - content ideas: a card per post, each one asked into the planner with a click.
// A button sends at most once; the sent one stays marked.

import {
  type ChatNotice,
  type ChatPost,
  chatPlatformLabel,
  stripProseMarks,
} from '@continuum/contracts';
import { useState } from 'react';
import { ArrowUpRight, CalendarPlus, Check, FileX, TriangleAlert } from '@/components/icons';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useChatCopy } from './copy';

export type AskFromChat = (text: string) => void;

export function ChatOptions({
  options,
  onAsk,
}: {
  options: readonly string[];
  onAsk?: AskFromChat;
}) {
  const copy = useChatCopy();
  const [picked, setPicked] = useState<number | null>(null);
  if (options.length === 0) return null;
  return (
    <ul
      aria-label={copy.optionsLabel}
      className="flex flex-wrap gap-1.5"
      data-testid="live-chat-options"
    >
      {options.map((option, index) => {
        const text = stripProseMarks(option).replace(/`/g, '');
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: positional options of one answer
          <li key={index}>
            <button
              aria-pressed={picked === index}
              className={cn(
                // text-left: a question asked back can run two lines, and reads as a sentence.
                'inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 py-1 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-primary',
                picked === index
                  ? 'border-primary bg-primary/10 font-medium text-primary'
                  : 'border-primary/60 text-primary hover:bg-primary/5 disabled:opacity-50',
              )}
              data-testid="live-chat-option"
              disabled={picked !== null || !onAsk}
              onClick={() => {
                setPicked(index);
                onAsk?.(text);
              }}
              type="button"
            >
              {picked === index ? <Check aria-hidden="true" className="size-3.5" /> : null}
              {text}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A call whose words the brand no longer keeps (`[notice calls: …]`, L6b): one quiet line right
 * under the answer's first sentence, before the points it makes from what stayed.
 */
export function ChatCallsNotices({ notices }: { notices: readonly ChatNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5" data-testid="live-chat-calls-notices">
      {notices.map((notice) => (
        <p
          className="grid grid-cols-[16px_minmax(0,1fr)] gap-2 rounded-lg bg-[color-mix(in_oklab,var(--primary)_8%,transparent)] px-3 py-2.5 text-[13px] text-muted-foreground leading-snug"
          data-testid="live-chat-calls-notice"
          key={notice.text}
          role="note"
        >
          <FileX aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground" />
          <span>{stripProseMarks(notice.text).replace(/`/g, '')}</span>
        </p>
      ))}
    </div>
  );
}

export function ChatNotices({
  notices,
  brandId,
}: {
  notices: readonly ChatNotice[];
  brandId: string;
}) {
  const copy = useChatCopy();
  if (notices.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5" data-testid="live-chat-notices">
      {notices.map((notice, index) => (
        <p
          className="grid grid-cols-[16px_minmax(0,1fr)] gap-2 rounded-lg bg-warning/10 px-2.5 py-2 text-[13px] text-foreground leading-snug"
          data-reconnect={notice.reconnect ?? ''}
          data-testid="live-chat-notice"
          // biome-ignore lint/suspicious/noArrayIndexKey: positional notices of one answer
          key={index}
          role="note"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 text-warning" />
          <span>
            {stripProseMarks(notice.text).replace(/`/g, '')}
            {notice.reconnect ? (
              <>
                {' '}
                <Link
                  className="inline-flex items-center gap-0.5 font-medium text-primary underline-offset-2 hover:underline"
                  data-testid="live-chat-reconnect"
                  href={`/open/integrations?brandId=${encodeURIComponent(brandId)}`}
                >
                  {copy.reconnect(chatPlatformLabel(notice.reconnect))}
                  <ArrowUpRight aria-hidden="true" className="size-3" />
                </Link>
              </>
            ) : null}
          </span>
        </p>
      ))}
    </div>
  );
}

export function ChatPosts({ posts, onAsk }: { posts: readonly ChatPost[]; onAsk?: AskFromChat }) {
  const copy = useChatCopy();
  const [asked, setAsked] = useState<ReadonlySet<number>>(new Set());
  if (posts.length === 0) return null;
  return (
    <ul
      aria-label={copy.postsLabel}
      className="flex flex-col gap-1.5"
      data-testid="live-chat-posts"
    >
      {posts.map((post, index) => {
        const platform = chatPlatformLabel(post.platform);
        const format = copy.postFormat[post.format];
        const done = asked.has(index);
        return (
          <li
            className="flex flex-col gap-1 rounded-lg border border-border bg-background px-2.5 py-2"
            data-format={post.format}
            data-platform={post.platform}
            data-testid="live-chat-post"
            // biome-ignore lint/suspicious/noArrayIndexKey: positional ideas of one answer
            key={index}
          >
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-muted-foreground">
              <span className="rounded-[5px] bg-success/10 px-1.5 py-px font-semibold text-[10.5px] text-success-ink uppercase tracking-wide">
                {format}
              </span>
              <span>{platform}</span>
              {post.when ? <span>· {post.when}</span> : null}
            </p>
            <p className="font-semibold text-[13.5px] text-foreground leading-snug">
              {stripProseMarks(post.hook).replace(/`/g, '')}
            </p>
            <div className="flex items-end justify-between gap-2">
              <p className="min-w-0 text-[12px] text-muted-foreground leading-snug">
                {post.why ? stripProseMarks(post.why).replace(/`/g, '') : null}
              </p>
              <button
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border px-2 font-medium text-[12px] text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60 max-sm:h-9"
                data-testid="live-chat-post-planner"
                disabled={done || !onAsk}
                onClick={() => {
                  setAsked((current) => new Set(current).add(index));
                  onAsk?.(copy.plannerAsk(post, platform, format));
                }}
                type="button"
              >
                {done ? (
                  <Check aria-hidden="true" className="size-3.5" />
                ) : (
                  <CalendarPlus aria-hidden="true" className="size-3.5" />
                )}
                {done ? copy.askedPlanner : copy.toPlanner}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
