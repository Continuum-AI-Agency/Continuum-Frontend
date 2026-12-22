'use client';

// <LiveChat/> — Live's one chat box (F01). The person types; the Backend router (POST
// /api/live/route, deterministic, no model) says who answers — paid questions to Jaina, organic
// ones to the Organic agent — and the turn streams through that agent's OWN client, the same ones
// the Jaina and Organic pages use (useJainaChat over Jaina's AI SDK stream; useOrganicAgentStream
// over the Organic NDJSON run). There is no third transport.
//
// One Live session = one id. Both agents keep their conversation under it, so the Sessions list
// and the session's modules key on the one id. Each turn shows a small chip with the agent that
// answered; the chip explains why and switches the question to the other agent in one click. When
// the router cannot tell and nothing came before, the turn waits on two chips instead of guessing.
//
// It also listens to "point and ask" (LIVE_ASK_EVENT: a selected module element and the question
// about it) and to the Recipe's change/undo lines (LIVE_RECIPE_CHAT_EVENT).
//
// V3.1: the chat is the demo's drawer beside the canvas (the shell owns whether it is open and
// toggles it from the header's "Chat"): the conversation on top, the composer at the bottom. Any
// question handed in opens it. With nothing said yet it shows `emptyState` (the shell's brief).
// "Empezar de cero" starts a new session id and asks the shell to clear the canvas too.

import {
  type ChatAction,
  describeLiveSelection,
  type LiveCanvasReceipt,
  type LiveChatReference,
  type LiveModule,
  type LiveNowResponse,
  type LiveRoutedAgent,
  type LiveRouteResponse,
  type LiveSelection,
  liveModuleLayerOf,
  splitChatAnswer,
  stripChatActions,
} from '@continuum/contracts';
import { ArrowUpRight, RotateCcw, Send, Sparkles, Sprout, X } from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { MentionifiedText } from '@/components/chat/mentionified-text';
import { type ChatScope, isSameChatScope } from '@/components/chat/sessionScope';
import { askApi } from '@/components/live/ask/api';
import { askScopeLines } from '@/components/live/ask/prompt';
import { initialPanelState, panelReducer } from '@/components/organic/agent/useOrganicAgentReducer';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { useHydrated } from '@/hooks/useHydrated';
import { useJainaChat } from '@/hooks/useJainaChat';
import { useOrganicAgentStream } from '@/hooks/useOrganicAgentStream';
import { Link } from '@/i18n/navigation';
import { jainaSessionHref } from '@/lib/jaina/deepLink';
import { isLiveNotEnabled } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useNavCopy } from '../canvases/navCopy';
import { lazyPart } from '../now/lazyPart';
import { PushToTalkButton } from '../voice/PushToTalkButton';
import { routeApi } from './api';
import { ChatAnswer } from './ChatAnswer';
import { ChatGuide } from './ChatGuide';
import type { AskFromChat } from './ChatLines';
import {
  DropOverlay,
  ReferenceChips,
  referencesWire,
  referenceWords,
  TurnReferences,
  useChatReferences,
} from './ChatReferences';
import { type ChatLocale, say, useChatCopy, useChatLocale } from './copy';
import { useLiveChatEvents } from './events';
import { FullAnswerSheet } from './FullAnswer';
import { flashModuleWhenThere, JainaBuilding, JainaReceipt, onPhone } from './JainaReceipt';
import { PointedFigure } from './PointedFigure';
import { fetchChatHistory, organicMessagesOf, turnsOfHistory } from './restore';
import { shortAnswer } from './shortAnswer';
import { TurnSteps } from './TurnSteps';
import {
  type ChatLine,
  type ChatTurn,
  jainaAnswer,
  jainaTurnCount,
  lastAgentOf,
  organicAnswer,
  organicTurnCount,
  type TurnAnswer,
  turnModuleIds,
} from './transcript';
import { useTurnResume, useTurnResumeController } from './turnResume';

/** The Ejecutar card (an answer that proposed a plan), a chunk loaded when one arrives. */
const ExecutionPlanCardPart = lazyPart('ExecutionPlanCard', () =>
  import('../execute/ExecutionPlanCard').then((loaded) => loaded.ExecutionPlanCard),
);

export type LiveChatProps = {
  brandId: string;
  brandName: string;
  userId: string | null;
  /** The ad account Jaina answers about; without one a paid turn says so instead of sending. */
  adAccountId: string | null;
  /** Continue an existing Live session (its agents keep their own history server-side). */
  sessionId?: string | null;
  /** A question handed in by the shell (a module's ask action, a suggested question). */
  prompt?: { id: string; text: string } | null;
  onPromptConsumed?: () => void;
  /** The unified session id, whenever it starts or changes (the shell keeps it in the URL). */
  onSessionChange?: (sessionId: string) => void;
  /** The drawer the chat lives in: a question asks the shell to open it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Drawn while nothing has been said yet (the shell's "since your last visit" and questions). */
  emptyState?: ReactNode;
  /**
   * "Empezar de cero" clears the conversation here; the shell clears the canvas being viewed
   * (its unpinned, unlocked modules) through this.
   */
  onStartFresh?: () => void;
  /**
   * The canvas on screen (null is Now) and whether it is locked. An answer lands on it; a locked
   * one sends the answer to Now, and the chat says so.
   */
  viewed?: { canvasId: string | null; locked: boolean };
  /**
   * A canvas of the brand as the page holds it now. A Jaina turn's answer shapes the canvas, so
   * the chat shows which modules the turn placed, beside a line or two of the answer.
   */
  canvasAt?: (canvasId: string | null) => LiveNowResponse | undefined;
  onOpenCanvas?: (canvasId: string | null) => void;
  /** Puts a canvas back as it was before a turn, for the modules the turn touched. */
  onUndoTurn?: (
    canvasId: string | null,
    before: LiveNowResponse,
    touched: ReadonlySet<string>,
  ) => Promise<boolean>;
  className?: string;
};

const AGENT_ICON = { jaina: Sparkles, organic: Sprout } as const;
const NOW_UNLOCKED = { canvasId: null, locked: false } as const;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const OTHER: Record<LiveRoutedAgent, LiveRoutedAgent> = { jaina: 'organic', organic: 'jaina' };

const newId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `live-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/** ISO date of the Monday at or before today (the Organic agent plans by week). */
function weekStartIso(): string {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const browserLocale = () =>
  typeof navigator === 'undefined' ? undefined : navigator.language || undefined;

function agentHref(agent: LiveRoutedAgent, sessionId: string, adAccountId: string | null): string {
  return agent === 'jaina'
    ? jainaSessionHref(sessionId, adAccountId)
    : `/organic?tab=agent&sessionId=${encodeURIComponent(sessionId)}`;
}

function AgentChip({
  turn,
  locale,
  onSwitch,
}: {
  turn: ChatTurn & { agent: LiveRoutedAgent };
  locale: ChatLocale;
  onSwitch: (agent: LiveRoutedAgent) => void;
}) {
  const copy = useChatCopy();
  const [open, setOpen] = useState(false);
  const Icon = AGENT_ICON[turn.agent];
  const name = copy.agent[turn.agent];
  const other = OTHER[turn.agent];
  const OtherIcon = AGENT_ICON[other];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="xs"
            className="gap-1 rounded-full border-border/70 font-normal text-muted-foreground"
            aria-label={copy.answeredBy(name)}
            data-testid="live-chat-agent-chip"
            data-agent={turn.agent}
          />
        }
      >
        <Icon className="size-3 text-primary" aria-hidden="true" />
        <span className="font-medium text-foreground">{name}</span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 space-y-2 p-3"
        data-testid="live-chat-agent-why"
      >
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          {copy.why}
        </p>
        <p className="text-sm text-foreground">
          {turn.routing && !turn.picked ? say(turn.routing.why, locale) : copy.pickedByYou}
        </p>
        {turn.routing && !turn.picked ? (
          <p className="text-xs text-muted-foreground tabular-nums">
            {copy.confidence(Math.round(turn.routing.confidence * 100))}
          </p>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          className="w-full justify-start gap-2"
          data-testid="live-chat-switch"
          onClick={() => {
            setOpen(false);
            onSwitch(other);
          }}
        >
          <OtherIcon className="size-3.5" aria-hidden="true" />
          {copy.switchTo(copy.agent[other])}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function AskChips({
  routing,
  locale,
  onPick,
}: {
  routing: LiveRouteResponse | null;
  locale: ChatLocale;
  onPick: (agent: LiveRoutedAgent) => void;
}) {
  const copy = useChatCopy();
  const chips = routing?.chips ?? [
    { agent: 'jaina' as const, label: { es: copy.agent.jaina, en: copy.agent.jaina } },
    { agent: 'organic' as const, label: { es: copy.agent.organic, en: copy.agent.organic } },
  ];
  return (
    <div className="flex flex-col gap-2" data-testid="live-chat-ask">
      <p className="text-xs text-muted-foreground">
        {routing ? say(routing.why, locale) : copy.asking}
      </p>
      <div className="flex flex-wrap gap-2">
        {chips.map((chip) => {
          const Icon = AGENT_ICON[chip.agent];
          return (
            <Button
              key={chip.agent}
              variant="outline"
              size="sm"
              className="gap-1.5 rounded-full"
              data-testid="live-chat-pick"
              data-agent={chip.agent}
              onClick={() => onPick(chip.agent)}
            >
              <Icon className="size-3.5 text-primary" aria-hidden="true" />
              {say(chip.label, locale)}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

/** An answer's prose and its lifted lines apart, as `ChatAnswer` takes them. */
function answerProse(markdown: string) {
  const { body, ...lines } = splitChatAnswer(markdown);
  return { text: body, ...lines };
}

function Answer({
  answer,
  agent,
  brandId,
  turnKey,
  onAsk,
}: {
  answer: TurnAnswer | null;
  agent: LiveRoutedAgent;
  brandId: string;
  turnKey: string;
  onAsk?: AskFromChat;
}) {
  if (!answer || (!answer.text && answer.tools.length === 0 && !answer.error)) {
    return (
      <div data-testid="live-chat-thinking">
        <TurnSteps tools={[]} working writing={false} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid="live-chat-answer" data-agent={agent}>
      <TurnSteps
        pending={answer.pending}
        tools={answer.tools}
        working={answer.streaming}
        writing={Boolean(answer.text)}
      />
      {answer.text ? (
        <ChatAnswer
          {...answerProse(answer.text)}
          brandId={brandId}
          mode={answer.streaming ? 'streaming' : 'static'}
          onAsk={onAsk}
          turnKey={turnKey}
        />
      ) : null}
      {answer.error ? (
        <p className="text-xs text-destructive" role="alert">
          {answer.error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * What a turn changed, as far as it still holds: a turn put back after a reload says no
 * "removed" for a module that is on the canvas again (it was undone, or placed back since).
 */
function stillTrue(
  receipt: LiveCanvasReceipt,
  turn: ChatTurn,
  present: (moduleId: string) => boolean,
): LiveCanvasReceipt {
  if (!turn.restored) return receipt;
  return {
    ...receipt,
    changed: receipt.changed.filter(
      (change) => change.action !== 'remove' || !present(change.moduleId),
    ),
  };
}

/**
 * A Jaina turn: "building the canvas" while it runs. Then, when it put modules on the canvas, a
 * line or two of the answer and the receipt; an answer with no module is printed whole.
 */
function JainaTurn({
  answer,
  brandId,
  turn,
  modules,
  fresh,
  onShowModule,
  present,
  onOpenCanvas,
  onUndo,
  savedIn,
  onAsk,
}: {
  savedIn?: { label: string; name: string; onOpen?: () => void };
  onAsk?: AskFromChat;
  answer: TurnAnswer | null;
  brandId: string;
  turn: ChatTurn;
  modules: readonly LiveModule[];
  fresh: ReadonlySet<string>;
  onShowModule: (moduleId: string) => void;
  /** Whether a module is on the canvas now (a restored turn's removals may have been undone). */
  present: (moduleId: string) => boolean;
  onOpenCanvas?: (canvasId: string | null) => void;
  onUndo?: () => void;
}) {
  const [unfolded, setUnfolded] = useState(false);
  const [beside, setBeside] = useState(false);
  const copy = useChatCopy();
  if (!answer || answer.streaming) {
    return answer && answer.tools.length > 0 ? (
      <TurnSteps pending={answer.pending} tools={answer.tools} working writing={false} />
    ) : (
      <JainaBuilding />
    );
  }
  // An answer about a module (a pointed-at mark, a card's question) stays short: its figure is
  // drawn beside it (PointedFigure) and the rest unfolds on demand.
  // The lifted lines (actions, options, notices, posts) are drawn under the text, folded or not.
  const { body, ...lines } = splitChatAnswer(answer.text);
  const short = modules.length > 0 || turn.selection ? shortAnswer(body) : body;
  const folds = short.trim() !== body.trim();
  const text = folds && unfolded ? body : short;
  const changes = answer.canvas ? stillTrue(answer.canvas, turn, present) : undefined;
  // Everything the turn changed is back as it was: it was undone, before or after a reload.
  const takenBack =
    (answer.canvas?.changed.length ?? 0) > 0 &&
    changes?.changed.length === 0 &&
    modules.length === 0;
  const receipt =
    modules.length > 0 ||
    (changes?.changed.length ?? 0) > 0 ||
    (changes?.refused.length ?? 0) > 0 ||
    turn.undone;
  return (
    <div className="flex flex-col gap-2" data-agent="jaina" data-testid="live-chat-answer">
      <TurnSteps tools={answer.tools} working={false} writing />
      {receipt ? (
        <JainaReceipt
          changes={changes}
          fresh={fresh}
          modules={modules}
          onGoToNow={
            turn.redirected && modules.length > 0 && onOpenCanvas
              ? () => onOpenCanvas(null)
              : undefined
          }
          onShowModule={onShowModule}
          onUndo={onUndo}
          savedIn={savedIn}
          undone={(turn.undone ?? false) || takenBack}
        />
      ) : null}
      {text || lines.actions.length > 0 ? (
        <div data-testid="live-chat-jaina-text">
          <ChatAnswer {...lines} brandId={brandId} onAsk={onAsk} text={text} turnKey={turn.id} />
        </div>
      ) : null}
      {folds || modules.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {folds ? (
            <button
              aria-expanded={unfolded}
              className="font-medium text-primary text-xs hover:underline focus-visible:outline-2 focus-visible:outline-primary"
              data-testid="live-chat-unfold"
              onClick={() => setUnfolded((value) => !value)}
              type="button"
            >
              {unfolded ? copy.shortAnswer : copy.fullAnswer}
            </button>
          ) : null}
          <button
            className="font-medium text-muted-foreground text-xs hover:text-foreground hover:underline"
            data-testid="live-chat-open-beside"
            onClick={() => setBeside(true)}
            type="button"
          >
            {copy.openBeside}
          </button>
        </div>
      ) : null}
      <FullAnswerSheet
        modules={modules}
        onOpenChange={setBeside}
        onShowModule={onShowModule}
        open={beside}
        question={turn.text}
        text={stripChatActions(answer.text)}
      />
      {answer.executionPlans?.map((plan) => (
        <Suspense key={plan.partId} fallback={null}>
          <ExecutionPlanCardPart.Component data={plan.data} />
        </Suspense>
      ))}
      {answer.error ? (
        <p className="text-xs text-destructive" role="alert">
          {answer.error}
        </p>
      ) : null}
    </div>
  );
}

export function LiveChat({
  brandId,
  brandName,
  userId,
  adAccountId,
  sessionId: requestedSessionId = null,
  prompt = null,
  onPromptConsumed,
  onSessionChange,
  open = true,
  onOpenChange,
  emptyState,
  onStartFresh,
  viewed = NOW_UNLOCKED,
  canvasAt,
  onOpenCanvas,
  onUndoTurn,
  className,
}: LiveChatProps) {
  const copy = useChatCopy();
  const nav = useNavCopy();
  const locale = useChatLocale();
  const [sessionId, setSessionId] = useState<string>(() => requestedSessionId ?? newId());
  const hydrated = useHydrated();
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [text, setText] = useState('');
  // Read at call time, so a question opens the drawer without re-creating every callback.
  const openRef = useRef(onOpenChange);
  openRef.current = onOpenChange;
  const setOpen = useCallback((next: boolean) => openRef.current?.(next), []);

  // The conversation on screen, read when an async read answers: a read for the conversation,
  // brand or account the person has left never writes into the one they are in now.
  const scopeRef = useRef<ChatScope>({ brandId, accountId: adAccountId, sessionId });
  scopeRef.current = { brandId, accountId: adAccountId, sessionId };

  // A dropped answer picks up where it broke off; when the turn finished out of this page's
  // sight, the history read shows its final answer instead.
  const turnResume = useTurnResumeController(() => {
    const asked = scopeRef.current;
    void fetchChatHistory({
      brandId: asked.brandId ?? brandId,
      adAccountId: asked.accountId ?? null,
      sessionId: asked.sessionId ?? sessionId,
    }).then((history) => {
      if (!isSameChatScope(asked, scopeRef.current)) return;
      if (history.jaina.length > 0) setJainaMessagesRef.current(history.jaina);
    });
  });
  const jaina = useJainaChat({ sessionId, onNotice: turnResume.controller.onNotice });
  useTurnResume(turnResume, jaina, sessionId);
  const [organicState, dispatch] = useReducer(panelReducer, undefined, initialPanelState);
  const organic = useOrganicAgentStream(dispatch);

  // Read at send time, not captured: the index a turn answers at is how many user messages its
  // agent's transcript holds when it is sent.
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const jainaMessagesRef = useRef(jaina.messages);
  jainaMessagesRef.current = jaina.messages;
  const organicMessagesRef = useRef(organicState.messages);
  organicMessagesRef.current = organicState.messages;
  const viewedRef = useRef(viewed);
  viewedRef.current = viewed;
  const canvasAtRef = useRef(canvasAt);
  canvasAtRef.current = canvasAt;

  useEffect(() => {
    dispatch({ type: 'SESSION_SWITCH', sessionId, messages: [] });
    onSessionChange?.(sessionId);
  }, [sessionId, onSessionChange]);


  // A session asked for (a reload, "Continue session") is rebuilt from both agents' history once
  // its id is the chat's; a session minted here has none to read.
  const [restoring, setRestoring] = useState<string | null>(requestedSessionId);
  useEffect(() => {
    if (requestedSessionId && requestedSessionId !== sessionId) {
      organic.detach();
      setLines([]);
      setSessionId(requestedSessionId);
      setRestoring(requestedSessionId);
      setOpen(true);
    }
    // Only a new requested id switches; the local id changing must not loop back here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedSessionId]);

  // Another brand is another conversation. The chat can stay mounted across a brand switch, and
  // its turns, its streams and its session id all belong to the brand it was opened for: none of
  // it may answer, or be continued, under the next one. The canvas is the shell's, so it is left.
  const brandRef = useRef(brandId);
  useEffect(() => {
    if (brandRef.current === brandId) return;
    brandRef.current = brandId;
    organic.detach();
    setLines([]);
    setRestoring(null);
    setSessionId(newId());
    // Only a brand change resets; `organic` is a stable controller for this purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandId]);

  const setJainaMessagesRef = useRef(jaina.setMessages);
  setJainaMessagesRef.current = jaina.setMessages;
  useEffect(() => {
    if (!restoring || restoring !== sessionId) return;
    let current = true;
    void fetchChatHistory({ brandId, adAccountId, sessionId: restoring }).then((history) => {
      // The person moved on, or already asked something here: what is on screen wins.
      if (!current || linesRef.current.some((line) => line.kind === 'turn')) return;
      setJainaMessagesRef.current(history.jaina);
      dispatch({
        type: 'SESSION_SWITCH',
        sessionId: restoring,
        messages: organicMessagesOf(history),
      });
      setLines(turnsOfHistory(history));
      setRestoring(null);
    });
    return () => {
      current = false;
    };
  }, [adAccountId, brandId, restoring, sessionId]);

  const updateTurn = useCallback((id: string, patch: Partial<ChatTurn>) => {
    setLines((current) =>
      current.map((line) =>
        line.kind === 'turn' && line.id === id ? { ...line, ...patch } : line,
      ),
    );
  }, []);

  const dispatchTo = useCallback(
    (
      turn: ChatTurn,
      agent: LiveRoutedAgent,
      routing: LiveRouteResponse | null,
      picked: boolean,
    ) => {
      const asked = turn.selection
        ? [turn.text, '', describeLiveSelection(turn.selection, locale), turn.scope]
            .filter((part) => part !== undefined)
            .join('\n')
        : turn.text;
      // An attached ad travels as typed fields under the question, never as its image.
      const wire = turn.references?.length
        ? `${asked}\n\n${referencesWire(turn.references, locale)}`
        : asked;
      // The answer lands on the canvas on screen; a locked one sends it to Now (the Backend holds
      // the same rule on the canvas it reads).
      const { canvasId: onScreen, locked } = viewedRef.current;
      const canvasId = locked ? null : onScreen;
      const live = { canvasId: onScreen, locale };
      if (agent === 'jaina') {
        if (!adAccountId) {
          updateTurn(turn.id, {
            agent,
            routing,
            picked,
            status: 'failed',
            error: copy.needsAccount,
          });
          return;
        }
        // The canvas as it stands is this turn's baseline; the turn before it stops collecting
        // modules now (what lands from here on is this turn's).
        const before = canvasAtRef.current?.(canvasId);
        const pointedAt = turn.selection?.moduleId;
        setLines((current) =>
          current.map((line) => {
            if (line.kind !== 'turn') return line;
            if (line.id === turn.id)
              return {
                ...line,
                agent,
                routing,
                picked,
                status: 'sent' as const,
                agentIndex: jainaTurnCount(jainaMessagesRef.current),
                canvasId,
                redirected: locked && onScreen !== null,
                ...(before ? { before } : {}),
              };
            if (line.agent === 'jaina' && line.before && !line.moduleIds) {
              const held = canvasAtRef.current?.(line.canvasId ?? null)?.modules ?? [];
              return {
                ...line,
                moduleIds: turnModuleIds(held, sessionId, line.before.modules),
              };
            }
            return line;
          }),
        );
        void jaina.sendTurn({
          query: wire,
          displayText: turn.text,
          adAccountId,
          brandId,
          sessionId,
          ...(userId ? { userId } : {}),
          live: {
            ...live,
            ...(pointedAt && UUID.test(pointedAt) ? { selectedModuleId: pointedAt } : {}),
          },
          onDispatchError: (message) =>
            updateTurn(turn.id, { status: 'failed', error: message || copy.failed }),
        });
        return;
      }
      const messageId = newId();
      updateTurn(turn.id, {
        agent,
        routing,
        picked,
        status: 'sent',
        agentIndex: organicTurnCount(organicMessagesRef.current),
      });
      dispatch({ type: 'SUBMIT_USER_MESSAGE', content: turn.text, messageId });
      void organic
        .start({
          brandId,
          sessionId,
          messages: [{ id: messageId, role: 'user', content: wire }],
          weekStart: weekStartIso(),
          timezone: browserTimezone(),
          locale: browserLocale(),
          live,
          // Live has no account controls: it analyses the brand and never chooses a destination,
          // so nothing asked from here can be placed or published.
          accountScope: { platformAccountIds: {}, postingAccountIds: {} },
        })
        .then((result) => {
          if (result.error) updateTurn(turn.id, { status: 'failed', error: result.error });
        });
    },
    [
      adAccountId,
      brandId,
      copy.failed,
      copy.needsAccount,
      jaina,
      locale,
      organic,
      sessionId,
      updateTurn,
      userId,
    ],
  );

  const ask = useCallback(
    async (
      question: string,
      selection?: LiveSelection,
      scope?: string,
      references?: LiveChatReference[],
    ) => {
      const lastAgent = lastAgentOf(linesRef.current);
      const turn: ChatTurn = {
        kind: 'turn',
        id: newId(),
        text: question,
        ...(selection ? { selection } : {}),
        ...(scope ? { scope } : {}),
        ...(references?.length ? { references } : {}),
        agent: null,
        routing: null,
        picked: false,
        status: 'routing',
        agentIndex: 0,
      };
      setLines((current) => [...current, turn]);
      setOpen(true);
      let routing: LiveRouteResponse;
      try {
        routing = await routeApi.route({ brandId, text: question, locale, selection, lastAgent });
      } catch (error) {
        const why = isLiveNotEnabled(error) ? copy.notEnabled : copy.routeFailed;
        if (lastAgent) dispatchTo(turn, lastAgent, null, false);
        else updateTurn(turn.id, { status: 'asking', error: why });
        return;
      }
      // An attached ad is a paid creative: with nothing else to go on, Jaina answers it.
      if (routing.agent === 'ask' && references?.length) dispatchTo(turn, 'jaina', routing, false);
      else if (routing.agent === 'ask') updateTurn(turn.id, { status: 'asking', routing });
      else dispatchTo(turn, routing.agent, routing, false);
    },
    [brandId, copy.notEnabled, copy.routeFailed, dispatchTo, locale, updateTurn],
  );

  const pick = useCallback(
    (turn: ChatTurn, agent: LiveRoutedAgent) => dispatchTo(turn, agent, turn.routing, true),
    [dispatchTo],
  );

  const switchTurn = useCallback(
    (turn: ChatTurn, agent: LiveRoutedAgent) => {
      const copyTurn: ChatTurn = {
        ...turn,
        id: newId(),
        agent: null,
        routing: null,
        status: 'routing',
        agentIndex: 0,
      };
      setLines((current) => [...current, copyTurn]);
      dispatchTo(copyTurn, agent, null, true);
    },
    [dispatchTo],
  );

  // A creative dragged onto the chat, or sent with "Ask Jaina", waits above the composer.
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chatReferences = useChatReferences(brandId, {
    onArrive: (focus) => {
      setOpen(true);
      if (focus) window.setTimeout(() => inputRef.current?.focus(), 0);
    },
  });

  const startFresh = useCallback(() => {
    organic.detach();
    setLines([]);
    setSessionId(newId());
    onStartFresh?.();
  }, [organic, onStartFresh]);

  useLiveChatEvents(brandId, {
    // F05: narrow the pointed-at part first (a failed scope still asks, with the selection alone).
    onAsk: (detail) =>
      void askApi
        .scope(detail.selection, locale)
        .then((scope) => askScopeLines(detail.selection, scope, locale).join('\n'))
        .catch(() => undefined)
        .then((scope) => ask(detail.text, detail.selection, scope)),
    onRecipeLine: (line) => {
      setLines((current) => [
        ...current,
        { kind: 'note', id: newId(), moduleId: line.moduleId, note: line.note },
      ]);
    },
  });

  // A follow-up sent from an answer itself: an option tapped, an idea asked into the planner.
  const askFromChat = useCallback((text: string) => void ask(text), [ask]);

  useEffect(() => {
    if (!prompt) return;
    void ask(prompt.text);
    onPromptConsumed?.();
    // A prompt is consumed once, by its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt?.id]);

  const jainaBusy = jaina.status === 'submitted' || jaina.status === 'streaming';
  const busy =
    jainaBusy ||
    organic.isStreaming ||
    lines.some((line) => line.kind === 'turn' && line.status === 'routing');
  const lastJainaIndex = Math.max(
    -1,
    ...lines.flatMap((line) =>
      line.kind === 'turn' && line.agent === 'jaina' && line.status !== 'failed'
        ? [line.agentIndex]
        : [],
    ),
  );

  const answerOf = (turn: ChatTurn): TurnAnswer | null => {
    if (turn.status !== 'sent' || !turn.agent) return null;
    if (turn.agent === 'jaina') {
      return jainaAnswer(jaina.messages, turn.agentIndex, {
        busy: jainaBusy,
        isLastTurn: turn.agentIndex === lastJainaIndex,
        ...(jaina.error ? { error: jaina.error.message } : {}),
      });
    }
    return organicAnswer(organicState.messages, turn.agentIndex, organicState.streamingMessageId);
  };

  /** The ids a Jaina turn placed or updated on its canvas. */
  const touchedIds = (turn: ChatTurn): readonly string[] =>
    (turn.restored ? (answerOf(turn)?.placed ?? []) : undefined) ??
    turn.moduleIds ??
    (turn.before
      ? turnModuleIds(
          canvasAt?.(turn.canvasId ?? null)?.modules ?? [],
          sessionId,
          turn.before.modules,
        )
      : []);

  /** Those modules, still on the canvas, in canvas order. */
  const receiptModules = (turn: ChatTurn): LiveModule[] => {
    const wanted = new Set(touchedIds(turn));
    // A turn put back after a reload does not know its canvas: the one on screen, else Now.
    const where = turn.restored ? [viewed.canvasId, null] : [turn.canvasId ?? null];
    for (const canvasId of where) {
      const found = (canvasAt?.(canvasId)?.modules ?? []).filter(
        (module) => wanted.has(module.id) && module.state !== 'removed',
      );
      if (found.length > 0 || !turn.restored) return found;
    }
    return [];
  };

  /** Which of them were not on the canvas when the turn was sent. */
  const freshIds = (turn: ChatTurn): ReadonlySet<string> => {
    if (turn.restored) return new Set(touchedIds(turn));
    const held = new Set(
      turn.before?.modules.filter((m) => m.state !== 'removed').map((m) => m.id),
    );
    return new Set(touchedIds(turn).filter((id) => !held.has(id)));
  };

  /** Only the latest Jaina turn can be taken back: an older one lies under what came after it. */
  const undoOf = (turn: ChatTurn, answer: TurnAnswer | null): (() => void) | undefined => {
    const { before } = turn;
    if (!onUndoTurn || !before || turn.undone || turn.agentIndex !== lastJainaIndex) return;
    const touched = new Set([
      ...touchedIds(turn),
      ...(answer?.canvas?.changed.map((change) => change.moduleId) ?? []),
    ]);
    if (touched.size === 0) return;
    return () =>
      void onUndoTurn(turn.canvasId ?? null, before, touched).then((done) => {
        if (done) updateTurn(turn.id, { undone: true, moduleIds: [] });
      });
  };

  /**
   * Where a turn's modules landed: Now ("Tus preguntas" when they are the person's own layer) or
   * the saved board, by the canvas the first module sits on.
   */
  const savedInOf = (
    turn: ChatTurn,
    modules: readonly LiveModule[],
  ): { label: string; name: string; onOpen?: () => void } | undefined => {
    const first = modules[0];
    if (!first) return undefined;
    const nowId = canvasAt?.(null)?.canvas.id;
    const onNow = first.canvasId === nowId || (!turn.restored && !turn.canvasId);
    const mine = modules.some((module) => liveModuleLayerOf(module) === 'personal');
    const name = onNow
      ? mine
        ? nav.savedInNowMine
        : nav.now
      : (canvasAt?.(first.canvasId)?.canvas.name ?? nav.now);
    return {
      label: nav.savedIn,
      name,
      onOpen: onOpenCanvas ? () => showModule(turn, first.id) : undefined,
    };
  };

  /** Brings a module of a turn into view, opening its canvas first when another one is on screen. */
  const showModule = (turn: ChatTurn, moduleId: string) => {
    const there = (canvasAt?.(viewed.canvasId)?.modules ?? []).some((m) => m.id === moduleId);
    if (!there) onOpenCanvas?.(turn.restored ? null : (turn.canvasId ?? null));
    if (onPhone()) setOpen(false);
    // The drawer closing on a phone, and another canvas loading, both take a moment.
    flashModuleWhenThere(moduleId, onPhone() ? 320 : 0);
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const attached = chatReferences.references;
    const question = text.trim() || (attached.length ? referenceWords(locale).defaultQuestion : '');
    if (!question || busy) return;
    setText('');
    chatReferences.clear();
    void ask(question, undefined, undefined, attached.length ? attached : undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit();
  };

  const agentsInSession = [
    ...new Set(
      lines.flatMap((line) =>
        line.kind === 'turn' && line.agent && line.status === 'sent' ? [line.agent] : [],
      ),
    ),
  ];

  return (
    <div
      className={cn('relative flex h-full min-h-0 flex-col bg-background', className)}
      {...chatReferences.dropProps}
      data-testid="live-chat"
      // Minted per render tree, so the server's id is not the browser's: written once hydrated.
      data-session-id={hydrated ? sessionId : undefined}
      data-open={open ? 'true' : 'false'}
    >
      <section
        className="flex min-h-0 flex-1 flex-col"
        aria-label={copy.panel}
        data-testid="live-chat-panel"
      >
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3.5">
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
            {copy.panel}
            <span className="ml-2 text-[11.5px] font-normal text-muted-foreground">
              {brandName}
            </span>
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={startFresh}
            title={copy.startFreshHint}
            data-testid="live-chat-new"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {copy.startFresh}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setOpen(false)}
            aria-label={copy.close}
            data-testid="live-chat-close"
          >
            <X className="size-4" />
          </Button>
        </header>

        <ol className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3.5 py-3.5" aria-live="polite">
          {lines.length === 0 ? (
            <li className="flex flex-col gap-4">
              <ChatGuide
                copy={copy.guide}
                disabled={busy}
                onAsk={(question) => void ask(question)}
              />
              {emptyState}
            </li>
          ) : null}
          {lines.map((line) =>
            line.kind === 'note' ? (
              <li
                key={line.id}
                className="flex items-center gap-2 text-xs text-muted-foreground"
                data-testid="live-chat-note"
                data-module-id={line.moduleId}
              >
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
                <span className="max-w-[80%] text-center">
                  <span className="font-medium">{copy.recipeNote}</span> · {say(line.note, locale)}
                </span>
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
              </li>
            ) : (
              <li
                key={line.id}
                className="flex flex-col gap-2"
                data-testid="live-chat-turn"
                data-status={line.status}
              >
                <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-3 py-2 text-sm text-primary-foreground">
                  <MentionifiedText
                    text={line.text}
                    linkClassName="text-primary-foreground underline hover:text-primary-foreground/80"
                  />
                  {line.selection ? (
                    <p className="mt-1 text-[11px] opacity-80" data-testid="live-chat-selection">
                      {copy.about} “{line.selection.title}” ·{' '}
                      {line.selection.elements.map((element) => element.label).join(', ')}
                    </p>
                  ) : null}
                  <TurnReferences locale={locale} references={line.references} />
                </div>
                {line.status === 'routing' ? (
                  <p className="text-xs text-muted-foreground">{copy.routing}</p>
                ) : null}
                {line.status === 'asking' ? (
                  <>
                    {line.error ? (
                      <p className="text-xs text-muted-foreground">{line.error}</p>
                    ) : null}
                    <AskChips
                      routing={line.routing}
                      locale={locale}
                      onPick={(agent) => pick(line, agent)}
                    />
                  </>
                ) : null}
                {line.agent && (line.status === 'sent' || line.status === 'failed') ? (
                  <div className="flex flex-col gap-2">
                    <AgentChip
                      turn={{ ...line, agent: line.agent }}
                      locale={locale}
                      onSwitch={(agent) => switchTurn(line, agent)}
                    />
                    {line.selection && line.status === 'sent' ? (
                      <PointedFigure
                        canvases={[viewed.canvasId, line.canvasId ?? null, null].map(
                          (canvasId) => canvasAt?.(canvasId)?.modules ?? [],
                        )}
                        onShowModule={(moduleId) => showModule(line, moduleId)}
                        selection={line.selection}
                      />
                    ) : null}
                    {line.status === 'failed' ? (
                      <p className="text-xs text-destructive" role="alert">
                        {line.error ?? copy.failed}
                      </p>
                    ) : line.agent === 'jaina' ? (
                      <JainaTurn
                        answer={answerOf(line)}
                        brandId={brandId}
                        turn={line}
                        modules={receiptModules(line)}
                        fresh={freshIds(line)}
                        onShowModule={(moduleId) => showModule(line, moduleId)}
                        present={(moduleId) =>
                          [viewed.canvasId, null].some((canvasId) =>
                            (canvasAt?.(canvasId)?.modules ?? []).some(
                              (module) => module.id === moduleId && module.state !== 'removed',
                            ),
                          )
                        }
                        onOpenCanvas={onOpenCanvas}
                        onUndo={undoOf(line, answerOf(line))}
                        savedIn={savedInOf(line, receiptModules(line))}
                        onAsk={askFromChat}
                      />
                    ) : (
                      <Answer
                        agent={line.agent}
                        answer={answerOf(line)}
                        brandId={brandId}
                        onAsk={askFromChat}
                        turnKey={line.id}
                      />
                    )}
                  </div>
                ) : null}
              </li>
            ),
          )}
        </ol>

        {agentsInSession.some((agent) => agent !== 'jaina') ? (
          <footer className="flex shrink-0 flex-wrap gap-3 border-t border-border px-3.5 py-2">
            {agentsInSession
              .filter((agent) => agent !== 'jaina')
              .map((agent) => (
                <Link
                  key={agent}
                  href={agentHref(agent, sessionId, adAccountId)}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  data-testid="live-chat-open-full"
                  data-agent={agent}
                >
                  {copy.openFull(copy.agent[agent])}
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </Link>
              ))}
          </footer>
        ) : null}
      </section>

      <DropOverlay active={chatReferences.dragging} locale={locale} />
      <ReferenceChips
        locale={locale}
        onRemove={chatReferences.remove}
        references={chatReferences.references}
      />
      <form
        onSubmit={submit}
        className="mx-3 mb-3 flex shrink-0 items-end gap-1.5 rounded-xl border border-border bg-background p-1.5 pl-2.5 focus-within:border-primary/60"
        data-testid="live-chat-form"
      >
        <span className="mb-2 flex shrink-0 items-center -space-x-1" aria-hidden="true">
          <Sparkles className="size-3.5 text-primary" />
          <Sprout className="size-3.5 text-primary/70" />
        </span>
        <Textarea
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={
            chatReferences.references.length ? referenceWords(locale).placeholder : copy.placeholder
          }
          aria-label={copy.placeholder}
          className="max-h-32 min-h-8 flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-[13px] shadow-none focus-visible:ring-0"
          data-testid="live-chat-input"
        />
        <PushToTalkButton
          brandId={brandId}
          language={locale === 'es' ? 'es' : 'en'}
          onTranscript={(spoken) =>
            setText((held) => (held.trim() ? `${held.trimEnd()} ${spoken}` : spoken))
          }
          disabled={busy}
        />
        <Button
          type="submit"
          size="icon-sm"
          disabled={busy || (!text.trim() && chatReferences.references.length === 0)}
          aria-label={copy.send}
        >
          <Send className="size-4" />
        </Button>
      </form>
    </div>
  );
}
