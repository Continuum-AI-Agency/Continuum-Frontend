'use client';

// The live-listening feed (F36): what is said about the brand and its competitors, newest first,
// each item coloured by the sentiment the classifier stored (an item nobody scored says so, it is
// never drawn as neutral). An item that came from the brand's Instagram inbox can be answered: the
// reply is PROPOSED (it files an Action in the inbox and sends nothing). Every label and figure
// arrives from the Backend (`LiveListeningFeedResponse`); the colours are tokens, and the words
// carry the meaning as well.

import { ExternalLink, MessageSquareReply } from 'lucide-react';
import { useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api/errors';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { cn } from '@/lib/utils';
import { type ListeningFilters, useListeningFeed, useProposeReply } from './api';
import {
  LIVE_LISTENING_MAX_REPLY_CHARS,
  type LiveListeningFeedResponse,
  type LiveListeningItem,
  type LiveListeningScope,
} from './contract';
import { type ListeningLocale, useListeningCopy, useListeningLocale } from './copy';

type Sentiment = 'positive' | 'neutral' | 'negative';
const SENTIMENTS: readonly Sentiment[] = ['positive', 'neutral', 'negative'];
const SCOPES: readonly LiveListeningScope[] = ['brand', 'competitor', 'custom'];

/** The stripe, and the badge variant, of each sentiment; an unscored item gets neither colour. */
const SENTIMENT_STYLE: Record<
  Sentiment | 'unscored',
  { stripe: string; badge: 'success' | 'destructive' | 'muted' }
> = {
  positive: { stripe: 'border-l-success', badge: 'success' },
  neutral: { stripe: 'border-l-muted-foreground/40', badge: 'muted' },
  negative: { stripe: 'border-l-destructive', badge: 'destructive' },
  unscored: { stripe: 'border-l-transparent border-dashed', badge: 'muted' },
};

const isWebUrl = (url: string | null): url is string => !!url && /^https?:\/\//i.test(url);

function ReplyBox({
  brandId,
  item,
  onClose,
}: {
  brandId: string;
  item: LiveListeningItem & { reply: NonNullable<LiveListeningItem['reply']> };
  onClose: () => void;
}) {
  const copy = useListeningCopy();
  const locale = useListeningLocale();
  const propose = useProposeReply(brandId, locale);
  const [message, setMessage] = useState('');
  const fieldId = useId();

  if (propose.isSuccess) {
    return (
      <div
        className="rounded-md border border-border bg-muted/40 p-3 text-sm"
        data-testid="reply-proposed"
        role="status"
      >
        <p className="font-medium">{copy.proposed}</p>
        <p className="text-muted-foreground text-xs">{copy.proposedBody}</p>
      </div>
    );
  }
  const error = propose.error;
  return (
    <form
      className="flex flex-col gap-2"
      data-testid="reply-form"
      onSubmit={(event) => {
        event.preventDefault();
        propose.mutate({ inboxId: item.reply.inboxId, kind: item.reply.kind, message });
      }}
    >
      <label className="font-medium text-xs" htmlFor={fieldId}>
        {copy.replyLabel}
      </label>
      <Textarea
        id={fieldId}
        maxLength={LIVE_LISTENING_MAX_REPLY_CHARS}
        onChange={(event) => setMessage(event.target.value)}
        placeholder={copy.replyPlaceholder}
        rows={3}
        value={message}
      />
      <p className="text-muted-foreground text-xs">{copy.replyHint}</p>
      {error ? (
        <p className="text-destructive text-xs" role="alert">
          {error instanceof ApiError ? error.message : copy.replyFailed}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button disabled={propose.isPending || message.trim().length === 0} size="sm" type="submit">
          {propose.isPending ? copy.proposing : copy.propose}
        </Button>
        <Button onClick={onClose} size="sm" type="button" variant="ghost">
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

export function ListeningItemCard({
  brandId,
  item,
  locale,
  now,
}: {
  brandId: string;
  item: LiveListeningItem;
  locale: ListeningLocale;
  now: number;
}) {
  const copy = useListeningCopy();
  const [replying, setReplying] = useState(false);
  const style = SENTIMENT_STYLE[item.sentiment ?? 'unscored'];
  const sentimentLabel = item.sentiment ? copy[item.sentiment] : copy.unscored;
  const scopeLabel =
    item.scope === 'brand'
      ? copy.scopeBrand
      : item.scope === 'competitor'
        ? copy.scopeCompetitor
        : copy.scopeCustom;
  const body = item.text ?? item.title;
  const reply = item.reply;
  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-md border border-l-4 bg-card p-3',
        style.stripe,
      )}
      data-scope={item.scope}
      data-sentiment={item.sentiment ?? 'unscored'}
      data-testid="listening-item"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <Badge variant={style.badge}>{sentimentLabel}</Badge>
        <span className="font-medium">{item.author ?? copy.someone}</span>
        <span className="text-muted-foreground">
          {copy.platforms[item.platform] ?? item.platform}
          {' · '}
          {scopeLabel}
          {item.keyword && item.scope !== 'brand' ? ` · ${item.keyword}` : ''}
        </span>
        {item.at ? (
          <time className="ml-auto shrink-0 text-muted-foreground tabular-nums" dateTime={item.at}>
            {formatRelativeTime(item.at, now, locale)}
          </time>
        ) : null}
      </div>
      {body ? <p className="line-clamp-4 break-words text-sm leading-snug">{body}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        {isWebUrl(item.url) ? (
          <a
            className="inline-flex items-center gap-1 text-muted-foreground text-xs underline-offset-2 hover:underline"
            href={item.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            <ExternalLink aria-hidden="true" className="size-3" />
            {copy.open}
          </a>
        ) : null}
        {reply && !replying ? (
          <Button onClick={() => setReplying(true)} size="sm" variant="outline">
            <MessageSquareReply aria-hidden="true" className="size-3.5" />
            {copy.reply}
          </Button>
        ) : null}
      </div>
      {reply && replying ? (
        <ReplyBox brandId={brandId} item={{ ...item, reply }} onClose={() => setReplying(false)} />
      ) : null}
    </li>
  );
}

function SentimentFilter({
  feed,
  filters,
  onFilters,
}: {
  feed: LiveListeningFeedResponse;
  filters: ListeningFilters;
  onFilters: (next: ListeningFilters) => void;
}) {
  const copy = useListeningCopy();
  const total =
    feed.counts.positive + feed.counts.neutral + feed.counts.negative + feed.counts.unscored;
  const chip = (value: Sentiment | undefined, label: string, count: number) => {
    const active = filters.sentiment === value;
    return (
      <Button
        aria-pressed={active}
        data-testid={`filter-${value ?? 'all'}`}
        key={value ?? 'all'}
        onClick={() => onFilters({ ...filters, sentiment: value })}
        size="sm"
        variant={active ? 'default' : 'outline'}
      >
        {label}
        <span className="tabular-nums opacity-70">{count}</span>
      </Button>
    );
  };
  return (
    <fieldset
      aria-label={copy.sentimentFilter}
      className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0"
    >
      {chip(undefined, copy.all, total)}
      {SENTIMENTS.map((value) => chip(value, copy[value], feed.counts[value]))}
    </fieldset>
  );
}

function ScopeFilter({
  filters,
  onFilters,
}: {
  filters: ListeningFilters;
  onFilters: (next: ListeningFilters) => void;
}) {
  const copy = useListeningCopy();
  const label = (scope: LiveListeningScope | undefined) =>
    scope === 'brand'
      ? copy.scopeBrand
      : scope === 'competitor'
        ? copy.scopeCompetitor
        : scope === 'custom'
          ? copy.scopeCustom
          : copy.scopeAll;
  return (
    <fieldset
      aria-label={copy.scopeFilter}
      className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0"
    >
      {[undefined, ...SCOPES].map((scope) => (
        <Button
          aria-pressed={filters.scope === scope}
          data-testid={`scope-${scope ?? 'all'}`}
          key={scope ?? 'all'}
          onClick={() => onFilters({ ...filters, scope })}
          size="sm"
          variant={filters.scope === scope ? 'secondary' : 'ghost'}
        >
          {label(scope)}
        </Button>
      ))}
    </fieldset>
  );
}

function SourceNotes({ feed }: { feed: LiveListeningFeedResponse }) {
  const copy = useListeningCopy();
  const notes = feed.sources.filter((source) => source.status !== 'ok');
  if (notes.length === 0) return null;
  return (
    <ul
      className="flex flex-col gap-1 text-muted-foreground text-xs"
      data-testid="listening-sources"
    >
      {notes.map((source) => (
        <li data-source={source.origin} data-status={source.status} key={source.origin}>
          <span className="font-medium">
            {source.origin === 'listening' ? copy.sourceListening : copy.sourceInbox}
          </span>
          {' · '}
          {source.status === 'unavailable' ? copy.sourceUnavailable : copy.sourceEmpty}
          {source.reason ? ` — ${source.reason}` : ''}
        </li>
      ))}
    </ul>
  );
}

export function ListeningFeedView({
  brandId,
  feed,
  filters,
  onFilters,
  now = Date.now(),
}: {
  brandId: string;
  feed: LiveListeningFeedResponse;
  filters: ListeningFilters;
  onFilters: (next: ListeningFilters) => void;
  now?: number;
}) {
  const copy = useListeningCopy();
  const locale = useListeningLocale();
  const filtered = Boolean(filters.sentiment || filters.scope);
  const nothingAtAll =
    !filtered &&
    feed.items.length === 0 &&
    Object.values(feed.counts).every((count) => count === 0);
  return (
    <div className="flex flex-col gap-3" data-testid="listening-feed">
      <div className="flex flex-col gap-2">
        <SentimentFilter feed={feed} filters={filters} onFilters={onFilters} />
        <ScopeFilter filters={filters} onFilters={onFilters} />
      </div>
      <SourceNotes feed={feed} />
      {feed.items.length === 0 ? (
        <div
          className="flex flex-col items-center gap-2 py-8 text-center"
          data-testid="listening-empty"
        >
          <p className="font-medium text-sm">
            {nothingAtAll ? copy.emptyTitle : copy.noMatchTitle}
          </p>
          <p className="text-muted-foreground text-xs">
            {nothingAtAll ? copy.emptyBody : copy.noMatchBody}
          </p>
          {filtered ? (
            <Button onClick={() => onFilters({})} size="sm" variant="outline">
              {copy.clearFilters}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <p className="text-muted-foreground text-xs" data-testid="listening-showing">
            {copy.showing(feed.items.length, feed.matching)}
          </p>
          <ol className="flex flex-col gap-2">
            {feed.items.map((item) => (
              <ListeningItemCard
                brandId={brandId}
                item={item}
                key={item.id}
                locale={locale}
                now={now}
              />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

export function ListeningFeed({ brandId, enabled = true }: { brandId: string; enabled?: boolean }) {
  const copy = useListeningCopy();
  const locale = useListeningLocale();
  const [filters, setFilters] = useState<ListeningFilters>({});
  const feed = useListeningFeed(brandId, filters, locale, enabled);

  if (feed.isError) {
    const notEnabled = feed.error instanceof ApiError && feed.error.status === 403;
    return (
      <div
        className="flex flex-col items-center gap-3 py-8 text-center"
        data-testid="listening-error"
      >
        <p className="text-muted-foreground text-sm">
          {notEnabled ? copy.notEnabled : copy.failed}
        </p>
        {notEnabled ? null : (
          <Button onClick={() => feed.refetch()} size="sm" variant="outline">
            {copy.retry}
          </Button>
        )}
      </div>
    );
  }
  if (!feed.data) {
    return (
      <div
        aria-busy="true"
        aria-label={copy.loading}
        className="flex flex-col gap-3"
        data-testid="listening-loading"
        role="status"
      >
        <Skeleton className="h-8 w-full" />
        {[0, 1, 2].map((slot) => (
          <Skeleton className="h-20 w-full" key={slot} />
        ))}
      </div>
    );
  }
  return (
    <ListeningFeedView
      brandId={brandId}
      feed={feed.data}
      filters={filters}
      onFilters={setFilters}
    />
  );
}
