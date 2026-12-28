'use client';

import {
  CREATIVE_PREFERENCES_LEAD,
  isTerminalAgentRunStatus,
  type OrganicPerformanceSignal,
  type Skill,
} from '@continuum/contracts';
import { AnimatePresence } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Suggestion } from '@/components/ai-elements/suggestion';
import { ChatProvenanceBanner } from '@/components/chat/AgentInitiatorPill';
import {
  buildAgentAttachmentContext,
  buildInlineTextContextBlock,
  mergeAttachmentReferences,
} from '@/components/chat/attachmentReferences';
import type { Attachment } from '@/components/chat/attachments';
import { ChatTranscript } from '@/components/chat/ChatTranscript';
import { useCollapsibleConversations } from '@/components/chat/collapsibleConversations';
import { PromptInput } from '@/components/chat/prompt-input';
import { SessionContentTray } from '@/components/chat/SessionContentTray';
import { useChatAttachments } from '@/components/chat/useChatAttachments';
import { useEarlierHistory } from '@/components/chat/useEarlierHistory';
import { DocumentInspectorProvider } from '@/components/documents/inspector/DocumentInspectorProvider';
import { useCalendarRunStream } from '@/components/organic/hooks/useCalendarRunStream';
import { useOrganicAccountScope } from '@/components/organic/hooks/useOrganicAccountScope';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { useOrganicAgentStream } from '@/hooks/useOrganicAgentStream';
import { useSession } from '@/hooks/useSession';
import { useUiErrorMessage } from '@/i18n/errors';
import {
  fetchCreativeInsightSuggestions,
  fetchOrganicInsightSuggestions,
  fetchWhatChangedSuggestions,
  filterKpiSuggestions,
  insightFamilySuggestions,
  KPI_COMPUTED_INSIGHTS_FOLDER_KEY,
  KPI_INSIGHTS_FOLDER_KEY,
  KPI_METRICS_FOLDER_KEY,
  KPI_PACKS_FOLDER_KEY,
  KPI_WHAT_CHANGED_FOLDER_KEY,
  KPI_WHATS_WORKING_FOLDER_KEY,
  kpiSubfolderSuggestions,
  metricCatalogToKpiSuggestions,
  type OptimizationPackId,
  optimizationPackFolderSuggestions,
  optimizationPackToSuggestions,
} from '@/lib/agent/kpi-mentions';
import {
  fetchMediaLibraryFolders,
  fetchMediaMentionAssets,
  mediaAssetToMentionSuggestion,
  parseMediaFolderKey,
} from '@/lib/agent/media-mentions';
import { useAgentMentionQueueStore } from '@/lib/agent/mention-queue-store';
import {
  fetchOrganicPostMentionSuggestions,
  organicPostMentionRange,
} from '@/lib/agent/organic-post-mentions';
import type {
  AgentMentionProvider,
  AgentMentionReference,
  AgentMentionSuggestion,
} from '@/lib/agent-references';
import {
  isSessionStreaming,
  selectLiveRuns,
  selectRunForSession,
  useAgentRunStore,
} from '@/lib/agents/runStore';
import { getApiBaseUrl } from '@/lib/api/config';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { describeSkillForGeneration } from '@/lib/brands/generationConfigPresentation';
import {
  fetchOrganicSessionMessagePage,
  invalidateMessageCache,
  type OrganicSession,
  type OrganicSessionMessage,
} from '@/lib/organic/agent-sessions';
import { useGenerationSummaries } from '@/lib/organic/generationSummaries';
import { mapPlacementToDraft } from '@/lib/organic/mapPlacementToDraft';
import { selectQueued, useMessageQueue } from '@/lib/organic/messageQueue';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import { useBrandPrompts } from '@/lib/organic/prompts-api';
import { useBrandSkills } from '@/lib/organic/skills';
import { MAX_STEER_LENGTH, steerRun } from '@/lib/organic/steerRun';
import { useCalendarStore } from '@/lib/organic/store';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '@/StudioCanvas/types';
import { useCreativeWorkspace } from '../CreativeWorkspaceContext';
import { DisabledControl } from '../DisabledControl';
import { describeComposerBlock } from '../disabledReasons';
import type { OrganicCalendarDraft } from '../primitives/types';
import { CreativeProposalCard } from '../proposals/CreativeProposalCard';
import { AgentWorkingIndicator } from './AgentWorkingIndicator';
import { BackgroundWork } from './BackgroundWork';
import { CanvasDirection } from './CanvasDirection';
import { answersByQuestion } from './ClarificationChoices';
import { buildCanvasReference, getCanvasPreview } from './canvasMentions';
import { resolveConceptPreviewUrls } from './conceptPreview';
import { DraftTrayPreview } from './DraftTrayPreview';
import { deriveOrganicAnchors } from './deriveOrganicAnchors';
import { DirectionActions } from './direction/DirectionActions';
import { MessageRowBoundary } from './MessageRowBoundary';
import { OrganicMonitor } from './monitor/OrganicMonitor';
import { OrganicAccountScopeControls } from './OrganicAccountScope';
import {
  NO_ACTIVE_STAGES,
  OrganicMessageRow,
  type OrganicRowRunState,
  rowRunState,
  useStableRowActions,
} from './OrganicMessageRow';
import { OrganicSessionSidebar } from './OrganicSessionSidebar';
import { PromptPickerButton } from './PromptPickerButton';
import { plannerTurn } from './plannerTurn';
import { QueuedMessages } from './QueuedMessages';
import { type RestoredSession, restoreSessionFromMessages } from './restoreSession';
import { SkillPickerButton } from './SkillPickerButton';
import { organicSessionContent } from './sessionContent';
import { ToolApprovalCard } from './ToolApprovalCard';
import type {
  AgentJobState,
  ConversationMessage,
  PipelineCardState,
  PlanApprovalDecision,
  ToolApproval,
} from './types';
import type { ChatSelection } from './useChatDrag';
import { initialPanelState, panelReducer } from './useOrganicAgentReducer';
import { useOrganicSessions } from './useOrganicSessions';
import { useProjectedRun } from './useProjectedRun';
import { useTranscriptShape } from './useTranscriptShape';
import { WorkingContext } from './working/WorkingContext';

/** Top-level @-menu folders (order is display order). Nested children drill via keys. */

const SKILLS_BRAND_FOLDER_KEY = 'folder:Skills:Brand';
const SKILLS_LIBRARY_FOLDER_KEY = 'folder:Skills:Library';
const MEDIA_CANVAS_FOLDER_KEY = 'folder:Media:Canvas';
const MEDIA_LIBRARY_FOLDER_KEY = 'folder:Media:Library';
const SIGNALS_TRENDS_FOLDER_KEY = 'folder:Signals:Trends';
const SIGNALS_EVENTS_FOLDER_KEY = 'folder:Signals:Events';
const SIGNALS_QUESTIONS_FOLDER_KEY = 'folder:Signals:Questions';

type OrganicAgentPanelProps = {
  brandId: string;
  platformAccountIds: Record<string, string>;
  mentionContext?: OrganicAgentMentionContext;
  initialSessionId?: string | null;
};

export type OrganicAgentMentionContext = {
  generationId?: string;
  weekStartDate?: string;
  trends: Array<{
    id: string;
    title: string;
    description?: string;
    relevanceToBrand?: string;
    source?: string;
    isSelected?: boolean;
  }>;
  events: Array<{
    id: string;
    title: string;
    date?: string;
    description?: string;
    opportunity?: string;
    isSelected?: boolean;
  }>;
  questions: Array<{
    id: string;
    question: string;
    niche?: string;
    socialPlatform?: string;
    contentTypeSuggestion?: string;
    whyRelevant?: string;
    isSelected?: boolean;
  }>;
  documents?: Array<{
    id: string;
    name: string;
    kind: string | null;
    text_excerpt: string | null;
  }>;
};

// Lane-neutral on purpose. The old example ("Plan me 3 posts this week on the beauty trend")
// was an EXECUTE-lane instruction in English shown to every brand, which primed generation
// even when the reader only wanted to know how last week went.
const STARTER_PROMPT_LABELS = [
  'starterPlanWeek',
  'starterAeo',
  'starterTrending',
  'starterReel',
] as const;

// The reader's BCP-47 locale, so the agent replies in the language they are working in.
// Undefined outside the browser and on the rare UA that omits it — the Backend field is
// optional, so omitting it is a valid request rather than something to fake a default for.
function resolveLocale(): string | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return navigator.language || undefined;
}

function matchesMentionQuery(query: string, values: Array<string | null | undefined>) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  return values.some((value) => value?.toLowerCase().includes(normalized));
}

function createOrganicSuggestion(
  reference: AgentMentionReference,
  options: {
    key: string;
    group: string;
    description?: string;
    badge?: string;
    preview?: AgentMentionSuggestion['preview'];
  },
): AgentMentionSuggestion {
  return {
    key: options.key,
    label: reference.label,
    type: reference.type,
    source: reference.source,
    group: options.group,
    description: options.description,
    badge: options.badge,
    reference,
    preview: options.preview,
  };
}

export function organicDraftToMentionSuggestion(
  draft: OrganicCalendarDraft,
  options: { dayId?: string; dateLabel?: string; isSelected?: boolean; location?: string } = {},
): AgentMentionSuggestion {
  const backendDraftId = draft.backendDraftId ?? draft.id;
  const media = draft.mediaSuggestion;
  const previewUrl = media?.signedUrl || media?.assetUrl || media?.url;
  const reference = {
    id: backendDraftId,
    type: 'draft' as const,
    label: draft.title || draft.summary || backendDraftId,
    source: 'organic' as const,
    metadata: {
      draftId: backendDraftId,
      ...(previewUrl && /^https?:\/\//i.test(previewUrl)
        ? {
            previewUrl,
            previewKind:
              media?.kind === 'video' ||
              media?.mimeType?.startsWith('video/') ||
              /\.(mp4|webm|mov)(\?|$)/i.test(previewUrl)
                ? 'video'
                : 'image',
          }
        : {}),
      backendDraftId,
      status: draft.status,
      ...(options.location ? { location: options.location } : {}),
      ...(options.dayId ? { dayId: options.dayId } : {}),
      ...(options.dateLabel ? { dateLabel: options.dateLabel } : {}),
      timeLabel: draft.timeLabel,
      platforms: draft.platforms,
      seedTrendId: draft.seedTrendId,
      summary: draft.summary,
      title: draft.title,
      captionPreview: draft.captionPreview?.slice(0, 240),
      format: draft.format,
      isSelected: options.isSelected ?? false,
    },
  } satisfies AgentMentionReference;
  const description = [options.dateLabel, draft.timeLabel, draft.platforms.join(', '), draft.status]
    .filter(Boolean)
    .join(' · ');

  return createOrganicSuggestion(reference, {
    key: `draft:${backendDraftId}`,
    group: 'Drafts',
    description,
    badge: options.isSelected ? 'selected' : draft.status,
  });
}

function skillToMentionSuggestion(skill: Skill, group = 'Skills'): AgentMentionSuggestion {
  return createOrganicSuggestion(
    {
      id: skill.id,
      type: 'skill',
      // The @-mention token renders the stable slug (no spaces); resolution is by
      // skill id (metadata.skillId), never by this label. Template ids resolve
      // server-side via the widened getSkillsByIds (brand OR global template).
      label: skill.slug ?? skill.name,
      source: 'organic',
      metadata: {
        skillId: skill.id,
        kind: skill.kind,
        slug: skill.slug,
      },
    },
    {
      key: `skill:${skill.id}`,
      group,
      description: describeSkillForGeneration(skill),
      badge: 'skill',
    },
  );
}

function canvasNodeToMentionSuggestion(node: StudioNode, roomId?: string): AgentMentionSuggestion {
  const preview = getCanvasPreview(node);
  return createOrganicSuggestion(buildCanvasReference(node, roomId), {
    key: `canvas:${node.id}`,
    group: 'Canvas',
    description: [node.type, preview?.kind].filter(Boolean).join(' · '),
    badge: 'canvas',
    preview,
  });
}

export function OrganicAgentPanel({
  brandId,
  platformAccountIds,
  mentionContext,
  initialSessionId,
}: OrganicAgentPanelProps) {
  const formatUiError = useUiErrorMessage();
  const uiText = useTranslations('organic');
  const libraryText = useTranslations('library');
  const libraryTextRef = useRef(libraryText);
  useEffect(() => {
    libraryTextRef.current = libraryText;
  }, [libraryText]);
  const ROOT_MENTION_FOLDERS: Array<{
    key: string;
    label: string;
    type: AgentMentionSuggestion['type'];
    childrenLabel: string;
  }> = [
    {
      key: 'folder:Brain',
      label: uiText('brain_7e4d5c4'),
      type: 'document',
      childrenLabel: uiText('brand_documents_7bc955e'),
    },
    {
      key: 'folder:Skills',
      label: uiText('skills_66d0f52'),
      type: 'skill',
      childrenLabel: uiText('brand_skills_library_93c7a91'),
    },
    {
      key: 'folder:Media',
      label: uiText('media_d357175'),
      type: 'media_asset',
      childrenLabel: uiText('canvas_media_library_9b64ef9'),
    },
    // Trends + events + questions share one nest (planner/signal surface).
    {
      key: 'folder:Signals',
      label: uiText('signals_88b01c8'),
      type: 'trend',
      childrenLabel: uiText('trends_events_questions_0299703'),
    },
    {
      key: 'folder:Drafts',
      label: uiText('drafts_f592e6a'),
      type: 'draft',
      childrenLabel: uiText('scheduled_backlog_4370be4'),
    },
    {
      key: 'folder:Published',
      label: uiText('published_2ef42ec'),
      type: 'organic_post',
      childrenLabel: uiText('published_posts_from_this_brand_4f8fffc'),
    },
    {
      key: 'folder:KPIs',
      label: uiText('kpis_5bfb147'),
      type: 'kpi',
      childrenLabel: uiText('metrics_what_s_working_insights_976228d'),
    },
  ];

  // Contexto and Publicar en, resolved against this brand's publish accounts. Every turn sends
  // both; a context change never moves a destination.
  const accountScope = useOrganicAccountScope(brandId, platformAccountIds);
  const accountScopeRequest = accountScope.request;
  const researchAccountIds = accountScopeRequest.platformAccountIds as Record<string, string>;
  const [state, dispatch] = useReducer(panelReducer, undefined, initialPanelState);
  const { show } = useToast();
  const { attachRun } = useCalendarRunStream();
  const requestCalendarRefetch = useCalendarStore((s) => s.requestCalendarRefetch);
  const handleCalendarDraftSignal = useCallback(() => {
    // Fetch-all reload pulls in the new draft wherever it landed.
    requestCalendarRefetch();
  }, [requestCalendarRefetch]);
  const { start, startControl, reattach, cancel, detach, isStreaming, liveRunId } =
    useOrganicAgentStream(dispatch, {
      onRunStarted: attachRun,
      onCalendarDraftSignal: handleCalendarDraftSignal,
    });

  // Render a turn that was already in flight when we got here — you sent a message,
  // navigated away, and came back. The app-level store kept tailing the run the whole time;
  // this folds its frames into the transcript. Without it the panel hydrates from history,
  // which has no assistant message yet (that is only persisted when the run ENDS), and shows
  // a question with no answer and no sign anything is happening.
  useProjectedRun({
    brandId,
    sessionId: state.sessionId,
    dispatch,
    isHydrated: state.isHydrated,
    liveRunId,
    isReading: isStreaming,
  });

  // Per-VIEWED-session, from the app-level store: true whenever the conversation on screen has a
  // run in flight, whether this reader owns it (local `isStreaming`) or it is a projected run:
  // one we returned to, or one the agent started itself. Other sessions stay usable meanwhile.
  const viewedSessionStreaming = useAgentRunStore(isSessionStreaming(state.sessionId ?? ''));
  const composerBusy = isStreaming || viewedSessionStreaming;

  // Suppress the completion toast for the conversation the user is actually watching.
  const setViewingSession = useAgentRunStore((s) => s.setViewingSession);
  useEffect(() => {
    setViewingSession(state.sessionId);
    return () => setViewingSession(null);
  }, [state.sessionId, setViewingSession]);
  const { user } = useSession();
  const addDraft = useCalendarStore((s) => s.addDraft);
  const upsertGeneration = useCalendarStore((s) => s.upsertGeneration);
  const clearGenerations = useCalendarStore((s) => s.clearGenerations);
  const calendarDays = useCalendarStore((s) => s.days);
  const backlogDrafts = useCalendarStore((s) => s.backlogDrafts);
  const selectedDraftId = useCalendarStore((s) => s.selectedDraftId);
  const selectedTrendIds = useCalendarStore((s) => s.selectedTrendIds);
  // A node drag changes positions every frame. Mention data changes only with the node's content.
  const canvasRoom = useStudioStore((state) => state.activeRoomId);
  const selectMentions = useMemo(() => {
    const cache = new WeakMap<
      StudioNode['data'],
      { id: string; type: StudioNode['type']; suggestion: AgentMentionSuggestion }
    >();
    return (state: ReturnType<typeof useStudioStore.getState>) =>
      state.nodes.map((node) => {
        const previous = cache.get(node.data);
        if (previous && previous.id === node.id && previous.type === node.type)
          return previous.suggestion;
        const suggestion = canvasNodeToMentionSuggestion(node, canvasRoom);
        cache.set(node.data, { id: node.id, type: node.type, suggestion });
        return suggestion;
      });
  }, [canvasRoom]);
  const canvasSuggestions = useStudioStore(useShallow(selectMentions));
  const creative = useCreativeWorkspace();
  const chatTarget = creative?.chatTarget;
  const [guidance, setGuidance] = useState<{ owner: string; rules: string[] } | null>(null);
  const owner = JSON.stringify([brandId, user?.id]);
  const [performance, setPerformance] = useState<{
    owner: string;
    signals: OrganicPerformanceSignal[];
  }>();
  const onSignals = useCallback(
    (signals: OrganicPerformanceSignal[]) => {
      setPerformance((prev) =>
        prev?.owner === owner && JSON.stringify(prev.signals) === JSON.stringify(signals)
          ? prev
          : { owner, signals },
      );
    },
    [owner],
  );
  const acceptGuidance = useCallback((rules: string[]) => setGuidance({ owner, rules }), [owner]);
  const preferences =
    guidance?.owner === owner && guidance.rules.length
      ? CREATIVE_PREFERENCES_LEAD + JSON.stringify(guidance.rules).slice(0, 1200)
      : '';
  const discussion = useRef<{ sessionId: string; assignmentId: string; text: string } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const plannerSelection = useCalendarStore((state) => state.selectedDraftIds);
  const selectedDrafts = useMemo(() => {
    if (!plannerSelection?.length) return [];
    const ids = new Set(plannerSelection);
    return [...calendarDays.flatMap((day) => day.slots), ...backlogDrafts].filter((draft) =>
      ids.has(draft.id),
    );
  }, [plannerSelection, calendarDays, backlogDrafts]);
  const handleEnrichDraftFromChat = useCallback(
    (draftId: string) => {
      const brief = uiText('creativeDraftBlueprint', { draftId });
      if (creative) creative.requestCreative(brief);
      else setQueuedPromptText(brief);
    },
    [creative, uiText],
  );
  const handleGenerateMediaFromChat = useCallback(
    (draftId: string, format: string) => {
      const brief = uiText('creativeDraftBrief', { draftId, format: format || 'post' });
      if (creative) creative.requestCreative(brief);
      else setQueuedPromptText(brief);
    },
    [creative, uiText],
  );
  const handleRetryJobFromChat = useCallback(
    (jobId: string) => {
      const draftId = state.pipeline[jobId]?.draftId ?? state.jobs[jobId]?.draftId;
      const brief = draftId
        ? uiText('creativeDraftBlueprint', { draftId })
        : uiText('creativeRetry', { jobId });
      if (creative) creative.requestCreative(brief);
      else setQueuedPromptText(brief);
    },
    [creative, state.jobs, state.pipeline, uiText],
  );

  const {
    all: allBrandSkills,
    skills: brandSkills,
    templates: brandSkillTemplates,
    refresh: refreshBrandSkills,
    isError: brandSkillsError,
  } = useBrandSkills(brandId);
  const { prompts: brandPrompts, isError: brandPromptsError } = useBrandPrompts(brandId);
  const [queuedMentionSuggestions, setQueuedMentionSuggestions] = useState<
    AgentMentionSuggestion[]
  >([]);
  // A picked prompt is TEXT, not a reference — it goes into the editor for the user to
  // edit, where a picked skill goes onto the wire as a resolvable chip.
  const [queuedPromptText, setQueuedPromptText] = useState<string | null>(null);
  const { isCollapsed: isSidebarCollapsed, toggle: toggleSidebarCollapsed } =
    useCollapsibleConversations('organic:conversations-collapsed');
  // Dashboard pin queue (What's Working / KPI strip / packs) drains into the same
  // channel SkillPicker and Media "Use" already use.
  const mentionQueueLength = useAgentMentionQueueStore((s) => s.queue.length);
  useEffect(() => {
    if (mentionQueueLength === 0) return;
    const drained = useAgentMentionQueueStore.getState().consume();
    if (drained.length === 0) return;
    setQueuedMentionSuggestions((current) => {
      const seen = new Set(current.map((s) => s.key));
      const merged = [...current];
      for (const item of drained) {
        if (seen.has(item.key)) continue;
        seen.add(item.key);
        merged.push(item);
      }
      return merged;
    });
  }, [mentionQueueLength]);
  const syncedJobsRef = useRef(new Set<string>());
  const newSessionIdRef = useRef<string | null>(null);
  const prepareBrief = useCallback((text: string, refs?: AgentMentionSuggestion[]) => {
    if (text) setQueuedPromptText(text);
    if (refs?.length) setQueuedMentionSuggestions((existing) => [...existing, ...refs]);
  }, []);
  const preparingTurn = useRef(false);
  // The answer's first words should not wait for the renderer's own download.
  useEffect(() => {
    void import('@/components/ui/SafeMarkdown').catch(() => undefined);
  }, []);
  const refreshDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    sessions,
    isLoadingSessions,
    isLoadingMessages,
    activeSessionId,
    activeSessionIsNew,
    archived,
    startNewSession,
    openSession,
    selectSession,
    refreshSessions,
    archiveSession,
    restoreSession,
    loadArchived,
    deleteSession,
    searchSessions,
    updateSessionTags,
  } = useOrganicSessions(brandId, user?.id ?? null, initialSessionId);

  const { bindSession, refresh, prepareTurn, brief, setBrief } = creative ?? {};
  useEffect(() => {
    if (activeSessionId) bindSession?.(activeSessionId);
  }, [activeSessionId, bindSession]);
  useEffect(() => {
    if (brief) {
      setQueuedPromptText(brief);
      setBrief?.('');
    }
  }, [brief, setBrief]);
  const attachments = useChatAttachments({ brandId, sessionId: activeSessionId });

  // Provenance header: an AI-initiated session links back to the run that started it.
  const activeSession = useMemo(
    () => sessions.find((session) => session.sessionId === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  const transcript = useTranscriptShape(state.messages, state.streamingMessageId);
  const answers = useMemo(
    () =>
      answersByQuestion(
        transcript,
        uiText('clarificationCorrection', { question: '{question}', reply: '{reply}' }),
      ),
    [transcript, uiText],
  );
  const anchors = useMemo(
    () => deriveOrganicAnchors(transcript, state.pipeline, uiText),
    [transcript, state.pipeline, uiText],
  );
  const sessionContent = useMemo(
    () =>
      organicSessionContent(state.pipeline, state.jobs, {
        group: uiText('this_session_6da6530'),
        draft: (details) => uiText('sessionDraftChipLabel', { details: details || 'none' }),
      }),
    [state.pipeline, state.jobs, uiText],
  );

  // A restored page carries more than messages: the cards and bulk runs it replays have to reach
  // the reducer too, whether the page is the first one or an older one paged in behind the cursor.
  const applyRestoredCards = useCallback((restored: RestoredSession) => {
    restored.pipelineCards.forEach((card) => dispatch({ type: 'PIPELINE_CARD', card }));
    restored.bulkRuns.forEach((run) => dispatch({ type: 'BULK_RUN_START', run }));
    // After the cards, so persisted terminal job frames reconcile onto the freshly
    // seeded cards — a reload used to discard them and leave finished cards spinning.
    restored.jobUpdates.forEach((job) => dispatch({ type: 'JOB_UPDATE', job }));
  }, []);

  // The session id is an ARGUMENT, not a closure read: this lands after an await, and reading
  // the current activeSessionId here would file a page under whichever session the user had
  // switched to in the meantime.
  const hydrateSessionPage = useCallback(
    (sessionId: string, messages: OrganicSessionMessage[]) => {
      const restored = restoreSessionFromMessages(messages);
      dispatch({ type: 'SESSION_SWITCH', sessionId, messages: restored.messages });
      applyRestoredCards(restored);
    },
    [applyRestoredCards],
  );

  const prependEarlierPage = useCallback(
    (messages: OrganicSessionMessage[]) => {
      const restored = restoreSessionFromMessages(messages);
      dispatch({ type: 'PREPEND_MESSAGES', messages: restored.messages });
      applyRestoredCards(restored);
    },
    [applyRestoredCards],
  );

  const { hasEarlier, isLoadingEarlier, loadEarlier, setEarlierCursor } =
    useEarlierHistory<OrganicSessionMessage>({
      fetchPage: useCallback(
        async (cursor) => {
          if (!activeSessionId) return null;
          const page = await fetchOrganicSessionMessagePage(activeSessionId, brandId, cursor);
          return { items: page.messages, nextCursor: page.nextCursor };
        },
        [activeSessionId, brandId],
      ),
      applyPage: prependEarlierPage,
    });

  // Hydrate the transcript for whichever session the sessions hook settled on.
  //
  // History is BEST EFFORT and the live transcript outranks it. A locally minted session has
  // no server row yet, so fetching it returns an empty page that used to wipe anything typed
  // while it was in flight; a fetch still running when the user switches away must not land
  // in the new session's transcript either.
  useEffect(() => {
    const sessionId = activeSessionId;
    if (!sessionId) return;

    if (activeSessionIsNew) {
      // Nothing to restore, but the reducer still needs the session bound and marked
      // hydrated — the projected-run fold and the jobs hydration both wait on that.
      dispatch({ type: 'SESSION_SWITCH', sessionId, messages: [] });
      setEarlierCursor(null);
      return;
    }

    let cancelled = false;
    selectSession(sessionId)
      .then((page) => {
        if (cancelled) return;
        hydrateSessionPage(sessionId, page.messages);
        setEarlierCursor(page.nextCursor);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeSessionId, activeSessionIsNew, selectSession, hydrateSessionPage, setEarlierCursor]);

  // Converge this session's jobs + inline pipeline cards to the durable job rows.
  // The worker emits its ui.pipeline_card frames minutes after the chat stream
  // closes, so an OPEN chat only converges through this brand-wide summaries feed
  // (React Query cache shared with the ticker; Realtime invalidation + a polling
  // refetch while jobs run keep it fresh). The reducer ignores summaries for jobs
  // this session doesn't know.
  // Keep the recovery poll alive while THIS client still shows in-flight work — the
  // server-side running count alone turns the poll off exactly when a card is stale
  // against an already-terminal row, which is the stuck state the poll exists to fix.
  const hasLocalInflight = useMemo(
    () =>
      Object.values(state.pipeline).some((card) => card.status === 'running') ||
      Object.values(state.jobs).some(
        (job) => job.status === 'queued' || job.status === 'running',
      ) ||
      Object.values(state.planItemStatus).some((status) => status === 'executing'),
    [state.pipeline, state.jobs, state.planItemStatus],
  );
  const { summaries: generationSummaries } = useGenerationSummaries(brandId, hasLocalInflight);
  useEffect(() => {
    if (generationSummaries.length === 0) return;
    dispatch({ type: 'SYNC_GENERATION_SUMMARIES', summaries: generationSummaries });
  }, [generationSummaries]);

  // Rehydrate jobs from previous session — skip for new unsaved sessions
  useEffect(() => {
    if (!state.sessionId) return;
    if (state.sessionId === newSessionIdRef.current) return;
    const sessionId = state.sessionId;
    getBrowserAccessToken()
      .then((token) => {
        if (!token) return dispatch({ type: 'HYDRATE_JOBS', jobs: [] });
        return fetch(
          `${getApiBaseUrl()}/api/organic/agent/sessions/${sessionId}/jobs?brand_id=${encodeURIComponent(brandId)}&limit=50`,
          { headers: { Authorization: `Bearer ${token}` } },
        )
          .then((res) => (res.ok ? (res.json() as Promise<unknown>) : ([] as unknown)))
          .then((payload) => {
            const jobs = normalizeHydratedJobs(payload);
            dispatch({ type: 'HYDRATE_JOBS', jobs });
          });
      })
      .catch(() => dispatch({ type: 'HYDRATE_JOBS', jobs: [] }));
  }, [state.sessionId, brandId]);

  // Sync completed jobs into the calendar store
  useEffect(() => {
    for (const job of Object.values(state.jobs)) {
      if (
        job.status === 'completed' &&
        job.placement &&
        job.draftId &&
        !syncedJobsRef.current.has(job.jobId)
      ) {
        syncedJobsRef.current.add(job.jobId);
        addDraft(job.placement.schedule.dayId, mapPlacementToDraft(job.placement, job.draftId));
      }
    }
  }, [state.jobs, addDraft]);

  // Mirror live job + pipeline state into the shared calendar store so the
  // shell-wide in-flight feed can render status/progress/preview from any
  // organic tab. The reducer stays the source of truth; this is a projection.
  useEffect(() => {
    for (const job of Object.values(state.jobs)) {
      const pipe = state.pipeline[job.jobId];
      upsertGeneration({
        jobId: job.jobId,
        planItemId: pipe?.planItemId ?? job.placement?.placementId ?? null,
        platform: job.platform ?? pipe?.platform ?? null,
        scheduledAt: job.scheduledAt ?? null,
        status: job.status,
        stage: job.stage ?? pipe?.currentStage ?? null,
        pct: pipe?.pct ?? null,
        previewUrl: resolveConceptPreviewUrls(pipe?.preview)[0] ?? null,
        quality: typeof pipe?.quality?.overallScore === 'number' ? pipe.quality.overallScore : null,
        draftId: job.draftId ?? pipe?.draftId ?? null,
        error: job.error?.message ?? pipe?.error?.message ?? null,
      });
    }
    // Pipeline cards without a matching job (for example, concept-card copy creation).
    for (const pipe of Object.values(state.pipeline)) {
      if (state.jobs[pipe.jobId]) continue;
      upsertGeneration({
        jobId: pipe.jobId,
        planItemId: pipe.planItemId ?? null,
        platform: pipe.platform ?? null,
        status: pipe.status,
        stage: pipe.currentStage ?? null,
        pct: pipe.pct ?? null,
        previewUrl: resolveConceptPreviewUrls(pipe.preview)[0] ?? null,
        quality: typeof pipe.quality?.overallScore === 'number' ? pipe.quality.overallScore : null,
        draftId: pipe.draftId ?? null,
        error: pipe.error?.message ?? null,
      });
    }
  }, [state.jobs, state.pipeline, upsertGeneration]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      // Release the local reader before switching — the run it was streaming keeps executing
      // (Backend + app-level store) and useProjectedRun reattaches on return. Not detaching
      // would let the old session's frames land in the freshly switched transcript.
      detach();
      clearGenerations();
      dispatch({ type: 'LOAD_MESSAGES_START' });
      // The hydration effect fetches the page for whichever session is open.
      openSession(sessionId);
    },
    [detach, openSession, clearGenerations],
  );

  const debouncedRefreshSessions = useCallback(() => {
    if (refreshDebounceRef.current) clearTimeout(refreshDebounceRef.current);
    refreshDebounceRef.current = setTimeout(() => {
      void refreshSessions();
    }, 300);
  }, [refreshSessions]);

  // A turn ended in the conversation on screen, whoever was reading it: a turn the agent started
  // itself changes the proposal, the history and the list exactly as one sent from here does.
  const watchedTurn = useRef<string | null>(null);
  useEffect(() => {
    const sessionId = state.sessionId;
    if (composerBusy) {
      watchedTurn.current = sessionId;
      return;
    }
    const ended = watchedTurn.current;
    watchedTurn.current = null;
    if (!ended || ended !== sessionId) return;
    void refresh?.();
    invalidateMessageCache(ended);
    debouncedRefreshSessions();
  }, [composerBusy, state.sessionId, refresh, debouncedRefreshSessions]);

  const handleNewSession = useCallback(() => {
    // Detach the local reader (see handleSelectSession): the in-flight run lives on and can be
    // returned to from its session row.
    detach();
    clearGenerations();
    const id = startNewSession();
    newSessionIdRef.current = id;
    dispatch({ type: 'SESSION_SWITCH', sessionId: id, messages: [] });
  }, [detach, startNewSession, clearGenerations]);

  const openSessionId = state.sessionId ?? activeSessionId;

  const handleRestoreSession = useCallback(
    async (session: OrganicSession) => {
      try {
        await restoreSession(session);
      } catch (error) {
        show({
          title: uiText('restoreFailed'),
          description: formatUiError(error),
          variant: 'error',
        });
      }
    },
    [restoreSession, show, uiText, formatUiError],
  );

  // Allowed while it works: the run finishes and its answer is kept, out of the way.
  const handleArchiveSession = useCallback(
    async (session: OrganicSession) => {
      const { sessionId } = session;
      const wasOpen = openSessionId === sessionId;
      if (wasOpen) handleNewSession();
      try {
        await archiveSession(session);
      } catch (error) {
        show({
          title: uiText('archiveFailed'),
          description: formatUiError(error),
          variant: 'error',
        });
        return;
      }
      show({
        title: uiText('conversationArchived'),
        dedupeKey: `archived:${sessionId}`,
        action: {
          label: uiText('archiveUndo'),
          onClick: () => {
            void handleRestoreSession(session);
            if (wasOpen) handleSelectSession(sessionId);
          },
        },
      });
    },
    [
      openSessionId,
      archiveSession,
      handleNewSession,
      handleRestoreSession,
      handleSelectSession,
      show,
      uiText,
      formatUiError,
    ],
  );

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      if (!window.confirm(uiText('delete_this_conversation_this_cannot_be_undon_3b1a3c1'))) return;
      try {
        await deleteSession(sessionId);
      } catch (error) {
        show({
          title: uiText('could_not_delete_the_conversation_please_try_4f3baca'),
          description: formatUiError(error),
          variant: 'error',
        });
        return;
      }
      // If the open conversation was removed, reset to a fresh empty session.
      if (openSessionId === sessionId) handleNewSession();
    },
    [openSessionId, deleteSession, handleNewSession, show, uiText, formatUiError],
  );

  const queued = useMessageQueue(selectQueued(openSessionId));
  const queueMessage = useMessageQueue((queue) => queue.add);
  const takeQueued = useMessageQueue((queue) => queue.take);
  const holdQueued = useMessageQueue((queue) => queue.hold);
  const releaseQueued = useMessageQueue((queue) => queue.release);

  // Words go straight to the turn that is working. Files and references need a turn of their
  // own, and so does anything the turn can no longer read: those wait for it to end.
  const sendWhileWorking = useCallback(
    (sessionId: string, text: string, files: Attachment[], references: AgentMentionReference[]) => {
      const wait = () => queueMessage(sessionId, { text, attachments: files, references });
      const store = useAgentRunStore.getState();
      const run = (
        isStreaming && liveRunId ? store.runs[liveRunId] : selectRunForSession(sessionId)(store)
      )?.run;
      const steerable =
        run &&
        !isTerminalAgentRunStatus(run.status) &&
        files.length === 0 &&
        references.length === 0 &&
        text.length <= MAX_STEER_LENGTH;
      if (!steerable) {
        wait();
        return;
      }
      const messageId = crypto.randomUUID();
      dispatch({ type: 'STEER', content: text, messageId });
      steerRun(run.runId, text).then(
        (serverId) => {
          if (serverId) {
            dispatch({ type: 'ADOPT_USER_MESSAGE_ID', clientId: messageId, serverId });
            return;
          }
          dispatch({ type: 'DISCARD_MESSAGE', messageId });
          wait();
        },
        () => {
          dispatch({ type: 'DISCARD_MESSAGE', messageId });
          setQueuedPromptText(text);
          show({
            title: uiText('steerFailed'),
            description: uiText('steerFailedDetail'),
            variant: 'error',
          });
        },
      );
    },
    [isStreaming, liveRunId, queueMessage, show, uiText],
  );

  const handleSubmit = useCallback(
    async (
      value: string,
      submittedAttachments: Attachment[] = [],
      references: AgentMentionReference[] = [],
      fromQueue = false,
    ) => {
      const currentSessionId = openSessionId;
      const content = value.trim();
      if (!content || !currentSessionId) return false;
      // Read from the store, not the render: a turn the agent started a moment ago counts.
      if (
        isStreaming ||
        preparingTurn.current ||
        isSessionStreaming(currentSessionId)(useAgentRunStore.getState())
      ) {
        sendWhileWorking(currentSessionId, content, submittedAttachments, references);
        return true;
      }

      const messageId = crypto.randomUUID();
      const attachmentContext = buildAgentAttachmentContext(submittedAttachments, 'organic');
      const resolvedReferences = mergeAttachmentReferences(
        references,
        submittedAttachments,
        'organic',
      );
      const images = attachmentContext.attachments;
      // Documents stay OUT of `images`. That field means pixels; the Backend resolves a
      // document to its chunks from the `document` reference instead.
      const documents = attachmentContext.documents;
      // Same shape the backend persists on the user turn, so the live transcript and a resumed one
      // render the attachment identically.
      const metadata =
        resolvedReferences.length > 0 || images.length > 0 || documents.length > 0
          ? {
              references: resolvedReferences,
              ...(images.length > 0 ? { attachments: images } : {}),
              ...(documents.length > 0 ? { documents } : {}),
            }
          : undefined;

      // Shown before the canvas is saved: a save takes a round trip or more, and until then the
      // composer was empty and the transcript unchanged.
      dispatch({ type: 'SUBMIT_USER_MESSAGE', content, messageId, metadata });
      if (prepareTurn) {
        preparingTurn.current = true;
        let ready = false;
        try {
          ready = await prepareTurn(currentSessionId);
        } finally {
          preparingTurn.current = false;
          if (!ready) {
            dispatch({ type: 'WITHDRAW_USER_MESSAGE', messageId });
            // A queued message goes back to the queue whole, with its files.
            if (!fromQueue) setQueuedPromptText(value);
          }
        }
        if (!ready) return false;
      }

      // Pasted text rides the wire message only, as Jaina's wireQuery does: the transcript
      // keeps what the user typed, the model reads the whole paste instead of chunks.
      const selected = discussion.current;
      const assignmentId =
        selected?.sessionId === currentSessionId && content.includes(selected.text)
          ? selected.assignmentId
          : undefined;
      discussion.current = null;
      const pasted = buildInlineTextContextBlock(attachmentContext.inlineTexts);
      start({
        brandId,
        sessionId: currentSessionId,
        messages: [
          {
            id: messageId,
            role: 'user' as const,
            content: [content, pasted, preferences].filter(Boolean).join('\n\n'),
            metadata,
          },
        ],
        references: resolvedReferences,
        ...plannerTurn(brandId),
        locale: resolveLocale(),
        accountScope: accountScopeRequest,
        images,
        documents,
        // Scopes which ephemeral documents this turn may resolve. Derived from the
        // session, never from anything the model produced.
        documentScopeKey: attachments.scopeKey,
        assignmentId,
      })
        .then(() => debouncedRefreshSessions())
        .catch(() => {});
      return true;
    },
    [
      openSessionId,
      sendWhileWorking,
      preferences,
      prepareTurn,
      isStreaming,
      brandId,
      accountScopeRequest,
      attachments.scopeKey,
      start,
      debouncedRefreshSessions,
    ],
  );

  // What waited for the turn goes out when the conversation is free, one at a time. An approval
  // the agent is waiting on comes first: a new message would answer past it.
  const sendingQueued = useRef(false);
  const nextQueued = queued[0];
  const canSendQueued =
    state.isHydrated &&
    state.sessionId === activeSessionId &&
    !composerBusy &&
    !nextQueued?.held &&
    state.streamingMessageId === null &&
    state.pendingAutoRetry === null &&
    state.pendingToolApprovals.length === 0;
  useEffect(() => {
    if (!openSessionId || !nextQueued || !canSendQueued || sendingQueued.current) return;
    const message = takeQueued(openSessionId, nextQueued.id);
    if (!message) return;
    sendingQueued.current = true;
    void handleSubmit(message.text, message.attachments, message.references, true)
      .catch(() => false)
      .then((sent) => {
        if (!sent) holdQueued(openSessionId, message);
        sendingQueued.current = false;
      });
  }, [openSessionId, nextQueued, canSendQueued, takeQueued, holdQueued, handleSubmit]);

  const handleReply = useCallback(
    async (text: string) => {
      if (!(await handleSubmit(text))) throw new Error('Reply blocked');
    },
    [handleSubmit],
  );

  const handlePlanDecision = useCallback(
    (decision: PlanApprovalDecision): Promise<boolean> => {
      const currentSessionId = state.sessionId ?? activeSessionId;
      if (!currentSessionId) return Promise.resolve(false);

      // Optimistically flip every approved card to executing — the group approve
      // (itemIds) and the per-card approve (itemId) both land here.
      const executingIds =
        decision.decision === 'approve'
          ? (decision.itemIds ?? (decision.itemId ? [decision.itemId] : []))
          : [];
      for (const itemId of executingIds) {
        dispatch({
          type: 'PLAN_STATUS',
          event: { planId: decision.planId, itemId, status: 'executing' },
        });
      }

      // Shown as the reader's own chat turn; the decision itself rides on `planApproval`.
      const decisionContent = uiText('planDecisionMessage', {
        decision:
          decision.decision === 'approve'
            ? decision.itemId
              ? 'approve_one'
              : 'approve_all'
            : 'dismiss',
      });

      // The card that asked waits for this answer; `false` lets it offer the decision again.
      return startControl({
        brandId,
        sessionId: currentSessionId,
        messages: [
          {
            id: crypto.randomUUID(),
            role: 'user' as const,
            content: decisionContent,
            metadata: { references: [], planApproval: decision },
          },
        ],
        ...plannerTurn(brandId),
        accountScope: accountScopeRequest,
      }).then(({ error }) => {
        // `startControl` resolves with the error rather than rejecting, so a refusal
        // arrives here, never in a `.catch`.
        if (error === undefined) {
          debouncedRefreshSessions();
          return true;
        }
        // The Backend refused the decision (a 409 plan_approval_failed when the plan the
        // card showed was never persisted). Undo the flip: a refused approval must not
        // keep reading as a run in progress.
        for (const itemId of executingIds) {
          dispatch({
            type: 'PLAN_STATUS',
            event: { planId: decision.planId, itemId, status: 'pending' },
          });
        }
        dispatch({ type: 'BULK_RUN_REFUSED', planId: decision.planId });
        show({
          title: uiText('could_not_apply_the_plan_decision_49a00dc'),
          description: formatUiError(new Error(error)),
          variant: 'error',
        });
        return false;
      });
    },
    [
      state.sessionId,
      brandId,
      accountScopeRequest,
      startControl,
      activeSessionId,
      debouncedRefreshSessions,
      show,
      uiText,
      formatUiError,
    ],
  );

  const handleToolApproval = useCallback(
    (approval: ToolApproval, approved: boolean) => {
      const currentSessionId = state.sessionId ?? activeSessionId;
      if (!currentSessionId || isStreaming) return;

      const runBefore = selectRunForSession(currentSessionId)(useAgentRunStore.getState())?.run
        .runId;
      const replyMessageId = crypto.randomUUID();
      dispatch({ type: 'TOOL_APPROVAL_RESOLVE', approvalId: approval.approvalId });
      // The agent's reply is a new turn. Without its own row every frame it streams is
      // dropped, because the previous turn's STREAM_COMPLETE left no row open.
      dispatch({ type: 'BEGIN_STREAMING', messageId: replyMessageId });

      start({
        brandId,
        sessionId: currentSessionId,
        messages: [],
        approvals: [{ id: approval.approvalId, approved }],
        ...plannerTurn(brandId),
        accountScope: accountScopeRequest,
      }).then(({ error }) => {
        // `start` resolves with the error rather than rejecting. Every turn names a fresh
        // run, so a failed turn that never named one never reached the agent; one that did
        // was delivered and its own error row stands. A reader aborted because the user
        // left the session cannot tell, so it is left alone.
        const runStore = useAgentRunStore.getState();
        const undelivered =
          error !== undefined &&
          selectRunForSession(currentSessionId)(runStore)?.run.runId === runBefore &&
          runStore.viewingSessionId === currentSessionId;
        if (!undelivered) {
          debouncedRefreshSessions();
          return;
        }
        // The card was removed optimistically. Swallowing this left the user believing they had
        // approved (or denied) a publish that the agent never heard about — the worst possible
        // silence on a gate. Put it back so the decision can actually be made.
        dispatch({ type: 'DISCARD_MESSAGE', messageId: replyMessageId });
        dispatch({ type: 'TOOL_APPROVAL_ADD', approval });
        show({
          title: approved
            ? uiText('approval_not_delivered_3acddb8')
            : uiText('denial_not_delivered_273c81a'),
          description: uiText('the_agent_did_not_receive_your_decision_nothi_51d6648'),
          variant: 'error',
        });
      });
    },
    [
      state.sessionId,
      isStreaming,
      brandId,
      accountScopeRequest,
      start,
      activeSessionId,
      debouncedRefreshSessions,
      show,
      uiText,
    ],
  );

  // Regenerate a turn (used by the per-message action, the error-state Retry, and the
  // silent auto-retry): drop the stale assistant turn and re-run the nearest preceding
  // user message. Returns whether the retry actually started, so the silent auto-retry
  // can fall back to the visible error row when it cannot.
  const handleRetryTurn = useCallback(
    (assistantMessageId: string): boolean => {
      const currentSessionId = state.sessionId ?? activeSessionId;
      if (!currentSessionId || composerBusy) return false;

      const idx = state.messages.findIndex((m) => m.id === assistantMessageId);
      if (idx === -1) return false;

      // The connection dropped but the run kept going: pick it up in the same bubble. Re-sending
      // the question would answer it twice, and file a second copy of it in the history.
      const { resumeRun } = state.messages[idx];
      if (resumeRun) {
        dispatch({ type: 'RESUME_STREAMING', messageId: assistantMessageId });
        reattach({ brandId, sessionId: currentSessionId, run: resumeRun })
          .then(() => debouncedRefreshSessions())
          .catch(() => {});
        return true;
      }

      let userMessage: ConversationMessage | undefined;
      for (let i = idx - 1; i >= 0; i--) {
        if (state.messages[i].role === 'user') {
          userMessage = state.messages[i];
          break;
        }
      }
      if (!userMessage) return false;

      dispatch({ type: 'RETRY_FROM_ASSISTANT', assistantMessageId });

      const references = userMessage.metadata?.references ?? [];
      start({
        brandId,
        sessionId: currentSessionId,
        messages: [
          {
            id: crypto.randomUUID(),
            role: 'user' as const,
            content: userMessage.content,
            metadata: userMessage.metadata,
          },
        ],
        references,
        ...plannerTurn(brandId),
        accountScope: accountScopeRequest,
      })
        .then(() => debouncedRefreshSessions())
        .catch(() => {});
      return true;
    },
    [
      state.sessionId,
      state.messages,
      composerBusy,
      brandId,
      accountScopeRequest,
      start,
      reattach,
      activeSessionId,
      debouncedRefreshSessions,
    ],
  );

  // Silent auto-retry, once per turn: a transient STREAM_ERROR queues pendingAutoRetry
  // instead of painting the red row, and this fires the exact same path as the manual
  // Retry button. When the retry cannot start, abandon the hold so the error row (and
  // its Retry button) surfaces instead of failing silently.
  useEffect(() => {
    const pendingId = state.pendingAutoRetry;
    if (!pendingId || isStreaming) return;
    if (!handleRetryTurn(pendingId)) {
      dispatch({ type: 'AUTO_RETRY_ABANDON' });
    }
  }, [state.pendingAutoRetry, isStreaming, handleRetryTurn]);

  const handleStop = useCallback(async () => {
    // Stop the run on screen even if this reader doesn't own it — the projected run you
    // returned to. When it's not the local run, cancel's `reconcileCurrent` won't fire, so
    // clear the transcript's streaming state here.
    // A finished run is not a target: until a new turn is named, the session still points at the
    // one before it, and `cancel` stops the new one as soon as it has a name.
    // While this panel reads a turn, that turn is the one on screen, whatever else is waiting.
    const viewed =
      openSessionId && !isStreaming
        ? selectRunForSession(openSessionId)(useAgentRunStore.getState())?.run
        : undefined;
    const viewedRunId =
      viewed && !isTerminalAgentRunStatus(viewed.status) ? viewed.runId : undefined;
    const ownsRun = Boolean(isStreaming);
    const result = await cancel(viewedRunId);
    if (!result.ok) {
      show({
        title: uiText('could_not_stop_the_run_b9bb8dc'),
        description: result.error,
        variant: 'error',
      });
      return;
    }
    if (!ownsRun) dispatch({ type: 'STREAM_COMPLETE', cancelled: true });
  }, [cancel, show, openSessionId, isStreaming, uiText]);
  const attach = useCallback(
    (selection: ChatSelection) => {
      const items =
        selection.kind === 'canvas'
          ? selection.nodes.map((node) => canvasNodeToMentionSuggestion(node, selection.roomId))
          : selection.drafts.map((draft) => {
              const day = calendarDays.find((day) =>
                day.slots.some((slot) => slot.id === draft.id),
              );
              return organicDraftToMentionSuggestion(draft, {
                isSelected: true,
                dayId: day?.id,
                dateLabel: day?.dateLabel ?? draft.dateLabel,
                location: day ? undefined : 'backlog',
              });
            });
      setQueuedMentionSuggestions((current) => [...current, ...items]);
    },
    [calendarDays],
  );
  useEffect(() => {
    const panel = panelRef.current;
    if (!chatTarget || !panel) return;
    chatTarget.current = { panel, attach };
    return () => {
      chatTarget.current = null;
    };
  }, [chatTarget, attach]);
  // The composer stays open while the agent works. What starts other work beside it does not.
  const hasSession = Boolean(openSessionId);
  const inputDisabled = !hasSession;
  const contextDisabled = composerBusy || !hasSession;
  const composerHint = describeComposerBlock({ hasSession }, uiText);
  // Sessions with an organic run in flight — the sidebar marks these "Working" so the user can
  // see which chat is still generating while they read or start another.
  const streamingSessionIds = useAgentRunStore(
    useShallow(
      (s) =>
        new Set(
          selectLiveRuns(s)
            .filter((run) => run.agent === 'organic')
            .map((run) => run.sessionId),
        ),
    ),
  );
  type MentionCatalog = {
    brandSkillSuggestions: AgentMentionSuggestion[];
    librarySkillSuggestions: AgentMentionSuggestion[];
    docSuggestions: AgentMentionSuggestion[];
    scheduledDraftSuggestions: AgentMentionSuggestion[];
    backlogDraftSuggestions: AgentMentionSuggestion[];
    trendSuggestions: AgentMentionSuggestion[];
    eventSuggestions: AgentMentionSuggestion[];
    questionSuggestions: AgentMentionSuggestion[];
    canvasSuggestions: AgentMentionSuggestion[];
    all: AgentMentionSuggestion[];
  };

  const buildAllSuggestions = useCallback(async (): Promise<MentionCatalog> => {
    const scheduledDraftSuggestions = calendarDays.flatMap((day) =>
      day.slots.map((draft) =>
        organicDraftToMentionSuggestion(draft, {
          dayId: day.id,
          dateLabel: day.dateLabel,
          isSelected: draft.id === selectedDraftId,
        }),
      ),
    );

    const backlogDraftSuggestions = backlogDrafts.map((draft) =>
      organicDraftToMentionSuggestion(draft, {
        isSelected: draft.id === selectedDraftId,
        location: 'backlog',
      }),
    );

    const trendSuggestions = (mentionContext?.trends ?? []).map((trend) =>
      createOrganicSuggestion(
        {
          id: trend.id,
          type: 'trend',
          label: trend.title,
          source: 'organic',
          metadata: {
            generationId: mentionContext?.generationId,
            weekStart: mentionContext?.weekStartDate,
            source: trend.source,
            description: trend.description,
            relevanceToBrand: trend.relevanceToBrand,
            // Selection is single-sourced from the Zustand store so the planner
            // selection and the agent mention context can never diverge. The
            // server-provided trend.isSelected is intentionally not consulted.
            isSelected: selectedTrendIds.includes(trend.id),
          },
        },
        {
          key: `trend:${trend.id}`,
          group: 'Trends',
          description: trend.description ?? trend.relevanceToBrand,
          badge: selectedTrendIds.includes(trend.id) ? 'selected' : 'trend',
        },
      ),
    );

    const eventSuggestions = (mentionContext?.events ?? []).map((event) =>
      createOrganicSuggestion(
        {
          id: event.id,
          type: 'event',
          label: event.title,
          source: 'organic',
          metadata: {
            generationId: mentionContext?.generationId,
            weekStart: mentionContext?.weekStartDate,
            date: event.date,
            description: event.description,
            opportunity: event.opportunity,
            isSelected: event.isSelected,
          },
        },
        {
          key: `event:${event.id}`,
          group: 'Events',
          description: [event.date, event.description ?? event.opportunity]
            .filter(Boolean)
            .join(' · '),
          badge: 'event',
        },
      ),
    );

    const questionSuggestions = (mentionContext?.questions ?? []).map((question) =>
      createOrganicSuggestion(
        {
          id: question.id,
          type: 'question',
          label: question.question,
          source: 'organic',
          metadata: {
            generationId: mentionContext?.generationId,
            weekStart: mentionContext?.weekStartDate,
            niche: question.niche,
            socialPlatform: question.socialPlatform,
            contentTypeSuggestion: question.contentTypeSuggestion,
            whyRelevant: question.whyRelevant,
            isSelected: question.isSelected,
          },
        },
        {
          key: `question:${question.id}`,
          group: 'Questions',
          description: [question.niche, question.socialPlatform, question.whyRelevant]
            .filter(Boolean)
            .join(' · '),
          badge: 'question',
        },
      ),
    );

    const brandSkillSuggestions = brandSkills.map((s) => skillToMentionSuggestion(s, 'Skills'));
    const librarySkillSuggestions = brandSkillTemplates.map((s) =>
      skillToMentionSuggestion(s, 'Library'),
    );
    const docSuggestions = (mentionContext?.documents ?? []).map((doc) =>
      createOrganicSuggestion(
        {
          id: doc.id,
          type: 'document',
          label: doc.name,
          source: 'organic',
          metadata: {
            kind: doc.kind ?? 'unknown',
            textExcerpt: doc.text_excerpt?.slice(0, 240) ?? null,
          },
        },
        {
          key: `document:${doc.id}`,
          group: 'Brain',
          description: doc.text_excerpt?.slice(0, 80) ?? undefined,
          badge: doc.kind?.toUpperCase() ?? 'DOC',
        },
      ),
    );

    return {
      brandSkillSuggestions,
      librarySkillSuggestions,
      docSuggestions,
      scheduledDraftSuggestions,
      backlogDraftSuggestions,
      trendSuggestions,
      eventSuggestions,
      questionSuggestions,
      canvasSuggestions,
      all: [
        ...brandSkillSuggestions,
        ...librarySkillSuggestions,
        ...docSuggestions,
        ...scheduledDraftSuggestions,
        ...backlogDraftSuggestions,
        ...trendSuggestions,
        ...eventSuggestions,
        ...questionSuggestions,
        ...canvasSuggestions,
      ],
    };
  }, [
    backlogDrafts,
    calendarDays,
    canvasSuggestions,
    brandSkills,
    brandSkillTemplates,
    mentionContext,
    selectedDraftId,
    selectedTrendIds,
  ]);

  const mentionPlatformOptions = useMemo(() => {
    const order = ['instagram', 'facebook', 'tiktok', 'youtube', 'linkedin'] as const;
    const labels: Record<(typeof order)[number], string> = {
      instagram: 'Instagram',
      facebook: 'Facebook',
      tiktok: 'TikTok',
      youtube: 'YouTube',
      linkedin: 'LinkedIn',
    };
    return order
      .filter((platform) => Boolean(platformAccountIds[platform]))
      .map((platform) => ({ id: platform, label: labels[platform] }));
  }, [platformAccountIds]);

  const defaultMentionPlatform = mentionPlatformOptions[0]?.id ?? null;
  const [mentionPlatform, setMentionPlatform] = useState<string | null>(null);
  const activeMentionPlatform = mentionPlatform ?? defaultMentionPlatform;
  const organicPostRange = useMemo(
    () => organicPostMentionRange(calendarDays.map((day) => day.id)),
    [calendarDays],
  );

  const primaryInsightsAccount = useMemo(() => {
    if (activeMentionPlatform && platformAccountIds[activeMentionPlatform]) {
      return {
        platform: activeMentionPlatform as
          | 'instagram'
          | 'facebook'
          | 'tiktok'
          | 'youtube'
          | 'linkedin',
        integrationAccountId: platformAccountIds[activeMentionPlatform],
      };
    }
    const preferred = ['instagram', 'facebook', 'tiktok', 'youtube', 'linkedin'] as const;
    for (const platform of preferred) {
      const id = platformAccountIds[platform];
      if (id) return { platform, integrationAccountId: id };
    }
    return null;
  }, [activeMentionPlatform, platformAccountIds]);

  const mentionProviderObj = useMemo<AgentMentionProvider>(() => {
    const filter = (items: AgentMentionSuggestion[], query: string) =>
      query
        ? items.filter((s) =>
            matchesMentionQuery(query, [s.label, s.description, s.group, s.badge]),
          )
        : items;

    // Insights/What Changed edge only supports IG / FB / TikTok.
    const insightsAccount =
      primaryInsightsAccount &&
      (primaryInsightsAccount.platform === 'instagram' ||
        primaryInsightsAccount.platform === 'facebook' ||
        primaryInsightsAccount.platform === 'tiktok')
        ? {
            platform: primaryInsightsAccount.platform as 'instagram' | 'facebook' | 'tiktok',
            integrationAccountId: primaryInsightsAccount.integrationAccountId,
          }
        : null;

    const analyticsPlatform =
      primaryInsightsAccount?.platform === 'instagram' ||
      primaryInsightsAccount?.platform === 'facebook' ||
      primaryInsightsAccount?.platform === 'tiktok' ||
      primaryInsightsAccount?.platform === 'youtube' ||
      primaryInsightsAccount?.platform === 'linkedin'
        ? primaryInsightsAccount.platform
        : null;

    const postCacheKey = `${brandId}:${JSON.stringify(researchAccountIds)}:${organicPostRange.start}:${organicPostRange.end}`;
    let postCache: { key: string; loadedAt: number; suggestions: AgentMentionSuggestion[] } | null =
      null;
    let postRequest: Promise<AgentMentionSuggestion[]> | null = null;
    const loadPublishedPosts = () => {
      if (postCache?.key === postCacheKey && Date.now() - postCache.loadedAt < 30_000) {
        return Promise.resolve(postCache.suggestions);
      }
      if (postRequest) return postRequest;
      postRequest = fetchOrganicPostMentionSuggestions({
        brandId,
        accountIds: researchAccountIds,
        ...organicPostRange,
      })
        .then((suggestions) => {
          postCache = { key: postCacheKey, loadedAt: Date.now(), suggestions };
          return suggestions;
        })
        .finally(() => {
          postRequest = null;
        });
      return postRequest;
    };

    return {
      getSuggestions: async ({ query, signal }) => {
        if (!query) {
          return ROOT_MENTION_FOLDERS.map((folder) => ({
            key: folder.key,
            label: folder.label,
            type: folder.type,
            source: 'organic' as const,
            childrenLabel: folder.childrenLabel,
            isFolder: true,
          }));
        }
        // Free-text search flattens across all nested surfaces (including live media).
        const catalog = await buildAllSuggestions();
        const metricSuggestions = metricCatalogToKpiSuggestions({
          platform: analyticsPlatform,
        });
        const [mediaSuggestions, creativeInsights, organicInsights, whatChanged] =
          await Promise.all([
            fetchMediaMentionAssets({
              brandId,
              signal,
              query,
              limit: 6,
              uiText: libraryTextRef.current,
            }).catch(() => [] as AgentMentionSuggestion[]),
            fetchCreativeInsightSuggestions({ brandId }).catch(
              () => [] as AgentMentionSuggestion[],
            ),
            insightsAccount
              ? fetchOrganicInsightSuggestions({
                  brandId,
                  integrationAccountId: insightsAccount.integrationAccountId,
                  platform: insightsAccount.platform,
                }).catch(() => [] as AgentMentionSuggestion[])
              : Promise.resolve([] as AgentMentionSuggestion[]),
            insightsAccount
              ? fetchWhatChangedSuggestions({
                  brandId,
                  integrationAccountId: insightsAccount.integrationAccountId,
                  platform: insightsAccount.platform,
                }).catch(() => [] as AgentMentionSuggestion[])
              : Promise.resolve([] as AgentMentionSuggestion[]),
          ]);
        const publishedPostSuggestions = await loadPublishedPosts().catch(
          () => [] as AgentMentionSuggestion[],
        );
        return [
          ...catalog.all,
          ...mediaSuggestions,
          ...filterKpiSuggestions(metricSuggestions, query),
          ...filterKpiSuggestions(creativeInsights, query),
          ...filterKpiSuggestions(organicInsights, query),
          ...filterKpiSuggestions(whatChanged, query),
          ...publishedPostSuggestions,
        ].filter((s) => matchesMentionQuery(query, [s.label, s.description, s.group, s.badge]));
      },
      getChildSuggestions: async (parent, query, signal) => {
        const catalog = await buildAllSuggestions();

        // ── Skills ──────────────────────────────────────────────────────────
        if (parent.key === 'folder:Skills') {
          return [
            {
              key: SKILLS_BRAND_FOLDER_KEY,
              label: uiText('brand_skills_06012ba'),
              type: 'skill' as const,
              source: 'organic' as const,
              childrenLabel: uiText('your_brand_skills_70fd854'),
              isFolder: true,
            },
            {
              key: SKILLS_LIBRARY_FOLDER_KEY,
              label: uiText('library_dc20b3d'),
              type: 'skill' as const,
              source: 'organic' as const,
              childrenLabel: uiText('first_party_skill_templates_1f5c7e5'),
              isFolder: true,
            },
          ];
        }
        if (parent.key === SKILLS_BRAND_FOLDER_KEY) {
          return filter(catalog.brandSkillSuggestions, query);
        }
        if (parent.key === SKILLS_LIBRARY_FOLDER_KEY) {
          return filter(catalog.librarySkillSuggestions, query);
        }

        // ── Media (Canvas + Media library) ──────────────────────────────────
        if (parent.key === 'folder:Media') {
          return [
            {
              key: MEDIA_CANVAS_FOLDER_KEY,
              label: uiText('canvas_3824a9f'),
              type: 'canvas_node' as const,
              source: 'organic' as const,
              childrenLabel: uiText('studio_canvas_nodes_97c04ca'),
              isFolder: true,
            },
            {
              key: MEDIA_LIBRARY_FOLDER_KEY,
              label: uiText('media_library_f1ae34e'),
              type: 'media_asset' as const,
              source: 'organic' as const,
              childrenLabel: uiText('sources_collections_95f727c'),
              isFolder: true,
            },
          ];
        }
        if (parent.key === MEDIA_CANVAS_FOLDER_KEY) {
          return filter(catalog.canvasSuggestions, query);
        }
        if (parent.key === MEDIA_LIBRARY_FOLDER_KEY) {
          return query.trim().length >= 2
            ? fetchMediaMentionAssets({
                brandId,
                signal,
                query,
                limit: 12,
                uiText: libraryTextRef.current,
              }).catch(() => [])
            : fetchMediaLibraryFolders(brandId, 'organic', libraryTextRef.current).catch(() => []);
        }
        const mediaFolder = parseMediaFolderKey(parent.key);
        if (mediaFolder) {
          return fetchMediaMentionAssets({
            brandId,
            signal,
            query,
            limit: 24,
            ...mediaFolder,
            uiText: libraryTextRef.current,
          }).catch(() => []);
        }

        // ── Brain / Drafts ──────────────────────────────────────────────────
        if (parent.key === 'folder:Brain') return filter(catalog.docSuggestions, query);
        if (parent.key === 'folder:Drafts') {
          return filter(
            [...catalog.scheduledDraftSuggestions, ...catalog.backlogDraftSuggestions],
            query,
          );
        }
        if (parent.key === 'folder:Published') {
          return filter(await loadPublishedPosts().catch(() => []), query);
        }

        // ── Signals (Trends + Events + Questions) ───────────────────────────
        if (parent.key === 'folder:Signals') {
          return [
            {
              key: SIGNALS_TRENDS_FOLDER_KEY,
              label: uiText('trends_e856c6c'),
              type: 'trend' as const,
              source: 'organic' as const,
              childrenLabel: uiText('active_trends_d153636'),
              isFolder: true,
            },
            {
              key: SIGNALS_EVENTS_FOLDER_KEY,
              label: uiText('events_8d14f6e'),
              type: 'event' as const,
              source: 'organic' as const,
              childrenLabel: uiText('events_8d14f6e'),
              isFolder: true,
            },
            {
              key: SIGNALS_QUESTIONS_FOLDER_KEY,
              label: uiText('questions_9a72221'),
              type: 'question' as const,
              source: 'organic' as const,
              childrenLabel: uiText('questions_9a72221'),
              isFolder: true,
            },
          ];
        }
        if (parent.key === SIGNALS_TRENDS_FOLDER_KEY) {
          return filter(catalog.trendSuggestions, query);
        }
        if (parent.key === SIGNALS_EVENTS_FOLDER_KEY) {
          return filter(catalog.eventSuggestions, query);
        }
        if (parent.key === SIGNALS_QUESTIONS_FOLDER_KEY) {
          return filter(catalog.questionSuggestions, query);
        }

        // ── KPIs (Metrics + What's Working + Insights) ──────────────────────
        if (parent.key === 'folder:KPIs') {
          return kpiSubfolderSuggestions();
        }
        if (parent.key === KPI_METRICS_FOLDER_KEY) {
          // Concrete account KPIs with compact live value + Δ when analytics is available.
          let liveValues: Record<
            string,
            { value?: number | null; previous?: number | null; percentageChange?: number | null }
          > | null = null;
          if (primaryInsightsAccount && analyticsPlatform) {
            try {
              const { fetchOrganicAnalytics } = await import('@/lib/api/organicAnalytics.client');
              const data = await fetchOrganicAnalytics({
                brandId,
                integrationAccountId: primaryInsightsAccount.integrationAccountId,
                platform: analyticsPlatform,
                range: { preset: 'last_7d' },
                scope: 'kpis',
              });
              const metrics = (data.metrics ?? {}) as Record<string, number | undefined>;
              const comparison = (data.comparison ?? {}) as Record<
                string,
                { current?: number; previous?: number; percentageChange?: number }
              >;
              liveValues = {};
              for (const [key, value] of Object.entries(metrics)) {
                const c = comparison[key];
                liveValues[key] = {
                  value: c?.current ?? value ?? null,
                  previous: c?.previous ?? null,
                  percentageChange: c?.percentageChange ?? null,
                };
              }
            } catch {
              liveValues = null;
            }
          }
          return filterKpiSuggestions(
            metricCatalogToKpiSuggestions({
              platform: analyticsPlatform,
              rangePreset: 'last_7d',
              liveValues,
            }),
            query,
          );
        }
        if (parent.key === KPI_PACKS_FOLDER_KEY) {
          return filterKpiSuggestions(optimizationPackFolderSuggestions(), query);
        }
        if (parent.key === KPI_WHATS_WORKING_FOLDER_KEY) {
          const rows = await fetchCreativeInsightSuggestions({ brandId }).catch(() => []);
          return filterKpiSuggestions(rows, query);
        }
        if (parent.key === KPI_INSIGHTS_FOLDER_KEY) {
          // Insights family: What Changed (AI-Awareness) + computed dashboard insights.
          // Not the same as What's Working (creative strategy).
          return insightFamilySuggestions();
        }
        if (parent.key === KPI_WHAT_CHANGED_FOLDER_KEY) {
          if (!insightsAccount) return [];
          const rows = await fetchWhatChangedSuggestions({
            brandId,
            integrationAccountId: insightsAccount.integrationAccountId,
            platform: insightsAccount.platform,
          }).catch(() => []);
          return filterKpiSuggestions(rows, query);
        }
        if (parent.key === KPI_COMPUTED_INSIGHTS_FOLDER_KEY) {
          if (!insightsAccount) return [];
          const rows = await fetchOrganicInsightSuggestions({
            brandId,
            integrationAccountId: insightsAccount.integrationAccountId,
            platform: insightsAccount.platform,
          }).catch(() => []);
          return filterKpiSuggestions(rows, query);
        }

        return [];
      },
    };
  }, [
    activeMentionPlatform,
    buildAllSuggestions,
    brandId,
    organicPostRange,
    primaryInsightsAccount,
    researchAccountIds,
    uiText,
  ]);

  const expandPackSuggestion = useCallback(
    (suggestion: AgentMentionSuggestion): AgentMentionSuggestion[] | null => {
      const packId = suggestion.reference?.metadata?.packId;
      if (typeof packId !== 'string') return null;
      if (
        packId !== 'grow_followers' &&
        packId !== 'improve_retention' &&
        packId !== 'boost_engagement'
      ) {
        return null;
      }
      const expanded = optimizationPackToSuggestions(packId as OptimizationPackId, {
        platform: primaryInsightsAccount?.platform ?? null,
      });
      return expanded.length > 0 ? expanded : null;
    },
    [primaryInsightsAccount],
  );

  const activeStages = useMemo(() => {
    if (!state.streamingMessageId) return [];
    const cards = Object.values(state.pipeline);
    const card = cards.find((c) => c.status === 'running') ?? cards[cards.length - 1];
    return card?.stages.filter((s) => s.status !== 'pending') ?? [];
  }, [state.pipeline, state.streamingMessageId]);

  // Pipeline cards grouped by the dispatching tool call (generatePosts threads
  // its toolCallId onto the worker frames) so each card renders inline under the
  // tool call in the transcript instead of in a separate track.
  const pipelineCardsByToolCallId = useMemo(() => {
    const byToolCallId = new Map<string, PipelineCardState[]>();
    for (const card of Object.values(state.pipeline)) {
      if (!card.toolCallId) continue;
      const cards = byToolCallId.get(card.toolCallId) ?? [];
      cards.push(card);
      byToolCallId.set(card.toolCallId, cards);
    }
    return byToolCallId;
  }, [state.pipeline]);

  const runState = useMemo<OrganicRowRunState>(
    () => ({
      pipeline: state.pipeline,
      pipelineCardsByToolCallId,
      planItemStatus: state.planItemStatus,
      bulkRuns: state.bulkRuns,
      jobs: state.jobs,
    }),
    [state.pipeline, pipelineCardsByToolCallId, state.planItemStatus, state.bulkRuns, state.jobs],
  );

  // Rows get one stable actions object (see useStableRowActions).
  const rowActions = useStableRowActions({
    onEnrichDraft: handleEnrichDraftFromChat,
    onGenerateMedia: handleGenerateMediaFromChat,
    onRetryJob: handleRetryJobFromChat,
    onPlanDecision: handlePlanDecision,
    onStartBulkRun: (run) => dispatch({ type: 'BULK_RUN_START', run }),
    onUseAsset: (item) =>
      setQueuedMentionSuggestions((current) => [
        ...current,
        mediaAssetToMentionSuggestion(item.asset, 'organic', libraryText),
      ]),
    onSkillSaved: () => {
      void refreshBrandSkills();
    },
    onRetryTurn: (messageId) => {
      handleRetryTurn(messageId);
    },
  });

  // Held as an element: a streamed paint renders this panel, and the composer reads none of it.
  const lastUserText = state.messages.findLast((m) => m.role === 'user')?.content;
  const composer = useMemo(
    () => (
      <PromptInput
        key={JSON.stringify([owner, activeSessionId])}
        renderContext={
          user && activeSessionId
            ? ({ text, references, onChange, clear }) => {
                const scope = {
                  brandId,
                  sessionId: activeSessionId,
                  userId: user.id,
                  disabled: contextDisabled,
                  onPrepare: prepareBrief,
                };
                return (
                  <div className="flex min-w-0 max-h-[min(32dvh,36cqh)] flex-wrap items-start gap-x-2 overflow-y-auto overscroll-contain">
                    <WorkingContext {...scope} references={references} onChange={onChange} />
                    <DirectionActions {...scope} panel={panelRef} onPreferences={acceptGuidance} />
                    <OrganicMonitor
                      {...scope}
                      onPrepare={(request, refs) =>
                        prepareBrief(text.trim() ? '\n\n' + request : request, refs)
                      }
                      signals={performance?.owner === owner ? performance.signals : undefined}
                      accounts={researchAccountIds}
                      trends={mentionContext?.trends ?? []}
                    />
                    <BackgroundWork
                      lastUserText={lastUserText}
                      onSignals={onSignals}
                      onStarted={debouncedRefreshSessions}
                      preferences={preferences}
                      {...scope}
                      onPrepare={(text, assignmentId) => {
                        discussion.current = {
                          sessionId: activeSessionId,
                          text,
                          assignmentId,
                        };
                        prepareBrief(text);
                      }}
                      text={text}
                      references={references}
                      clear={clear}
                      hasAttachments={!!attachments.files.length}
                      accounts={researchAccountIds}
                      posting={accountScopeRequest.postingAccountIds}
                      prepareTurn={prepareTurn}
                      refresh={refresh}
                    />
                  </div>
                );
              }
            : undefined
        }
        onSubmit={handleSubmit}
        attachments={attachments}
        inlinePastedText
        attachmentOnlyPrompt={uiText('use_the_attached_media_as_context_for_this_or_0d6b64e')}
        disabled={inputDisabled}
        isStreaming={composerBusy}
        onStop={handleStop}
        ariaLabel={uiText('organicComposerAria')}
        className="px-0 md:px-0 lg:px-0"
        mentionProvider={mentionProviderObj}
        slashSkills={allBrandSkills}
        queuedMentionSuggestions={queuedMentionSuggestions}
        onQueuedMentionSuggestionsConsumed={() => setQueuedMentionSuggestions([])}
        queuedText={queuedPromptText}
        onQueuedTextConsumed={() => setQueuedPromptText(null)}
        expandPackSuggestion={expandPackSuggestion}
        mentionAnalytics={{
          brandId,
          integrationAccountId: primaryInsightsAccount?.integrationAccountId ?? null,
          platform:
            primaryInsightsAccount?.platform === 'instagram' ||
            primaryInsightsAccount?.platform === 'facebook' ||
            primaryInsightsAccount?.platform === 'tiktok' ||
            primaryInsightsAccount?.platform === 'youtube' ||
            primaryInsightsAccount?.platform === 'linkedin'
              ? primaryInsightsAccount.platform
              : null,
        }}
        mentionPlatforms={mentionPlatformOptions}
        mentionPlatform={activeMentionPlatform}
        onMentionPlatformChange={setMentionPlatform}
        actions={
          <>
            <OrganicAccountScopeControls scope={accountScope} disabled={inputDisabled} />
            <SessionContentTray
              items={sessionContent}
              onInsert={(item) => setQueuedMentionSuggestions((current) => [...current, item])}
              renderPreview={(item) =>
                item.type === 'draft' ? <DraftTrayPreview brandId={brandId} item={item} /> : null
              }
            />
            <SkillPickerButton
              skills={brandSkills}
              templates={brandSkillTemplates}
              isError={brandSkillsError}
              onPickAction={(skill) =>
                setQueuedMentionSuggestions((current) => [
                  ...current,
                  skillToMentionSuggestion(skill),
                ])
              }
            />
            <PromptPickerButton
              prompts={brandPrompts}
              isError={brandPromptsError}
              onPickAction={(prompt) => setQueuedPromptText(prompt.body)}
            />
          </>
        }
        placeholder={uiText(composerBusy ? 'steerPlaceholder' : 'agentComposerPlaceholder')}
      />
    ),
    [
      accountScope,
      accountScopeRequest,
      acceptGuidance,
      activeMentionPlatform,
      activeSessionId,
      allBrandSkills,
      attachments,
      brandId,
      brandPrompts,
      brandPromptsError,
      brandSkillTemplates,
      brandSkills,
      brandSkillsError,
      composerBusy,
      contextDisabled,
      debouncedRefreshSessions,
      expandPackSuggestion,
      handleStop,
      handleSubmit,
      inputDisabled,
      lastUserText,
      mentionContext,
      mentionPlatformOptions,
      mentionProviderObj,
      onSignals,
      owner,
      performance,
      preferences,
      prepareBrief,
      prepareTurn,
      primaryInsightsAccount,
      queuedMentionSuggestions,
      queuedPromptText,
      refresh,
      researchAccountIds,
      sessionContent,
      uiText,
      user,
    ],
  );

  return (
    <DocumentInspectorProvider brandId={brandId} scopeKey={attachments.scopeKey}>
      <div
        ref={panelRef}
        data-tour-id="organic-agent-panel"
        className="group/context relative flex h-full min-h-0 min-w-0 flex-col @min-[42rem]/organic-chat:flex-row"
      >
        <div className="pointer-events-none absolute inset-1 z-50 hidden items-center justify-center rounded-lg border-2 border-dashed border-brand-primary bg-background/80 group-data-[chat-drop]/context:flex">
          <span className="rounded-md bg-background px-3 py-2 text-sm font-medium text-foreground shadow-sm">
            {uiText('dropChatContext')}
          </span>
        </div>
        <OrganicSessionSidebar
          sessions={sessions}
          activeSessionId={activeSessionId}
          isLoading={isLoadingSessions}
          isInteractionDisabled={false}
          streamingSessionIds={streamingSessionIds}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapsed={toggleSidebarCollapsed}
          onNewSession={handleNewSession}
          onSelectSession={handleSelectSession}
          archived={archived}
          onLoadArchived={loadArchived}
          onArchiveSession={handleArchiveSession}
          onRestoreSession={handleRestoreSession}
          onDeleteSession={handleDeleteSession}
          onSearchSessions={searchSessions}
          onUpdateSessionTags={updateSessionTags}
        />
        {/* min-w-0: without it this column is sized by its widest child, and PromptInput (skill and
          prompt pickers, attachment chips, mention pills) cannot shrink below its content width —
          so the composer grew past the panel instead of the pickers collapsing. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-3 [container-type:size] @max-[26rem]/organic-chat:p-1">
          {activeSession ? (
            <ChatProvenanceBanner
              initiator={activeSession.initiator}
              initiatorAgent={activeSession.initiatorAgent}
              callerSessionId={activeSession.callerSessionId}
              callerRunId={activeSession.callerRunId}
              className="rounded-md border"
            />
          ) : null}
          <ChatTranscript
            anchors={anchors}
            hasEarlier={hasEarlier}
            isLoadingEarlier={isLoadingEarlier}
            onLoadEarlier={loadEarlier}
            contentClassName={
              anchors.length > 1
                ? '@max-[42rem]/organic-chat:pl-1 @max-[42rem]/organic-chat:pr-8'
                : '@max-[42rem]/organic-chat:px-1'
            }
            className="min-h-16 flex-1"
          >
            {isLoadingMessages ? (
              <div className="space-y-3 p-3">
                <Skeleton className="h-10 w-3/4" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-10 w-1/2" />
              </div>
            ) : state.messages.length === 0 ? (
              <div className="my-auto flex min-w-0 flex-col items-center gap-4">
                <p className="max-w-[220px] text-center text-sm text-muted-foreground/70 text-pretty">
                  {uiText('your_ai_marketing_strategist_start_by_describ_2bd495a')}
                </p>
                <DisabledControl hint={composerHint} className="max-w-full">
                  <div className="flex max-w-full flex-wrap justify-center gap-1.5">
                    {/* The starter is sent as written, so the chat shows it in the reader's language. */}
                    {STARTER_PROMPT_LABELS.map((labelKey) => (
                      <Suggestion
                        key={labelKey}
                        suggestion={uiText(labelKey)}
                        disabled={inputDisabled}
                        onClick={(text) => handleSubmit(text)}
                        className="h-auto max-w-full whitespace-normal px-3 py-1 text-center text-sm font-normal text-muted-foreground [overflow-wrap:anywhere]"
                      >
                        {uiText(labelKey)}
                      </Suggestion>
                    ))}
                  </div>
                </DisabledControl>
                {composerHint ? (
                  <p className="max-w-[240px] text-center text-xs text-muted-foreground/80 text-pretty">
                    {composerHint.reason}
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                {state.messages.map((msg, index) => {
                  const next = state.messages[index + 1];
                  const previousAnswer = answers.get(msg.id);
                  const isStreamingRow = msg.id === state.streamingMessageId;
                  return (
                    <MessageRowBoundary key={msg.id} messageId={msg.id}>
                      <OrganicMessageRow
                        msg={msg}
                        brandId={brandId}
                        isStreamingRow={isStreamingRow}
                        activeStages={isStreamingRow ? activeStages : NO_ACTIVE_STAGES}
                        autoRetryPending={state.pendingAutoRetry === msg.id}
                        isStreaming={composerBusy}
                        inputDisabled={contextDisabled}
                        previousAnswer={previousAnswer}
                        onReply={
                          (!next || previousAnswer) && !creative?.busy ? handleReply : undefined
                        }
                        {...rowRunState(msg, runState)}
                        actions={rowActions}
                      />
                    </MessageRowBoundary>
                  );
                })}
                {state.pendingToolApprovals.length > 0 && (
                  <div className="flex gap-3 overflow-x-auto pb-1 pl-1">
                    {state.pendingToolApprovals.map((approval) => (
                      <ToolApprovalCard
                        key={approval.approvalId}
                        approval={approval}
                        brandId={brandId}
                        disabled={composerBusy}
                        onApproveAction={() => handleToolApproval(approval, true)}
                        onDenyAction={() => handleToolApproval(approval, false)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
            {creative?.proposal && creative.sessionId === activeSessionId && (
              <CreativeProposalCard
                brandId={brandId}
                proposal={creative.proposal}
                busy={creative.busy}
                onDecision={creative.onDecision}
                onRevise={creative.onRevise}
                onFocus={creative.onFocus}
                onPrepare={setQueuedPromptText}
                selectedTargets={creative.handoffTargets}
              />
            )}
          </ChatTranscript>

          {/* Typeahead opens above the input. Subtract its own containing block from the column height. */}
          <div className="@container/organic-composer relative shrink-0 [--chat-menu-height:max(6rem,calc(100cqh_-_100%_-_1rem))]">
            <AnimatePresence>
              {composerBusy ? (
                <AgentWorkingIndicator
                  variant="pinned"
                  // response.retrying: subtle text swap on the existing indicator — the
                  // Backend is retrying a transient hiccup, the turn is still going.
                  label={
                    state.streamRetrying
                      ? uiText('hit_a_snag_retrying_1f6b9fa')
                      : state.queuedAheadOf
                        ? uiText('agentQueued', { count: state.queuedAheadOf })
                        : state.steerPending
                          ? uiText('steerSent')
                          : undefined
                  }
                />
              ) : null}
            </AnimatePresence>
            <QueuedMessages
              messages={queued}
              onRemove={(id) => {
                if (openSessionId) takeQueued(openSessionId, id);
              }}
              onRetry={(id) => {
                if (openSessionId) releaseQueued(openSessionId, id);
              }}
            />
            {state.mediaResolution && state.mediaResolution.failed.length > 0 ? (
              <div
                role="status"
                className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-950 dark:text-amber-100"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {uiText.rich('sentence_d9eb70b8b57e', {
                        count: state.mediaResolution.failed.length,
                      })}
                    </p>
                    <ul className="mt-1 list-inside list-disc text-amber-900/80 dark:text-amber-100/80">
                      {state.mediaResolution.failed.slice(0, 4).map((fail) => (
                        <li key={`${fail.refId}:${fail.reason}`}>
                          {fail.type}: {fail.reason.replace(/_/g, ' ')}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-amber-900/70 dark:text-amber-100/70">
                      {uiText.rich('sentence_23d90e6f74ab', {
                        images: state.mediaResolution.resolvedImages,
                        hasVideos: state.mediaResolution.resolvedVideos > 0 ? 'yes' : 'no',
                        videos: state.mediaResolution.resolvedVideos,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded px-1.5 py-0.5 text-2xs uppercase tracking-wide hover:bg-amber-500/20"
                    onClick={() => dispatch({ type: 'CLEAR_MEDIA_RESOLUTION' })}
                  >
                    {uiText('dismiss_48845bf')}
                  </button>
                </div>
              </div>
            ) : null}
            {selectedDrafts.length > 0 && (
              <button
                type="button"
                disabled={inputDisabled}
                className="mb-2 me-2 max-w-full rounded-full border px-3 py-1.5 text-sm hover:bg-muted"
                onClick={() => attach({ kind: 'planner', drafts: selectedDrafts })}
              >
                {uiText('attachSelectedDrafts', { count: selectedDrafts.length })}
              </button>
            )}
            {creative?.roomId &&
              creative.sessionId === activeSessionId &&
              creative.selectionCount > 0 && (
                <CanvasDirection
                  count={creative.selectionCount}
                  onAttach={
                    canvasRoom === creative.roomId
                      ? () => {
                          const ids = new Set(creative.selectionIds());
                          const nodes = useStudioStore
                            .getState()
                            .nodes.filter((node) => ids.has(node.id));
                          if (nodes.length) attach({ kind: 'canvas', nodes, roomId: canvasRoom });
                        }
                      : undefined
                  }
                  disabled={inputDisabled}
                  onChoose={setQueuedPromptText}
                />
              )}
            {composer}
            {composerHint ? (
              <p className="mt-1 px-1 text-xs text-muted-foreground/80 text-pretty">
                {composerHint.reason}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </DocumentInspectorProvider>
  );
}

function normalizeHydratedJobs(payload: unknown): AgentJobState[] {
  if (Array.isArray(payload)) return payload as AgentJobState[];
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.jobs)) return record.jobs as AgentJobState[];
  if (Array.isArray(record.data)) return record.data as AgentJobState[];
  return [];
}
