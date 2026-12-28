'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ArchiveRestore, ChevronRight, Trash2 } from '@/components/icons';
import { AgentButton } from '@/components/shared/agent-cards/agentCardKit';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { OrganicSession } from '@/lib/organic/agent-sessions';
import { cn } from '@/lib/utils';
import { presentSessionTitles } from './sessionTitles';
import type { ArchivedSessions } from './useOrganicSessions';

const ROW_ACTION =
  'inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-40';

/** Conversations a person put away: still readable, one click from coming back. */
export function ArchivedConversations({
  archived,
  activeSessionId,
  streamingSessionIds,
  onOpen,
  onSelectSession,
  onRestoreSession,
  onDeleteSession,
}: {
  archived: ArchivedSessions;
  activeSessionId: string | null;
  streamingSessionIds?: ReadonlySet<string>;
  /** The section was opened: load it. */
  onOpen: () => void;
  onSelectSession: (sessionId: string) => void;
  onRestoreSession: (session: OrganicSession) => void;
  onDeleteSession: (sessionId: string) => void;
}) {
  const uiText = useTranslations('organic');
  const [open, setOpen] = useState(false);
  const untitled = uiText('new_conversation_396c946');
  const titles = presentSessionTitles(archived.sessions, untitled);

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen();
      }}
    >
      <CollapsibleTrigger className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ChevronRight className={cn('size-3 transition-transform', open && 'rotate-90')} />
        {uiText('archivedConversations')}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-1">
        {archived.sessions.map((session) => {
          const { sessionId } = session;
          const title = titles.get(sessionId) ?? untitled;
          const isActive = sessionId === activeSessionId;
          return (
            <div
              key={sessionId}
              className={cn(
                'flex min-w-0 items-center gap-0.5 rounded-md border pr-1',
                isActive
                  ? 'border-primary/70 bg-primary/10'
                  : 'border-transparent hover:bg-muted/50',
              )}
            >
              <button
                type="button"
                onClick={() => onSelectSession(sessionId)}
                disabled={isActive}
                className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-xs text-muted-foreground enabled:hover:text-foreground"
              >
                {title}
              </button>
              <button
                type="button"
                aria-label={uiText('restoreConversation', { title })}
                title={uiText('restoreConversation', { title })}
                onClick={() => onRestoreSession(session)}
                className={cn(ROW_ACTION, 'hover:bg-muted hover:text-foreground')}
              >
                <ArchiveRestore className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={uiText('deleteConversationForever', { title })}
                title={uiText('deleteConversationForever', { title })}
                // Its run is still writing to the rows this would erase.
                disabled={streamingSessionIds?.has(sessionId)}
                onClick={() => onDeleteSession(sessionId)}
                className={cn(ROW_ACTION, 'hover:bg-destructive/10 hover:text-destructive')}
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          );
        })}
        {archived.status === 'failed' ? (
          <div className="flex items-center justify-between gap-2 px-2 text-xs text-muted-foreground">
            {uiText('archivedLoadFailed')}
            <AgentButton variant="ghost" onClick={onOpen}>
              {uiText('retry_942087c')}
            </AgentButton>
          </div>
        ) : archived.sessions.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {archived.status === 'ready'
              ? uiText('archivedEmpty')
              : uiText('loading_conversations_1eec1df')}
          </p>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
