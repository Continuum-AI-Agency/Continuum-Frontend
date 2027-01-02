'use client';

// <LiveChat/> — Jaina's one chat box: Live's drawer beside the canvas, and the /jaina page.
//
// There is one agent. Every question goes to Jaina through one stream (`useJainaTurnChat`, the
// facade's `POST /api/jaina/chat/stream`); the facade decides, server-side and with no model,
// whether the paid runtime, the organic one or both answer, and streams one message back. Nothing
// here asks "who should answer" or "¿pauta u orgánico?", and no call runs before the turn: the
// request goes out on Enter, the facade's first part (its route) is drawn as the working line a
// few hundred milliseconds later, and the steps fold into one line when the answer is done.
//
// A question the brand's plan does not cover is answered politely by the facade, with a button
// to the plan (`PlanRequired`), never an error. A runtime that failed is said in the reader's own
// words; the facade's English diagnostic never reaches the screen.
//
// One conversation = one thread id. Both runtimes keep their messages under it, so the Sessions
// list, the conversation's modules and the Jaina page all key on the one id.
//
// It also listens to "point and ask" (LIVE_ASK_EVENT: a selected module element and the question
// about it) and to the Recipe's change/undo lines (LIVE_RECIPE_CHAT_EVENT).
//
// V3.1: in Live the chat is the drawer beside the canvas (the shell owns whether it is open): the
// conversation on top, the composer at the bottom. With nothing said yet it shows `emptyState`.
// "Empezar de cero" starts a new thread and asks the shell to clear the canvas too. On the /jaina
// page (`surface="page"`) there is no canvas: no live context is sent, no receipt is drawn, and the
// organic runtime's cards are drawn through `renderOrganicCards`.

import {
  describeLiveSelection,
  type JainaLeg,
  type LiveCanvasReceipt,
  type LiveChatReference,
  type LiveModule,
  type LiveNowResponse,
  type LiveProject,
  type LiveSelection,
  liveModuleLayerOf,
  splitChatAnswer,
  stripChatActions,
  withChatClarification,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MentionifiedText } from '@/components/chat/mentionified-text';
import { type ChatScope, isSameChatScope } from '@/components/chat/sessionScope';
import {
  ArrowUpRight,
  RotateCcw,
  Send,
  Sparkles,
  Spinner,
  WandSparkles,
  X,
} from '@/components/icons';
import { askApi } from '@/components/live/ask/api';
import { askScopeLines } from '@/components/live/ask/prompt';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useHydrated } from '@/hooks/useHydrated';
import { useJainaTurnChat } from '@/hooks/useJainaTurnChat';
import { Link } from '@/i18n/navigation';
import { failedLegsOf, type OrganicFrame, topicOfLegs } from '@/lib/jaina/turnParts';
import {
  browserTimezone,
  jainaTurnLocaleOf,
  type OrganicPlanVerdict,
  weekStartIso,
} from '@/lib/jaina/turnRequest';
import { cn } from '@/lib/utils';
import { ChatPausedNotice } from '../ahora/PauseBanner';
import { useFramePause } from '../ahora/paused';
import { CallCiteProvider } from '../calls/CallCite';
import { useNavCopy } from '../canvases/navCopy';
import { canvasRoomOf } from '../creative/events';
import { lazyPart } from '../now/lazyPart';
import { setActiveTurnProgress } from '../progress/store';
import { PushToTalkButton } from '../voice/PushToTalkButton';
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
import { DRAWN_PLAN_KINDS } from '../execute/planKinds';
import { CreativeCardSlot } from './CreativeCardSlot';
import { say, useChatCopy, useChatLocale } from './copy';
import { asksForTab, creativeCardsOf, useCreativeFrameReaders } from './creativeCards';
import { useLiveChatEvents } from './events';
import { FoldedAnswer } from './FoldedAnswer';
import { FullAnswerSheet } from './FullAnswer';
import { flashModuleWhenThere, JainaReceipt, onPhone } from './JainaReceipt';
import { PlanRequired } from './PlanRequired';
import { PointedFigure } from './PointedFigure';
import { fetchChatHistory, turnsOfHistory } from './restore';
import { shortAnswer } from './shortAnswer';
import {
  ConclusionUpdated,
  ProgressBuilt,
  progressShows,
  TurnProgress,
  withConclusion,
} from './TurnProgress';
import { TurnSteps } from './TurnSteps';
import {
  type ChatLine,
  type ChatTurn,
  jainaAnswer,
  jainaTurnCount,
  lastLegOfTranscript,
  type TurnAnswer,
  turnModuleIds,
} from './transcript';
import { useTurnResume, useTurnResumeController } from './turnResume';
import { useChatProject } from './useChatProject';

/** The Ejecutar card (an answer that proposed a plan), a chunk loaded when one arrives. */
const ExecutionPlanCardPart = lazyPart('ExecutionPlanCard', () =>
  import('../execute/ExecutionPlanCard').then((loaded) => loaded.ExecutionPlanCard),
);

/** What a turn's organic cards are drawn with, and how they answer back. */
export type OrganicCardsSlotProps = {
  turnKey: string;
  brandId: string;
  frames: readonly OrganicFrame[];
  streaming: boolean;
  busy: boolean;
  /** An organic tool approval card answered: the organic runtime continues the same turn. */
  onApprove: (approvalId: string, approved: boolean) => void;
  /** The organic plan card's verdict. */
  onPlanDecision: (decision: OrganicPlanVerdict, displayText: string) => void;
  /** A follow-up a card asks (a draft's creative brief, a retry). */
  onAsk: (text: string) => void;
};

export type LiveChatProps = {
  brandId: string;
  brandName: string;
  /** Kept for the shell's call; the facade reads the caller from the bearer. */
  userId: string | null;
  /** An optional primary paid account (the brand's first Meta account, a deep link's account).
   *  Never required: the facade reads the brand's own when none is named. */
  adAccountId: string | null;
  /** Continue an existing conversation (both runtimes keep their history server-side). */
  sessionId?: string | null;
  /** A question handed in by the shell (a module's ask action, a suggested question). */
  prompt?: { id: string; text: string } | null;
  onPromptConsumed?: () => void;
  /** A question written into the composer, not sent (an "Ask Jaina" link): the person sends it. */
  draft?: { id: string; text: string } | null;
  /** The thread id, whenever it starts or changes (the shell keeps it in the URL). */
  onSessionChange?: (sessionId: string) => void;
  /** An answer finished (the Jaina page refreshes its conversation list). */
  onAnswered?: () => void;
  /** The drawer the chat lives in: a question asks the shell to open it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Drawn while nothing has been said yet. */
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
  /** A canvas of the brand as the page holds it now (the receipt of what a turn placed). */
  canvasAt?: (canvasId: string | null) => LiveNowResponse | undefined;
  onOpenCanvas?: (canvasId: string | null) => void;
  /** Puts a canvas back as it was before a turn, for the modules the turn touched. */
  onUndoTurn?: (
    canvasId: string | null,
    before: LiveNowResponse,
    touched: ReadonlySet<string>,
  ) => Promise<boolean>;
  /** `live` is the drawer beside the canvas; `page` is the /jaina page (no canvas). */
  surface?: 'live' | 'page';
  /** The organic runtime's cards (plan, post, approval…); the /jaina page draws them. */
  renderOrganicCards?: (props: OrganicCardsSlotProps) => ReactNode;
  className?: string;
};

const NOW_UNLOCKED = { canvasId: null, locked: false } as const;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Organic frames that are a card someone reads or answers (the rest are job bookkeeping). A
 * Canvas proposal and the question of which tab it goes in are not: the chat draws them itself
 * (`CreativeCardSlot`).
 */
const CARD_FRAME =
  /^(?!ui\.creative_(?:proposal|project_needed)$)(?:ui\.|tool\.approval_required$|creative_approval$|agent\.delegated$)/;

const newId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `live-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/** An answer's prose and its lifted lines apart, as `ChatAnswer` takes them. */
function answerProse(markdown: string) {
  const { body, ...lines } = splitChatAnswer(markdown);
  return { text: body, ...lines };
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

/** The lines that say a part of the answer could not be read, in the reader's words. */
function LegFailures({ legs }: { legs: readonly JainaLeg[] }) {
  const copy = useChatCopy();
  if (legs.length === 0) return null;
  return (
    <div className="flex flex-col gap-1" role="status" data-testid="live-chat-leg-failed">
      {legs.map((leg) => (
        <p key={leg} className="text-xs text-muted-foreground" data-leg-topic={leg}>
          {copy.legFailed[leg]}
        </p>
      ))}
    </div>
  );
}

/**
 * One answer. While it works: the steps (the facade's route names what is being read before any
 * tool comes back) and the text as it arrives. When done: a turn that placed modules gets a line
 * or two of the answer and the receipt; any other answer is printed whole. A plan the brand lacks
 * adds its button; a runtime that failed adds its line.
 */
function Turn({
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
  from,
  organicCards,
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
  /** The page a plan's subscribe button offers back. */
  from: string;
  organicCards: ReactNode;
}) {
  const [beside, setBeside] = useState(false);
  const copy = useChatCopy();
  const facts = answer?.facts;
  const topic = facts?.route ? topicOfLegs(facts.route.legs) : null;
  const failedLegs = facts ? failedLegsOf(facts) : [];
  // The facade's own diagnostic is English and technical: a failed runtime is said by its line.
  const errorLine = answer?.error ? (failedLegs.length > 0 ? null : copy.failed) : null;
  // The two-beat answer (5A): the first conclusion, then what is still on its way; the conclusion
  // rewritten from every part takes the first one's place, marked as updated.
  const progress = facts?.progress ?? null;
  const conclusion = answer ? withConclusion(answer.text, progress) : null;

  if (!answer || answer.streaming) {
    const streamingText = conclusion?.text ?? '';
    const twoBeat = progress && progressShows(progress) ? progress : null;
    return (
      <div className="flex flex-col gap-2" data-testid="live-chat-thinking">
        {twoBeat ? null : (
          <TurnSteps
            callTitles={answer?.callTitles}
            pending={answer?.pending}
            tools={answer?.tools ?? []}
            working
            writing={Boolean(streamingText)}
            workingLabel={topic ? copy.reading[topic] : undefined}
          />
        )}
        {twoBeat ? <ProgressBuilt progress={twoBeat} /> : null}
        {streamingText ? (
          <ChatAnswer
            {...answerProse(streamingText)}
            brandId={brandId}
            mode="streaming"
            onAsk={onAsk}
            turnKey={turn.id}
          />
        ) : null}
        {conclusion?.updated ? <ConclusionUpdated /> : null}
        {twoBeat ? <TurnProgress progress={twoBeat} working /> : null}
        {organicCards}
      </div>
    );
  }
  // An answer about a module (a pointed-at mark, a card's question) stays short: its figure is
  // drawn beside it (PointedFigure) and the rest unfolds in place from the button under the
  // summary (FoldedAnswer, owner pick 1A).
  const split = splitChatAnswer(conclusion?.text ?? answer.text);
  const summary = modules.length > 0 || turn.selection ? shortAnswer(split.body) : split.body;
  const folds = summary.trim() !== split.body.trim();
  // A question asked back closes the answer, folded or whole, with its options, as an option
  // line would.
  const { body, ...lines } = withChatClarification(split, answer.clarification);
  const short = folds
    ? withChatClarification({ ...split, body: summary }, answer.clarification).body
    : body;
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
    <div
      className="flex flex-col gap-2"
      data-testid="live-chat-answer"
      data-topic={topic ?? undefined}
    >
      {progress && progressShows(progress) ? (
        <TurnProgress progress={progress} working={false} />
      ) : (
        <TurnSteps callTitles={answer.callTitles} tools={answer.tools} working={false} writing />
      )}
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
      {short || lines.actions.length > 0 || lines.options.length > 0 ? (
        <div data-testid="live-chat-jaina-text">
          {folds ? (
            <FoldedAnswer
              {...lines}
              brandId={brandId}
              onAsk={onAsk}
              onBeside={() => setBeside(true)}
              summary={short}
              text={body}
              turnKey={turn.id}
            />
          ) : (
            <ChatAnswer {...lines} brandId={brandId} onAsk={onAsk} text={short} turnKey={turn.id} />
          )}
        </div>
      ) : null}
      {conclusion?.updated ? <ConclusionUpdated /> : null}
      {facts && facts.plans.length > 0 ? <PlanRequired plans={facts.plans} from={from} /> : null}
      {!folds && modules.length > 0 ? (
        <button
          className="self-start font-medium text-muted-foreground text-xs hover:text-foreground hover:underline"
          data-testid="live-chat-open-beside"
          onClick={() => setBeside(true)}
          type="button"
        >
          {copy.openBeside}
        </button>
      ) : null}
      <FullAnswerSheet
        modules={modules}
        onOpenChange={setBeside}
        onShowModule={onShowModule}
        open={beside}
        question={turn.text}
        text={stripChatActions(conclusion?.text ?? answer.text)}
      />
      {organicCards}
      {answer.executionPlans?.map((plan) => (
        <Suspense key={plan.partId} fallback={null}>
          <ExecutionPlanCardPart.Component data={plan.data} />
        </Suspense>
      ))}
      <LegFailures legs={failedLegs} />
      {errorLine ? (
        <p className="text-xs text-destructive" role="alert">
          {errorLine}
        </p>
      ) : null}
    </div>
  );
}

export function LiveChat({
  brandId,
  brandName,
  adAccountId,
  sessionId: requestedSessionId = null,
  prompt = null,
  onPromptConsumed,
  draft = null,
  onSessionChange,
  onAnswered,
  open = true,
  onOpenChange,
  emptyState,
  onStartFresh,
  viewed = NOW_UNLOCKED,
  canvasAt,
  onOpenCanvas,
  onUndoTurn,
  surface = 'live',
  renderOrganicCards,
  className,
}: LiveChatProps) {
  const copy = useChatCopy();
  // Paused for non-payment (S5): the Live frame's pause, for every member; none outside a frame.
  const pause = useFramePause() ?? null;
  const paused = Boolean(pause);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const nav = useNavCopy();
  const locale = useChatLocale();
  const uiLocale = useLocale();
  const onLive = surface === 'live';
  const [sessionId, setSessionId] = useState<string>(() => requestedSessionId ?? newId());
  const hydrated = useHydrated();
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // While Jaina writes, nothing is sent (JS2 a, 2027-01-01): a question asked meanwhile waits in the
  // box, and what the person pointed at waits with it until they send it. Read at call time.
  const busyRef = useRef(false);
  const [held, setHeld] = useState<{ selection: LiveSelection; scope?: string } | null>(null);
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
      if (history.messages.length > 0) setMessagesRef.current(history.messages);
    });
  });
  const jaina = useJainaTurnChat({ sessionId, onNotice: turnResume.controller.onNotice });
  useTurnResume(turnResume, jaina, sessionId);

  // Read at send time, not captured: the index a turn answers at is how many user messages the
  // transcript holds when it is sent.
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const messagesRef = useRef(jaina.messages);
  messagesRef.current = jaina.messages;
  const setMessagesRef = useRef(jaina.setMessages);
  setMessagesRef.current = jaina.setMessages;
  const viewedRef = useRef(viewed);
  viewedRef.current = viewed;
  const canvasAtRef = useRef(canvasAt);
  canvasAtRef.current = canvasAt;

  useEffect(() => {
    onSessionChange?.(sessionId);
  }, [sessionId, onSessionChange]);

  // A conversation asked for (a reload, "Continue session", a thread picked on the Jaina page) is
  // rebuilt from its history once its id is the chat's; one minted here has none to read.
  const [restoring, setRestoring] = useState<string | null>(requestedSessionId);
  useEffect(() => {
    if (requestedSessionId && requestedSessionId !== sessionId) {
      setLines([]);
      setHeld(null);
      setSessionId(requestedSessionId);
      setRestoring(requestedSessionId);
      setOpen(true);
    }
    // Only a new requested id switches; the local id changing must not loop back here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedSessionId]);

  // Another brand is another conversation. The chat can stay mounted across a brand switch, and
  // its turns, its stream and its thread id all belong to the brand it was opened for.
  const brandRef = useRef(brandId);
  useEffect(() => {
    if (brandRef.current === brandId) return;
    brandRef.current = brandId;
    setLines([]);
    setHeld(null);
    setRestoring(null);
    setSessionId(newId());
  }, [brandId]);

  useEffect(() => {
    if (!restoring || restoring !== sessionId) return;
    let current = true;
    void fetchChatHistory({ brandId, adAccountId, sessionId: restoring }).then((history) => {
      // The person moved on, or already asked something here: what is on screen wins.
      if (!current || linesRef.current.some((line) => line.kind === 'turn')) return;
      setMessagesRef.current(history.messages);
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

  // The project tab the conversation makes creative in (useChatProject), read at send time.
  const projectRef = useRef<LiveProject | null>(null);

  /** The fields every request of this conversation carries. */
  const turnContext = useCallback(
    () => ({
      brandId,
      sessionId,
      timezone: browserTimezone(),
      locale: jainaTurnLocaleOf(uiLocale),
      weekStart: weekStartIso(),
      // The plan cards this chat draws (the portfolio card), on Live and on /chat alike.
      planKinds: DRAWN_PLAN_KINDS,
      ...(adAccountId ? { adAccountId } : {}),
      ...(projectRef.current ? { canvasRoom: canvasRoomOf(projectRef.current) } : {}),
    }),
    [adAccountId, brandId, sessionId, uiLocale],
  );

  const send = useCallback(
    (turn: ChatTurn) => {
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
      // the same rule on the canvas it reads). The Jaina page has no canvas: no live context.
      const { canvasId: onScreen, locked } = viewedRef.current;
      const canvasId = locked ? null : onScreen;
      const pointedAt = turn.selection?.moduleId;
      // The canvas as it stands is this turn's baseline; the turn before it stops collecting
      // modules now (what lands from here on is this turn's).
      const before = onLive ? canvasAtRef.current?.(canvasId) : undefined;
      setLines((current) =>
        current.map((line) => {
          if (line.kind !== 'turn') return line;
          if (line.id === turn.id)
            return {
              ...line,
              canvasId,
              redirected: locked && onScreen !== null,
              ...(before ? { before } : {}),
            };
          if (line.before && !line.moduleIds) {
            const held = canvasAtRef.current?.(line.canvasId ?? null)?.modules ?? [];
            return { ...line, moduleIds: turnModuleIds(held, sessionId, line.before.modules) };
          }
          return line;
        }),
      );
      const lastLeg = lastLegOfTranscript(messagesRef.current);
      void jaina.sendTurn({
        ...turnContext(),
        query: wire,
        displayText: turn.text,
        ...(onLive
          ? {
              live: {
                canvasId: onScreen,
                locale,
                ...(pointedAt && UUID.test(pointedAt) ? { selectedModuleId: pointedAt } : {}),
              },
            }
          : {}),
        ...(turn.selection ? { selection: turn.selection } : {}),
        ...(lastLeg ? { lastLeg } : {}),
        onDispatchError: () => updateTurn(turn.id, { status: 'failed', error: copy.failed }),
      });
    },
    [copy.failed, jaina, locale, onLive, sessionId, turnContext, updateTurn],
  );

  const ask = useCallback(
    (
      question: string,
      selection?: LiveSelection,
      scope?: string,
      references?: LiveChatReference[],
    ) => {
      // Paused for non-payment: Jaina waits for the payment (the notice above the box says so).
      if (pausedRef.current) return;
      if (busyRef.current) {
        // Nothing typed is lost: the question goes under what the box already holds.
        setText((typed) => (typed.trim() ? `${typed.trimEnd()}\n${question}` : question));
        if (selection) setHeld({ selection, ...(scope ? { scope } : {}) });
        setOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 0);
        return;
      }
      const turn: ChatTurn = {
        kind: 'turn',
        id: newId(),
        text: question,
        ...(selection ? { selection } : {}),
        ...(scope ? { scope } : {}),
        ...(references?.length ? { references } : {}),
        status: 'sent',
        index: jainaTurnCount(messagesRef.current),
      };
      setLines((current) => [...current, turn]);
      setOpen(true);
      send(turn);
      // Busy from this moment, not from the next render: a second ask in the same tick waits.
      busyRef.current = true;
    },
    [send, setOpen],
  );

  /** A card's answer (an organic approval or plan verdict): it continues the turn it belongs to. */
  const answerCard = useCallback(
    (input: {
      displayText: string;
      approvals?: Array<{ id: string; approved: boolean }>;
      planApproval?: OrganicPlanVerdict;
    }) => {
      void jaina.sendTurn({
        ...turnContext(),
        query: input.displayText,
        silent: true,
        ...(input.approvals ? { approvals: input.approvals } : {}),
        ...(input.planApproval ? { planApproval: input.planApproval } : {}),
      });
    },
    [jaina, turnContext],
  );

  // A creative dragged onto the chat, or sent with "Ask Jaina", waits above the composer.
  const chatReferences = useChatReferences(brandId, {
    onArrive: (focus) => {
      setOpen(true);
      if (focus) window.setTimeout(() => inputRef.current?.focus(), 0);
    },
  });

  const startFresh = useCallback(() => {
    setLines([]);
    setHeld(null);
    setSessionId(newId());
    onStartFresh?.();
  }, [onStartFresh]);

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
  const askFromChat = useCallback((question: string) => ask(question), [ask]);

  useEffect(() => {
    if (!prompt) return;
    ask(prompt.text);
    onPromptConsumed?.();
    // A prompt is consumed once, by its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt?.id]);

  useEffect(() => {
    if (!draft?.text) return;
    setText(draft.text);
    inputRef.current?.focus();
    // A draft is written once, by its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id]);

  const busy = jaina.status === 'submitted' || jaina.status === 'streaming';
  busyRef.current = busy;
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) onAnswered?.();
    wasBusy.current = busy;
  }, [busy, onAnswered]);
  const lastIndex = Math.max(
    -1,
    ...lines.flatMap((line) =>
      line.kind === 'turn' && line.status !== 'failed' ? [line.index] : [],
    ),
  );

  const answerOf = (turn: ChatTurn): TurnAnswer | null => {
    if (turn.status !== 'sent') return null;
    return jainaAnswer(jaina.messages, turn.index, {
      busy,
      isLastTurn: turn.index === lastIndex,
      ...(jaina.error ? { error: jaina.error.message } : {}),
    });
  };
  const turns = lines.filter((line): line is ChatTurn => line.kind === 'turn');
  const answers = new Map(turns.map((turn) => [turn.id, answerOf(turn)]));

  // Each creative proposal is drawn once, at the turn that filed its latest revision, against the
  // project tab whose room it names.
  const creativeTurns = turns.map(({ id }) => ({
    id,
    frames: answers.get(id)?.facts?.organic ?? [],
  }));
  const creativeReaders = useCreativeFrameReaders(creativeTurns);
  const creative = creativeCardsOf(creativeTurns, creativeReaders);
  /** The last answer asks which project tab: a later turn, or a tab chosen meanwhile, settles it. */
  const asking = turns.find((turn) => {
    const answer = answers.get(turn.id);
    if (!onLive || !answer || answer.streaming || turn.index !== lastIndex) return false;
    return asksForTab(answer.facts?.organic ?? [], creativeReaders);
  });
  const chatProject = useChatProject({
    brandId,
    sessionId,
    viewedCanvasId: viewed.canvasId,
    enabled: onLive,
    needed: creative.byTurn.size > 0,
    lastRoomId: creative.lastRoomId,
    onSelected: ({ project, created }) => {
      const answered = projectRef.current ? undefined : asking;
      projectRef.current = project;
      onOpenCanvas?.(project.canvasId);
      if (!answered) return;
      // The tab is the answer to Jaina's question: she goes on with what was asked.
      updateTurn(answered.id, { chosenTab: { name: project.name, created } });
      ask(copy.buildInTab(project.name));
    },
    onAdjust: (detail, project) => {
      setOpen(true);
      const start = copy.adjustCreative(detail.title, project?.name ?? null);
      setText((held) => (held.trim() ? held : start));
      window.setTimeout(() => {
        const input = inputRef.current;
        input?.focus();
        input?.setSelectionRange(input.value.length, input.value.length);
      }, 0);
    },
  });
  projectRef.current = chatProject.project;

  // The answer being written shares its progress with the canvas (5A): a part on its way says
  // on its placeholder what it is doing and how long it should take.
  const lastTurn = lines.findLast(
    (line): line is ChatTurn => line.kind === 'turn' && line.index === lastIndex,
  );
  const liveProgress = busy && lastTurn ? (answerOf(lastTurn)?.facts?.progress ?? null) : null;
  useEffect(() => {
    setActiveTurnProgress(liveProgress);
  });
  useEffect(() => () => setActiveTurnProgress(null), []);

  /** The ids a turn placed or updated on its canvas. */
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
    if (!onLive) return [];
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

  /** Only the latest turn can be taken back: an older one lies under what came after it. */
  const undoOf = (turn: ChatTurn, answer: TurnAnswer | null): (() => void) | undefined => {
    const { before } = turn;
    if (!onUndoTurn || !before || turn.undone || turn.index !== lastIndex) return;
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

  const organicCardsOf = (turn: ChatTurn, answer: TurnAnswer | null): ReactNode => {
    const frames = answer?.facts?.organic ?? [];
    const placed = creative.byTurn.get(turn.id) ?? [];
    const picker = turn.chosenTab ?? (turn === asking && !chatProject.project ? 'open' : null);
    const cards = frames.length > 0 ? organicSlotOf(turn, answer, frames) : null;
    if (placed.length === 0 && !picker) return cards;
    return (
      <>
        <CreativeCardSlot
          brandId={brandId}
          placed={placed}
          projects={chatProject.projects}
          picker={picker}
        />
        {cards}
      </>
    );
  };

  const organicSlotOf = (
    turn: ChatTurn,
    answer: TurnAnswer | null,
    frames: readonly OrganicFrame[],
  ): ReactNode => {
    if (!renderOrganicCards) return null;
    return renderOrganicCards({
      turnKey: turn.id,
      brandId,
      frames,
      streaming: answer?.streaming ?? false,
      busy,
      onApprove: (approvalId, approved) =>
        answerCard({
          displayText: approved ? 'approve' : 'deny',
          approvals: [{ id: approvalId, approved }],
        }),
      onPlanDecision: (decision, displayText) =>
        answerCard({ displayText, planApproval: decision }),
      onAsk: askFromChat,
    });
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const attached = chatReferences.references;
    const question = text.trim() || (attached.length ? referenceWords(locale).defaultQuestion : '');
    if (!question || busy || paused) return;
    setText('');
    chatReferences.clear();
    setHeld(null);
    ask(question, held?.selection, held?.scope, attached.length ? attached : undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.shiftKey) submit();
  };

  // Live draws no organic card: a conversation that carries some is read whole on the Jaina page.
  const cardsElsewhere =
    onLive &&
    !renderOrganicCards &&
    turns.some((turn) =>
      (answers.get(turn.id)?.facts?.organic ?? []).some((frame) => CARD_FRAME.test(frame.type)),
    );
  const from = onLive ? '/dashboard' : '/jaina';

  return (
    <div
      className={cn('relative flex h-full min-h-0 flex-col bg-background', className)}
      {...chatReferences.dropProps}
      data-testid="live-chat"
      data-surface={surface}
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
          {onOpenChange ? (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setOpen(false)}
              aria-label={copy.close}
              data-testid="live-chat-close"
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </header>

        <CallCiteProvider brandId={brandId}>
          <ol className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3.5 py-3.5" aria-live="polite">
            {lines.length === 0 ? (
              <li className="flex flex-col gap-4">
                <ChatGuide
                  copy={copy.guide}
                  disabled={busy || paused}
                  onAsk={(question) => ask(question)}
                />
                {emptyState}
              </li>
            ) : null}
            {lines.map((line) => {
              if (line.kind === 'note') {
                return (
                  <li
                    key={line.id}
                    className="flex items-center gap-2 text-xs text-muted-foreground"
                    data-testid="live-chat-note"
                    data-module-id={line.moduleId}
                  >
                    <span className="h-px flex-1 bg-border" aria-hidden="true" />
                    <span className="max-w-[80%] text-center">
                      <span className="font-medium">{copy.recipeNote}</span> ·{' '}
                      {say(line.note, locale)}
                    </span>
                    <span className="h-px flex-1 bg-border" aria-hidden="true" />
                  </li>
                );
              }
              const answer = answers.get(line.id) ?? null;
              const modules = receiptModules(line);
              return (
                <li
                  key={line.id}
                  className="flex flex-col gap-2"
                  data-testid="live-chat-turn"
                  data-status={line.status}
                >
                  {line.author ? (
                    <p
                      className="-mb-1 ml-auto px-1 font-medium text-muted-foreground text-xs"
                      data-testid="live-chat-asked-by"
                    >
                      {copy.askedBy(line.author.name)}
                    </p>
                  ) : null}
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
                  {line.selection && line.status === 'sent' && onLive ? (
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
                  ) : (
                    <Turn
                      answer={answer}
                      brandId={brandId}
                      turn={line}
                      modules={modules}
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
                      onUndo={onLive ? undoOf(line, answer) : undefined}
                      savedIn={savedInOf(line, modules)}
                      onAsk={askFromChat}
                      from={from}
                      organicCards={organicCardsOf(line, answer)}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </CallCiteProvider>

        {cardsElsewhere ? (
          <footer className="flex shrink-0 flex-wrap gap-3 border-t border-border px-3.5 py-2">
            <Link
              href={`/jaina?sessionId=${encodeURIComponent(sessionId)}`}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              data-testid="live-chat-open-full"
            >
              {copy.openInJaina}
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </Link>
          </footer>
        ) : null}
      </section>

      <DropOverlay active={chatReferences.dragging} locale={locale} />
      <ReferenceChips
        locale={locale}
        onRemove={chatReferences.remove}
        references={chatReferences.references}
      />
      {held ? (
        <div
          className="mx-3 mb-1.5 flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs"
          data-testid="live-chat-held"
        >
          <span className="min-w-0 flex-1 truncate">
            {copy.about} “{held.selection.title}”
            {held.selection.elements.length
              ? ` · ${held.selection.elements.map((element) => element.label).join(', ')}`
              : ''}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6"
            onClick={() => setHeld(null)}
            aria-label={copy.dropPointed}
            title={copy.dropPointed}
            data-testid="live-chat-held-remove"
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
      {chatProject.project ? (
        <p
          className="mx-3 mb-1.5 flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs"
          data-testid="live-chat-project"
          data-canvas-id={chatProject.project.canvasId}
        >
          <WandSparkles className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{copy.creativeTab(chatProject.project.name)}</span>
        </p>
      ) : null}
      {pause ? <ChatPausedNotice brandId={brandId} pause={pause} /> : null}
      <form
        onSubmit={submit}
        className="mx-3 mb-3 flex shrink-0 items-end gap-1.5 rounded-xl border border-border bg-background p-1.5 pl-2.5 focus-within:border-primary/60"
        data-testid="live-chat-form"
      >
        <span className="mb-2 flex shrink-0 items-center" aria-hidden="true">
          <Sparkles className="size-3.5 text-primary" />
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
          disabled={paused}
        />
        <PushToTalkButton
          brandId={brandId}
          language={locale === 'es' ? 'es' : 'en'}
          onTranscript={(spoken) =>
            setText((held) => (held.trim() ? `${held.trimEnd()} ${spoken}` : spoken))
          }
          disabled={busy || paused}
        />
        <Button
          type="submit"
          size="icon-sm"
          disabled={busy || paused || (!text.trim() && chatReferences.references.length === 0)}
          aria-label={busy ? copy.writing : copy.send}
          aria-busy={busy || undefined}
          title={busy ? copy.writing : undefined}
          data-testid="live-chat-send"
        >
          {busy ? (
            <Spinner
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
              data-testid="live-chat-send-busy"
            />
          ) : (
            <Send className="size-4" />
          )}
        </Button>
      </form>
    </div>
  );
}
