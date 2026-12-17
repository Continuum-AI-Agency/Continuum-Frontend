'use client';

// The Sessions tab: every conversation that fed the canvas — Live's own chat (Jaina, whose paid and
// organic runtimes write under one id), the in-app agents, and Claude through the Continuum MCP —
// newest activity first, each session once. Opening one shows the modules it placed on Now
// (filtered from the same Now query, so they stay live), and lets the person carry on: a Jaina
// session continues in Live's chat or on Jaina's page, a Claude one continues in Claude.
//
// One Jaina (2026-12-20): a stored `organic` agent is a record of which runtime ran, shown as Jaina.
//
// Where it was saved (demo 2026-12-14): each row says which canvases the conversation's answers
// went to (Now, where a person's own questions sit in "Tus preguntas", or a saved board), and a
// conversation can be archived (the person's own Archivo, at the foot of the rail; nothing is
// deleted). Archived conversations leave this list.

import type { LiveAgent, LiveSession, LiveSessionCanvas } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import type { ComponentType } from 'react';
import {
  Archive,
  ArrowLeft,
  Bot,
  ChevronRight,
  LayoutGrid,
  MessagesSquare,
  Radio,
  Sparkles,
} from '@/components/icons';
import { SessionReplay } from '@/components/live/events/SessionReplay';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useToastContext } from '@/components/ui/ToastProvider';
import { Link } from '@/i18n/navigation';
import { useLiveCanvas, useLiveSessions } from '@/lib/live/api';
import { isArchiveUnavailable, useSetLiveSessionArchived } from '@/lib/live/archive';
import { relativeTime } from '@/lib/live/format';
import { scrollIntoScroller } from '@/lib/live/scrollInto';
import { cn } from '@/lib/utils';
import { type NavCopy, useNavCopy } from '../canvases/navCopy';
import { LiveCanvasView } from '../now/LiveCanvasView';
import { useLiveContext } from '../shell/LiveContext';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';

/** Who a session is shown as: both runtimes of the Live chat are Jaina. */
const SHOWN_AS: Record<LiveAgent, 'jaina' | 'mcp'> = {
  jaina: 'jaina',
  organic: 'jaina',
  mcp: 'mcp',
};

const SHOWN_ICON: Record<'jaina' | 'mcp', ComponentType<{ className?: string }>> = {
  jaina: Sparkles,
  mcp: Bot,
};

/** The names a session is shown with, each once (Jaina's two runtimes are one name). */
function shownAgentsOf(session: LiveSession): Array<'jaina' | 'mcp'> {
  return [...new Set(agentsOf(session).map((agent) => SHOWN_AS[agent]))];
}

const STATUS_VARIANT = { running: 'teal', idle: 'muted', done: 'secondary' } as const;

/** Every agent that answered in a session, in a stable order. */
export function agentsOf(session: LiveSession): LiveAgent[] {
  const held = new Set<LiveAgent>(session.agents ?? [session.agent]);
  return (['jaina', 'organic', 'mcp'] as const).filter((agent) => held.has(agent));
}

/**
 * One Live chat keeps Jaina and the Organic agent under ONE id, so a list may carry it twice (once
 * per agent). List it once: the newest activity, the first title and start, both agents.
 */
export function unifySessions(sessions: readonly LiveSession[]): LiveSession[] {
  const byId = new Map<string, LiveSession>();
  for (const next of sessions) {
    const prior = byId.get(next.id);
    if (!prior) {
      byId.set(next.id, next);
      continue;
    }
    const newer = next.lastActivityAt > prior.lastActivityAt ? next : prior;
    const first = next.startedAt < prior.startedAt ? next : prior;
    const agents = [...new Set([...agentsOf(prior), ...agentsOf(next)])];
    byId.set(next.id, {
      ...newer,
      title: first.title || newer.title,
      startedAt: first.startedAt,
      status: prior.status === 'running' || next.status === 'running' ? 'running' : newer.status,
      moduleCount: Math.max(prior.moduleCount, next.moduleCount),
      agents: agents.length > 0 ? agents : [newer.agent],
    });
  }
  return [...byId.values()];
}

function AgentIcons({ session, className }: { session: LiveSession; className?: string }) {
  const agents = shownAgentsOf(session);
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border border-border/70 bg-background text-muted-foreground',
        agents.length > 1 ? 'gap-0.5 px-1.5' : '',
        className,
      )}
      data-testid="live-session-agents"
      data-agents={agents.join(' ')}
    >
      {agents.map((agent) => {
        const Icon = SHOWN_ICON[agent];
        return <Icon key={agent} className="size-3.5" aria-hidden="true" />;
      })}
    </span>
  );
}

/** How a canvas a conversation wrote to is named: Now is where the person's own questions sit. */
export function savedInName(canvas: LiveSessionCanvas, copy: NavCopy): string {
  const name = canvas.kind === 'now' ? copy.savedInNowMine : canvas.name;
  return canvas.archived ? `${name} (${copy.archivedTag})` : name;
}

/** "Respuestas en Ahora · Tus preguntas, Pagos": where the conversation's answers went. */
export function SavedIn({ session, className }: { session: LiveSession; className?: string }) {
  const copy = useNavCopy();
  const canvases = session.canvases ?? [];
  if (canvases.length === 0) return null;
  return (
    <span
      className={cn('flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground', className)}
      data-testid="live-session-saved-in"
    >
      <span className="shrink-0">{copy.wroteTo}</span>
      {canvases.map((canvas) => {
        const Icon = canvas.kind === 'now' ? Radio : LayoutGrid;
        return (
          <span
            key={canvas.id}
            className="inline-flex min-w-0 items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-foreground/80"
            data-canvas-id={canvas.id}
          >
            <Icon className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{savedInName(canvas, copy)}</span>
          </span>
        );
      })}
    </span>
  );
}

function agentLabel(session: LiveSession, labelOf: (agent: 'jaina' | 'mcp') => string): string {
  return shownAgentsOf(session).map(labelOf).join(' + ');
}

export function SessionRow({
  session,
  onOpen,
}: {
  session: LiveSession;
  onOpen: (session: LiveSession) => void;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const when = relativeTime(session.lastActivityAt, locale);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(session)}
        className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-testid="live-session-row"
        data-session-id={session.id}
        data-agent={session.agent}
      >
        <AgentIcons session={session} className="h-8 min-w-8" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-medium text-foreground">
              {session.title || t('live_sessions_untitled')}
            </span>
            {session.status === 'running' ? (
              <Badge variant={STATUS_VARIANT.running} className="h-4 px-1.5 text-[10px]">
                {t('live_sessions_status_running')}
              </Badge>
            ) : null}
          </span>
          {session.preview ? (
            <span className="block truncate text-xs text-muted-foreground">{session.preview}</span>
          ) : null}
          <SavedIn session={session} className="mt-0.5" />
        </span>
        <span className="hidden shrink-0 flex-col items-end gap-0.5 text-[11px] text-muted-foreground tabular-nums sm:flex">
          <span>{agentLabel(session, (agent) => t(`live_origin_${agent}`))}</span>
          <span>{when}</span>
        </span>
        <span
          className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums"
          data-testid="live-session-module-count"
        >
          {t('live_sessions_modules', { count: session.moduleCount })}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
      </button>
    </li>
  );
}

export function SessionsList({
  sessions,
  onOpen,
}: {
  sessions: readonly LiveSession[];
  onOpen: (session: LiveSession) => void;
}) {
  const t = useTranslations('dashboard');
  const listed = sessions.filter((session) => !session.archivedAt);
  if (listed.length === 0) {
    return (
      <LiveEmpty
        className="py-16"
        data-testid="live-sessions-empty"
        icon={<MessagesSquare />}
        message={t('live_sessions_empty_body')}
        title={t('live_sessions_empty_title')}
      />
    );
  }
  const ordered = unifySessions(listed).sort((a, b) =>
    a.lastActivityAt < b.lastActivityAt ? 1 : -1,
  );
  return (
    <ul
      className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card"
      data-testid="live-sessions"
    >
      {ordered.map((session) => (
        <SessionRow key={session.id} session={session} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function SessionActions({
  session,
  onContinue,
}: {
  session: LiveSession;
  onContinue: (session: LiveSession) => void;
}) {
  const t = useTranslations('dashboard');
  const agents = agentsOf(session);
  const archive = <ArchiveSessionButton session={session} />;
  if (agents.includes('jaina') || agents.includes('organic')) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {archive}
        <Button size="sm" onClick={() => onContinue(session)} data-testid="live-session-continue">
          <MessagesSquare className="size-3.5" />
          {t('live_sessions_continue')}
        </Button>
        {/* Live's chat draws no organic card (a post, a plan): Jaina's page shows the whole thread. */}
        {agents.includes('organic') ? (
          <Link
            href={`/jaina?sessionId=${encodeURIComponent(session.id)}`}
            className={buttonVariants({ size: 'sm', variant: 'ghost' })}
            data-testid="live-session-open-jaina"
          >
            <Sparkles className="size-3.5" />
            {t('live_sessions_open_jaina')}
          </Link>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {archive}
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Bot className="size-3.5" />
        {t('live_sessions_in_claude')}
      </span>
    </div>
  );
}

/** Moves the conversation to the person's Archivo (or back); nothing of it is deleted. */
function ArchiveSessionButton({ session }: { session: LiveSession }) {
  const copy = useNavCopy();
  const toast = useToastContext();
  const { brandId } = useLiveContext();
  const archive = useSetLiveSessionArchived(brandId);
  const archived = !!session.archivedAt;
  const name = session.title || session.preview || copy.archiveConversations;
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={archive.isPending}
      onClick={() =>
        archive.mutate(
          { sessionId: session.id, archived: !archived },
          {
            onSuccess: () =>
              toast?.show({ title: archived ? copy.restored(name) : copy.archived(name) }),
            onError: (error) =>
              toast?.show({
                title: isArchiveUnavailable(error) ? copy.archiveUnavailable : copy.archiveFailed,
                variant: 'error',
              }),
          },
        )
      }
      data-testid="live-session-archive"
    >
      <Archive className="size-3.5" />
      {archived ? copy.restore : copy.archiveConversation}
    </Button>
  );
}

/** One session, opened: its header and the modules it placed on Now. */
/** F13: a replay step that names a module brings that module into view on the session canvas. */
function scrollToModule(sessionId: string, moduleId: string): void {
  const detail = document.querySelector(
    `[data-testid="live-session-detail"][data-session-id="${CSS.escape(sessionId)}"]`,
  );
  const node = detail?.querySelector(`[data-module-id="${CSS.escape(moduleId)}"]`);
  if (node) scrollIntoScroller(node, { block: 'center' });
}

export function SessionDetail({
  session,
  onBack,
  onContinue,
}: {
  session: LiveSession;
  onBack: () => void;
  onContinue: (session: LiveSession) => void;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const { brandId } = useLiveContext();
  const now = useLiveCanvas(brandId, null);
  // A unified session's modules come from both of its agents: match on the session id alone.
  const modules = (now.data?.modules ?? []).filter(
    (module) => module.sessionRef?.sessionId === session.id,
  );

  return (
    <div
      className="flex flex-col gap-4"
      data-testid="live-session-detail"
      data-session-id={session.id}
    >
      <div className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
          <ArrowLeft className="size-3.5" />
          {t('live_sessions_back')}
        </Button>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <AgentIcons session={session} className="mt-0.5 h-9 min-w-9" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              {session.title || t('live_sessions_untitled')}
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {agentLabel(session, (agent) => t(`live_origin_${agent}`))} ·{' '}
              {t(`live_sessions_status_${session.status}`)} ·{' '}
              {relativeTime(session.lastActivityAt, locale)} ·{' '}
              {t('live_sessions_modules', { count: session.moduleCount })}
            </p>
            {session.preview ? (
              <p className="mt-1 line-clamp-2 max-w-2xl text-sm text-muted-foreground">
                {session.preview}
              </p>
            ) : null}
            <SavedIn session={session} className="mt-1.5 flex-wrap" />
          </div>
        </div>
        <SessionActions session={session} onContinue={onContinue} />
      </div>
      {session.moduleCount > 0 ? (
        <SessionReplay
          brandId={brandId}
          sessionId={session.id}
          onOpenModule={(moduleId) => scrollToModule(session.id, moduleId)}
        />
      ) : null}
      {now.isPending ? (
        <LiveLoading>
          <LiveShimmer className="h-48" />
        </LiveLoading>
      ) : (
        <LiveCanvasView
          modules={modules}
          order={now.data?.canvas.moduleIds}
          emptyTitle={t('live_sessions_no_modules')}
          emptyBody={session.preview || undefined}
        />
      )}
    </div>
  );
}

type SessionsPanelProps = {
  openSessionId: string | null;
  onOpenSession: (session: LiveSession | null) => void;
  /** Carries a Jaina or Organic session on in Live's chat. */
  onContinue: (session: LiveSession) => void;
};

export function SessionsPanel({ openSessionId, onOpenSession, onContinue }: SessionsPanelProps) {
  const t = useTranslations('dashboard');
  const { brandId } = useLiveContext();
  const sessions = useLiveSessions(brandId);

  if (sessions.isPending) {
    return (
      <LiveLoading className="gap-2" data-testid="live-sessions-skeleton">
        {[0, 1, 2, 3].map((row) => (
          <LiveShimmer key={row} className="h-14" />
        ))}
      </LiveLoading>
    );
  }
  if (sessions.isError) {
    return (
      <LiveError
        onRetry={() => void sessions.refetch()}
        reason={t('live_sessions_error')}
        retryLabel={t('live_now_retry')}
      />
    );
  }
  const open = openSessionId
    ? unifySessions(sessions.data).find((session) => session.id === openSessionId)
    : undefined;
  if (open) {
    return (
      <SessionDetail session={open} onBack={() => onOpenSession(null)} onContinue={onContinue} />
    );
  }
  return (
    <div className={cn('flex flex-col gap-3')}>
      <SessionsList sessions={sessions.data} onOpen={onOpenSession} />
    </div>
  );
}
