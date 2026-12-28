'use client';

import type { AgentSessionListFilters } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { memo, useCallback, useMemo, useState } from 'react';
import { AgentInitiatorPill } from '@/components/chat/AgentInitiatorPill';
import { ChatHistoryFilterBar } from '@/components/chat/ChatHistoryFilterBar';
import {
  CollapseConversationsButton,
  CollapsedConversationsRail,
} from '@/components/chat/collapsibleConversations';
import { SessionSearchFailureNotice } from '@/components/chat/SessionSearchFailureNotice';
import { SessionTagEditor } from '@/components/chat/SessionTagEditor';
import { useSessionSearch } from '@/components/chat/useSessionSearch';
import { Archive, Plus, Spinner } from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { UiLocale } from '@/i18n/config';
import { collectSessionTags } from '@/lib/agents/session-filters';
import type { OrganicSession } from '@/lib/organic/agent-sessions';
import { cn } from '@/lib/utils';
import { ArchivedConversations } from './ArchivedConversations';
import { presentSessionTitles } from './sessionTitles';
import type { ArchivedSessions } from './useOrganicSessions';

type OrganicSessionSidebarProps = {
  sessions: OrganicSession[];
  activeSessionId: string | null;
  isLoading: boolean;
  isInteractionDisabled: boolean;
  /** Sessions whose run is still generating — rendered with a "Working" marker. */
  streamingSessionIds?: ReadonlySet<string>;
  isCollapsed?: boolean;
  onToggleCollapsed?: () => void;
  onNewSession: () => void;
  onSelectSession: (sessionId: string) => void;
  archived: ArchivedSessions;
  onLoadArchived: () => void;
  onArchiveSession: (session: OrganicSession) => void;
  onRestoreSession: (session: OrganicSession) => void;
  /** Erases an archived conversation for good. */
  onDeleteSession: (sessionId: string) => void;
  /**
   * Server-side chat-history search. Filtering must run in Postgres (trgm over
   * title+preview, tag containment) rather than over the page this sidebar
   * holds, so an old conversation is findable at all.
   */
  onSearchSessions?: (filters: AgentSessionListFilters) => Promise<OrganicSession[]>;
  /** Persists a session's tags; returns the tags as stored. */
  onUpdateSessionTags?: (sessionId: string, tags: string[]) => Promise<string[]>;
};

const AGENT_OPTIONS = [
  { value: 'jaina', label: 'Jaina' },
  { value: 'canvas', label: 'AI Studio' },
];

const SIDEBAR_BASE_CLASS =
  '@container/agent-sidebar flex w-full shrink-0 flex-col border-b border-border/60 bg-background/60 backdrop-blur max-h-[clamp(3rem,100%_-_20rem,32%)] overflow-y-auto @min-[42rem]/organic-chat:max-h-none @min-[42rem]/organic-chat:border-b-0 @min-[42rem]/organic-chat:border-r';

function formatSessionTime(value: string | null, locale: UiLocale, empty: string): string {
  if (!value) return empty;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return empty;
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

/** Memoized: the panel around it renders on every streamed paint, and none of that is the list's. */
export const OrganicSessionSidebar = memo(function OrganicSessionSidebar({
  sessions,
  activeSessionId,
  isLoading,
  isInteractionDisabled,
  streamingSessionIds,
  isCollapsed = false,
  onToggleCollapsed,
  onNewSession,
  onSelectSession,
  archived,
  onLoadArchived,
  onArchiveSession,
  onRestoreSession,
  onDeleteSession,
  onSearchSessions,
  onUpdateSessionTags,
}: OrganicSessionSidebarProps) {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const [tagOverrides, setTagOverrides] = useState<Record<string, string[]>>({});

  const noSearch = useCallback(async () => [] as OrganicSession[], []);
  const search = useSessionSearch<OrganicSession>({
    isEnabled: Boolean(onSearchSessions),
    fetchSessions: onSearchSessions ?? noSearch,
  });

  // While a facet is set the server owns the list; otherwise the parent's live
  // list (with streaming markers) keeps rendering.
  // A result archived from here leaves the results too.
  const visibleSessions = useMemo(() => {
    if (!search.isActive) return sessions;
    const away = new Set(archived.sessions.map((session) => session.sessionId));
    return search.results.filter((session) => !away.has(session.sessionId));
  }, [search.isActive, search.results, sessions, archived.sessions]);
  const sessionTitles = useMemo(
    () => presentSessionTitles(visibleSessions, uiText('new_conversation_396c946')),
    [visibleSessions, uiText],
  );
  const availableTags = useMemo(() => collectSessionTags(sessions), [sessions]);

  const tagsFor = (session: OrganicSession): string[] =>
    tagOverrides[session.sessionId] ?? session.tags ?? [];

  const handleUpdateTags = async (sessionId: string, tags: string[]) => {
    if (!onUpdateSessionTags) return;
    const stored = await onUpdateSessionTags(sessionId, tags);
    setTagOverrides((current) => ({ ...current, [sessionId]: stored }));
  };

  if (isCollapsed && onToggleCollapsed) {
    return (
      <aside
        className={cn(
          SIDEBAR_BASE_CLASS,
          '@min-[42rem]/organic-chat:w-14 @max-[42rem]/organic-chat:[&>div]:flex-row',
        )}
      >
        <CollapsedConversationsRail
          onExpand={onToggleCollapsed}
          onNewSession={onNewSession}
          isInteractionDisabled={isInteractionDisabled}
        />
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        SIDEBAR_BASE_CLASS,
        '@min-[42rem]/organic-chat:w-[var(--shell-secondary-w)] @min-[42rem]/organic-chat:max-w-[22rem]',
      )}
    >
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
        <div className="flex items-center gap-1">
          {onToggleCollapsed ? <CollapseConversationsButton onToggle={onToggleCollapsed} /> : null}
          <span className="px-2 text-xs font-medium">{uiText('chats_ef5b404')}</span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={onNewSession}
          disabled={isInteractionDisabled}
          className="h-6 gap-1 px-2 text-xs"
        >
          <Plus className="size-3" />
          {uiText('new_18fdd54')}
        </Button>
      </div>

      {onSearchSessions ? (
        <ChatHistoryFilterBar
          filters={search.filters}
          onFiltersChange={search.setFilters}
          availableTags={availableTags}
          agentOptions={AGENT_OPTIONS}
          isSearching={search.isSearching}
        />
      ) : null}
      <ScrollArea className="shrink-0 @min-[42rem]/organic-chat:min-h-0 @min-[42rem]/organic-chat:flex-1">
        <div className="flex flex-col gap-2 p-2">
          {isLoading && visibleSessions.length === 0 && !search.isActive ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              {uiText('loading_conversations_1eec1df')}
            </p>
          ) : null}

          {search.isActive && !search.isSearching && search.failure ? (
            <SessionSearchFailureNotice failure={search.failure} onRetry={search.retry} />
          ) : null}

          {search.isActive &&
          !search.isSearching &&
          !search.failure &&
          visibleSessions.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              {uiText('no_conversations_match_these_filters_80b056d')}
            </p>
          ) : null}

          {!isLoading && !search.isActive && sessions.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              {uiText('start_a_chat_to_create_your_first_conversatio_d32940c')}
            </p>
          ) : null}

          {visibleSessions.map((session) => {
            const isActive = session.sessionId === activeSessionId;
            const isWorking = streamingSessionIds?.has(session.sessionId) ?? false;
            return (
              <div
                key={session.sessionId}
                className={cn(
                  'group/session relative flex min-w-0 flex-col rounded-md border transition-colors',
                  isActive
                    ? 'border-primary/70 bg-primary/10'
                    : 'border-border/60 bg-background/40 hover:border-border hover:bg-background/70',
                  isInteractionDisabled && 'opacity-60',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectSession(session.sessionId)}
                  disabled={isInteractionDisabled || isActive}
                  className={cn(
                    'flex w-full flex-col items-start gap-1 px-3 py-2 pr-8 text-left',
                    isInteractionDisabled
                      ? 'cursor-not-allowed'
                      : isActive
                        ? 'cursor-default'
                        : 'cursor-pointer',
                  )}
                >
                  <span className="line-clamp-2 w-full text-xs font-medium text-foreground">
                    {sessionTitles.get(session.sessionId) ?? uiText('new_conversation_396c946')}
                  </span>
                  <div className="flex w-full flex-wrap items-center gap-1">
                    <AgentInitiatorPill
                      initiator={session.initiator}
                      initiatorAgent={session.initiatorAgent}
                    />
                    {tagsFor(session).map((tag) => (
                      <Pill key={tag} variant="outline" className="text-muted-foreground">
                        #{tag}
                      </Pill>
                    ))}
                  </div>
                  {/* Live status: swapped in place while a run streams, so kept untranslated. */}
                  <div className="flex w-full items-center justify-between gap-2" translate="no">
                    {isWorking ? (
                      <span className="inline-flex items-center gap-1 text-2xs uppercase tracking-wide text-primary">
                        <Spinner className="size-3 animate-spin" />
                        {uiText('working_a92f044')}
                      </span>
                    ) : (
                      <span className="text-2xs uppercase tracking-wide text-muted-foreground">
                        {uiText('sessionMessageRole', {
                          role: session.lastMessageRole ?? 'session',
                        })}
                      </span>
                    )}
                    <span className="text-2xs text-muted-foreground">
                      {formatSessionTime(
                        session.lastMessageAt ?? session.createdAt,
                        uiLocale,
                        uiText('sessionNoActivity'),
                      )}
                    </span>
                  </div>
                </button>
                <div
                  className={cn(
                    'absolute right-1 top-1 flex items-center gap-0.5',
                    isActive
                      ? 'opacity-100'
                      : 'opacity-0 group-focus-within/session:opacity-100 group-hover/session:opacity-100',
                  )}
                >
                  {onUpdateSessionTags ? (
                    <SessionTagEditor
                      sessionId={session.sessionId}
                      tags={tagsFor(session)}
                      disabled={isInteractionDisabled}
                      onChange={handleUpdateTags}
                    />
                  ) : null}
                  <button
                    type="button"
                    aria-label={uiText('archiveConversation')}
                    title={uiText('archiveConversation')}
                    onClick={() => onArchiveSession(session)}
                    disabled={isInteractionDisabled}
                    className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:opacity-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Archive className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {search.isActive ? null : (
            <ArchivedConversations
              archived={archived}
              activeSessionId={activeSessionId}
              streamingSessionIds={streamingSessionIds}
              onOpen={onLoadArchived}
              onSelectSession={onSelectSession}
              onRestoreSession={onRestoreSession}
              onDeleteSession={onDeleteSession}
            />
          )}
        </div>
      </ScrollArea>
    </aside>
  );
});
