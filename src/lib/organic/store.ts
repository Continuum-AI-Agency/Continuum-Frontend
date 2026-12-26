import type { PublishPlatform } from '@continuum/contracts';
import { replaceEqualDeep } from '@tanstack/react-query';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { makeCalendarDay } from '@/components/organic/primitives/calendar-utils';
import type {
  EventHistory,
  OrganicCalendarDay,
  OrganicCalendarDraft,
  OrganicDraftGroupMember,
  StreamEvent,
} from '@/components/organic/primitives/types';
import type { OrganicPlatformKey } from '@/lib/organic/platforms';
import * as storeRegistry from '@/lib/storage/storeRegistry';
import { createCalendarSessionStorage, NO_STORAGE } from './calendar-session-storage';

export type CalendarDateRange = { from: string; to: string };

// Drafts are matched by id, not position: a save moves the edited row's updated_at, and the
// server's order with it, so by position every draft after it on that day looked changed.
function shareUnchangedDay(prior: OrganicCalendarDay, day: OrganicCalendarDay): OrganicCalendarDay {
  const priorDrafts = new Map(prior.slots.map((slot) => [slot.id, slot]));
  const slots = day.slots.map((slot) => {
    const priorDraft = priorDrafts.get(slot.id);
    return priorDraft ? replaceEqualDeep(priorDraft, slot) : slot;
  });
  const sameSlots =
    slots.length === prior.slots.length &&
    slots.every((slot, index) => slot === prior.slots[index]);
  const sameFields = replaceEqualDeep(prior, { ...day, slots: prior.slots }) === prior;
  if (sameSlots && sameFields) return prior;
  return { ...day, slots: sameSlots ? prior.slots : slots };
}

/**
 * `next`, with every day and draft that did not change swapped for the object `previous`
 * already holds. A refetch builds the whole set anew from the server, so each save echo
 * handed every memoised cell a new day and re-rendered the entire grid for one edited draft.
 */
function shareUnchangedDays(
  previous: OrganicCalendarDay[],
  next: OrganicCalendarDay[],
): OrganicCalendarDay[] {
  const priorById = new Map(previous.map((day) => [day.id, day]));
  const shared = next.map((day) => {
    const prior = priorById.get(day.id);
    return prior ? shareUnchangedDay(prior, day) : day;
  });
  const unchanged =
    shared.length === previous.length && shared.every((day, index) => day === previous[index]);
  return unchanged ? previous : shared;
}

/** One of the brand's connected accounts on a platform, as offered by the planner's switcher. */
export type PlannerAccountOption = {
  id: string;
  label: string;
  handle?: string | null;
  avatarUrl?: string | null;
  needsReauth?: boolean;
};

/**
 * `slot` with `updater` applied to the draft whose id is `draftId` — the card itself or one of
 * its members' drafts. The same slot object when neither matches.
 */
function updateSlotDraft(
  slot: OrganicCalendarDraft,
  draftId: string,
  updater: (draft: OrganicCalendarDraft) => OrganicCalendarDraft,
): OrganicCalendarDraft {
  // A member entry mirrors its row's account: a pick on a frame must reach it at once.
  const mirror = (member: OrganicDraftGroupMember, draft: OrganicCalendarDraft) => ({
    ...member,
    status: draft.status,
    accountId: draft.targetAccountId ?? member.accountId ?? null,
  });
  if (slot.id === draftId) {
    const card = updater(slot);
    if (slot.untouchedQuickDraft && card !== slot)
      return { ...card, untouchedQuickDraft: undefined };
    if (!card.groupMembers) return card;
    return {
      ...card,
      groupMembers: card.groupMembers.map((member) =>
        !member.draft && member.backendDraftId === card.backendDraftId
          ? mirror(member, card)
          : member,
      ),
    };
  }
  const members = slot.groupMembers;
  if (!members?.some((member) => member.draft?.id === draftId)) return slot;
  return {
    ...slot,
    groupMembers: members.map((member) => {
      if (member.draft?.id !== draftId) return member;
      const draft = updater(member.draft);
      return { ...mirror(member, draft), draft };
    }),
  };
}

export type GridSlot = {
  slotId: string;
  schedule: {
    dayId: string;
    dayOfWeek: string;
    timeOfDay?: string | null;
    postIndex: number;
  };
  platform: {
    name: string;
    accountId: string;
  };
  strategy: {
    objective?: string | null;
    target?: string | null;
    tone?: string | null;
    cta?: string | null;
  };
  contentPlan: {
    titleTopic?: string | null;
    type?: string | null;
    format?: string | null;
    numSlides?: number | null;
  };
  tags?: {
    trendIds?: string[] | null;
  } | null;
};

export type WeeklyGrid = {
  meta: {
    weekStart: string;
    timezone: string;
    language: string;
    intent?: string | null;
    platformAccountIds: Partial<Record<OrganicPlatformKey, string>>;
    prompt?: string | null;
    generatedAt?: string | null;
  };
  slots: GridSlot[];
};

export type GridStatus =
  | 'idle'
  | 'running'
  | 'awaiting_approval'
  | 'approved'
  | 'complete'
  | 'complete_with_errors'
  | 'error';

export interface ScheduledEvent {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  date: string;
  draftId?: string;
}

export type GenerationStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

// Three-step checkpoint state for the run-progress surfaces. Ephemeral.
export type GenerationCheckpoint = {
  textReady?: boolean;
  blueprintReady?: boolean;
  mediaStatus?: 'pending' | 'generating' | 'ready' | 'user_supplied' | 'skipped';
  awaitingMediaChoice?: boolean;
};

// Live registry of in-flight/finished post generations, projected from the agent
// panel reducer + the bulk run stream so the shell-wide in-flight feed can show
// status/progress/preview from any organic tab. Ephemeral — never persisted.
export type GenerationEntry = {
  // Stable UI registry key (e.g. the synthetic `realize:<feId>` for realize streams).
  jobId: string;
  // Real organic.post_generation_jobs uuid when one backs this entry (set from the
  // realize/reel started frame). The cancel button uses THIS, not `jobId`.
  backendJobId?: string | null;
  planItemId?: string | null;
  platform?: string | null;
  scheduledAt?: string | null;
  status: GenerationStatus;
  stage?: string | null;
  pct?: number | null;
  previewUrl?: string | null;
  quality?: number | null;
  draftId?: string | null;
  error?: string | null;
  checkpoint?: GenerationCheckpoint | null;
  updatedAt: number;
};

export type GenerationEntryInput = Partial<GenerationEntry> & { jobId: string };

/**
 * A planner draft field whose write travels through the field-edit route. Named
 * rather than free-form so the refetch merge can preserve exactly the fields a
 * user is mid-edit on, and nothing else.
 */
export type DraftEditField =
  | 'caption'
  | 'hashtags'
  | 'format'
  | 'titleTopic'
  | 'creativeDirection'
  | 'schedule'
  | 'media'
  | 'platforms'
  | 'account'
  | 'status'
  | 'publishOptions';

export type PendingDraftEdit = {
  fields: DraftEditField[];
  startedAt: number;
};

interface CalendarState {
  days: OrganicCalendarDay[];
  ghosts: Record<string, number>;
  selectedDraftId: string | null;
  // The day the user last clicked. Context-free create actions (the toolbar "+",
  // the right-click "New post") target it instead of guessing at the first loaded
  // day. Deliberately absent from PersistedCalendarState: a focus ring restored
  // onto an off-screen day would silently misdirect the next "+".
  focusedDayId: string | null;
  // The draft the user asked to EDIT, as distinct from the one merely selected. The
  // intent is raised in one component tree (a hover card on a calendar chip or list
  // row) and consumed in another (the preview panel's editor), so it cannot be local
  // state. Ephemeral: deliberately absent from PersistedCalendarState — a restored
  // edit intent would re-open the editor on a draft nobody asked to edit.
  editingDraftId: string | null;
  selectedDraftIds: string[];
  selectedTrendIds: string[];
  persistedWeekStartId: string | null;
  // The account each platform publishes to, and every account the brand could publish to.
  // `accountIds` used to be the brand's alphabetically-first account per platform with no way
  // to change it — which is how posts went to the wrong profile. The switcher writes here.
  accountContext: {
    accountIds: Partial<Record<PublishPlatform, string>>;
    accountOptions: Partial<Record<PublishPlatform, PlannerAccountOption[]>>;
    brandId: string | null;
    /** The brand's zone, for rows that stored none of their own (agent and MCP drafts). */
    timeZone?: string | null;
  };
  gridStatus: GridStatus;
  gridProgress: {
    percent: number;
    message?: string;
    completed?: number;
    total?: number;
    failed?: number;
    stage?: string;
  };
  gridError: string | null;
  gridJobId: string | null;
  placementProgress: Record<
    string,
    {
      percent: number;
      stage?: string;
      agentName?: string;
      message?: string;
    }
  >;
  generations: Record<string, GenerationEntry>;

  scheduledEvents: Record<string, ScheduledEvent[]>;
  viewMode: 'week' | 'month' | 'list';
  // Custom timeframe filter for the LIST view (null = show all loaded drafts).
  // A pure view filter over the fully-loaded draft set — never refetches.
  dateRange: CalendarDateRange | null;
  // Calendar lens: show/hide drafts that belong to a bulk content plan ("planned").
  showPlanned: boolean;
  // "Clear view" hides every post from the grid WITHOUT touching `days`. It used to
  // empty `days[].slots`, which read as total loss of work (and reset the workflow rail
  // and the planning banner, both derived from the draft count). Deliberately absent
  // from PersistedCalendarState: a hidden grid must never survive a reload.
  isViewCleared: boolean;
  // Cross-subtree signal: agent-side completion (bulk run done, single draft ready)
  // bumps this so the calendar workspace re-fetches persisted drafts from the backend.
  calendarRefetchNonce: number;
  // Backend ids of drafts the user explicitly deleted, awaiting a server-side
  // delete by the persistence layer. Without this an agent-/teammate-created draft
  // would only vanish locally and reappear on the next refetch ("undeletable").
  pendingServerDeletes: string[];
  // Never-saved drafts whose last insert failed: their cards show "Failed to save" with
  // Recreate instead of looking like real posts. Bumping saveRetryNonce re-runs the autosave
  // for them. Absent from PersistedCalendarState: a reload retries anyway.
  saveFailedDraftIds: string[];
  saveRetryNonce: number;
  // Field edits written optimistically and not yet acknowledged by the server, keyed
  // by draft id. A refetch replaces `days` wholesale, so without this an edit made
  // while its PATCH was in flight would be discarded by the server's older copy.
  // Deliberately absent from PersistedCalendarState: in-flight state must never
  // survive a reload.
  pendingDraftEdits: Record<string, PendingDraftEdit>;
  eventHistory: EventHistory;
  backlogDrafts: OrganicCalendarDraft[];

  setDays: (days: OrganicCalendarDay[]) => void;
  updateDraft: (
    draftId: string,
    updater: (draft: OrganicCalendarDraft) => OrganicCalendarDraft,
  ) => void;
  moveDraft: (draftId: string, targetDayId: string) => void;
  bulkMoveDrafts: (draftIds: string[], targetDayId: string) => void;
  addDraft: (dayId: string, draft: OrganicCalendarDraft) => void;
  bulkDeleteDrafts: (draftIds: string[]) => void;
  // Drop ids from pendingServerDeletes once the persistence layer has deleted them
  // server-side (or confirmed there was nothing to delete).
  clearPendingServerDeletes: (backendIds: string[]) => void;
  setSaveFailedDraftIds: (draftIds: string[]) => void;
  retryDraftSaves: () => void;
  // Mark/unmark the fields of a draft whose write is in flight. Marking is additive
  // so two concurrent edits to different fields of one draft cannot unmark each other.
  markDraftEditPending: (draftId: string, fields: readonly DraftEditField[]) => void;
  clearDraftEditPending: (draftId: string, fields: readonly DraftEditField[]) => void;
  setSelectedDraftId: (id: string | null) => void;
  setEditingDraftId: (id: string | null) => void;
  /**
   * Select a draft AND open it in edit mode, in one atomic set. Two writes would let
   * `setSelectedDraftId`'s own intent-clearing land between them.
   */
  beginEditingDraft: (id: string) => void;
  setFocusedDayId: (id: string | null) => void;
  setSelectedDraftIds: (ids: string[]) => void;
  toggleDraftSelection: (id: string) => void;
  clearDraftSelection: () => void;
  setPersistedWeekStartId: (weekStartId: string | null) => void;
  toggleTrend: (trendId: string, maxSelections?: number) => void;
  setGridStatus: (status: GridStatus) => void;
  setGridProgress: (progress: {
    percent: number;
    message?: string;
    completed?: number;
    total?: number;
    failed?: number;
    stage?: string;
  }) => void;
  setGridError: (error: string | null) => void;
  setGridJobId: (jobId: string | null) => void;
  upsertGeneration: (entry: GenerationEntryInput) => void;
  removeGeneration: (jobId: string) => void;
  clearGenerations: () => void;
  // Evict finished generations after a short grace window, and drop entries that
  // are nominally "running" but have stopped reporting (a worker that died after a
  // lease loss never emits a terminal frame). Keeps the "N generations / N running"
  // counter from drifting upward forever and showing a phantom stuck run.
  pruneGenerations: () => void;
  setPlacementProgress: (
    placementId: string,
    progress: {
      percent: number;
      stage?: string;
      agentName?: string;
      message?: string;
    },
  ) => void;
  clearPlacementProgress: () => void;
  setGhosts: (dayId: string, count: number) => void;
  addEvent: (event: StreamEvent) => void;
  clearEventHistory: () => void;
  clearGhosts: () => void;
  /** Hide every post from the planner's views. Reversible, and never a delete. */
  clearView: () => void;
  restoreView: () => void;
  resetForBrandSwitch: () => void;

  addScheduledEvent: (date: string, event: Omit<ScheduledEvent, 'id'>) => void;
  updateEventTime: (eventId: string, newTime: { start: string; end: string }) => void;
  moveEventToDay: (eventId: string, targetDate: string) => void;
  setViewMode: (mode: 'week' | 'month' | 'list') => void;
  setDateRange: (range: CalendarDateRange | null) => void;
  setShowPlanned: (value: boolean) => void;
  requestCalendarRefetch: () => void;

  addBacklogDraft: (draft: OrganicCalendarDraft) => void;
  updateBacklogDraft: (
    draftId: string,
    updater: (draft: OrganicCalendarDraft) => OrganicCalendarDraft,
  ) => void;
  deleteBacklogDraft: (draftId: string) => void;
  promoteBacklogDraft: (draftId: string, dayId: string, timeLabel: string) => void;
  duplicateDraft: (sourceDraftId: string, targetDayId?: string, newTimeLabel?: string) => void;
  setAccountContext: (ctx: {
    accountIds: Partial<Record<PublishPlatform, string>>;
    accountOptions?: Partial<Record<PublishPlatform, PlannerAccountOption[]>>;
    brandId: string | null;
    timeZone?: string | null;
  }) => void;
  /** Point one platform at a different one of the brand's accounts. */
  selectAccount: (platform: PublishPlatform, accountId: string) => void;
}

type PersistedCalendarState = Pick<
  CalendarState,
  'selectedTrendIds' | 'persistedWeekStartId' | 'viewMode' | 'dateRange' | 'days' | 'backlogDrafts'
>;

// Bump when the persisted shape changes in a breaking way.
const CALENDAR_STORE_VERSION = 5;

// Drop every base64 blob before the draft is persisted to sessionStorage: the
// primary asset, each carousel slide, and the hyperframe cover. Media is re-signed
// from durable storage paths on load, so base64 must never bloat persisted state.
export function stripDraftBlobs(draft: OrganicCalendarDraft): OrganicCalendarDraft {
  const media = draft.mediaSuggestion;
  if (!media) return draft;
  return {
    ...draft,
    mediaSuggestion: {
      ...media,
      assetBase64: null,
      assets: media.assets?.map((asset) => ({ ...asset, assetBase64: null })),
      hyperframe: media.hyperframe ? { ...media.hyperframe, coverBase64: null } : media.hyperframe,
    },
  };
}

function sanitizePersistedCalendarState(
  state: Partial<CalendarState> | undefined,
): PersistedCalendarState {
  const selectedTrendIds = Array.isArray(state?.selectedTrendIds)
    ? state.selectedTrendIds.filter((id): id is string => typeof id === 'string').slice(0, 5)
    : [];

  const persistedWeekStartId =
    typeof state?.persistedWeekStartId === 'string' && state.persistedWeekStartId.trim().length > 0
      ? state.persistedWeekStartId
      : null;

  const viewMode: 'week' | 'month' | 'list' =
    state?.viewMode === 'week' || state?.viewMode === 'month' || state?.viewMode === 'list'
      ? state.viewMode
      : 'month';

  const candidateRange = state?.dateRange;
  const dateRange: CalendarDateRange | null =
    candidateRange &&
    typeof candidateRange === 'object' &&
    typeof candidateRange.from === 'string' &&
    typeof candidateRange.to === 'string'
      ? { from: candidateRange.from, to: candidateRange.to }
      : null;

  // Strip large binary blobs (assetBase64) to keep sessionStorage lean.
  const days: OrganicCalendarDay[] = Array.isArray(state?.days)
    ? state.days.map((day) => ({
        ...day,
        slots: day.slots.filter((draft) => !draft.untouchedQuickDraft).map(stripDraftBlobs),
      }))
    : [];

  const backlogDrafts: OrganicCalendarDraft[] = Array.isArray(state?.backlogDrafts)
    ? state.backlogDrafts.map(stripDraftBlobs)
    : [];

  return { selectedTrendIds, persistedWeekStartId, viewMode, dateRange, days, backlogDrafts };
}

export const useCalendarStore = create<CalendarState>()(
  persist(
    (set) => ({
      days: [],
      ghosts: {},
      selectedDraftId: null,
      focusedDayId: null,
      editingDraftId: null,
      selectedDraftIds: [],
      selectedTrendIds: [],
      persistedWeekStartId: null,
      accountContext: { accountIds: {}, accountOptions: {}, brandId: null },
      gridStatus: 'idle',
      gridProgress: { percent: 0 },
      gridError: null,
      gridJobId: null,
      placementProgress: {},
      generations: {},
      scheduledEvents: {},
      viewMode: 'month',
      dateRange: null,
      showPlanned: true,
      isViewCleared: false,
      calendarRefetchNonce: 0,
      pendingServerDeletes: [],
      saveFailedDraftIds: [],
      saveRetryNonce: 0,
      pendingDraftEdits: {},
      eventHistory: [],
      backlogDrafts: [],

      // Every write that changes WHAT the planner is looking at also un-hides it: a new
      // day set, a new timeframe, or a new view are all fresh things to see, and leaving
      // them hidden would look like the load failed.
      setDays: (days) =>
        set((state) => ({ days: shareUnchangedDays(state.days, days), isViewCleared: false })),

      markDraftEditPending: (draftId, fields) =>
        set((state) => {
          const existing = state.pendingDraftEdits[draftId];
          const merged = new Set([...(existing?.fields ?? []), ...fields]);
          return {
            pendingDraftEdits: {
              ...state.pendingDraftEdits,
              [draftId]: {
                fields: [...merged],
                startedAt: existing?.startedAt ?? Date.now(),
              },
            },
          };
        }),

      clearDraftEditPending: (draftId, fields) =>
        set((state) => {
          const existing = state.pendingDraftEdits[draftId];
          if (!existing) return {};
          const settled = new Set(fields);
          const remaining = existing.fields.filter((field) => !settled.has(field));
          const next = { ...state.pendingDraftEdits };
          if (remaining.length === 0) {
            delete next[draftId];
          } else {
            next[draftId] = { ...existing, fields: remaining };
          }
          return { pendingDraftEdits: next };
        }),

      // Only the day holding the draft gets new arrays. Every memoised cell compares its day,
      // so one caption keystroke used to hand all of them a fresh one; a miss changes nothing.
      // A group member's draft is reached by its own id, so a frame edits its row unchanged.
      updateDraft: (draftId, updater) =>
        set((state) => {
          let matched = false;
          const days = state.days.map((day) => {
            const slots = day.slots.map((slot) => updateSlotDraft(slot, draftId, updater));
            if (slots.every((slot, index) => slot === day.slots[index])) return day;
            matched = true;
            return { ...day, slots };
          });
          return matched ? { days } : state;
        }),

      moveDraft: (draftId, targetDayId) =>
        set((state) => {
          let movedDraft: OrganicCalendarDraft | undefined;

          const nextDays = state.days.map((day) => {
            const draftIndex = day.slots.findIndex((s) => s.id === draftId);
            if (draftIndex !== -1) {
              const slots = [...day.slots];
              [movedDraft] = slots.splice(draftIndex, 1);
              return { ...day, slots };
            }
            return day;
          });

          const moved = movedDraft;
          if (!moved) return { days: nextDays };

          // The drop target may be a synthesized day not yet in the loaded set
          // (the week grid renders 7 days regardless of what's loaded). Materialize
          // it so the dragged draft isn't lost.
          if (!nextDays.some((day) => day.id === targetDayId)) {
            return {
              days: [...nextDays, { ...makeCalendarDay(targetDayId), slots: [moved] }],
            };
          }

          return {
            days: nextDays.map((day) => {
              if (day.id === targetDayId) {
                return { ...day, slots: [...day.slots, moved] };
              }
              return day;
            }),
          };
        }),

      bulkMoveDrafts: (draftIds, targetDayId) =>
        set((state) => {
          const movedDrafts: OrganicCalendarDraft[] = [];
          const draftIdSet = new Set(draftIds);

          const nextDays = state.days.map((day) => {
            const remainingSlots = day.slots.filter((slot) => {
              if (draftIdSet.has(slot.id)) {
                movedDrafts.push(slot);
                return false;
              }
              return true;
            });
            return { ...day, slots: remainingSlots };
          });

          if (movedDrafts.length === 0) return { days: nextDays };

          // The target day may be a synthesized day not yet in the loaded set (the
          // week/month grid renders days regardless of what's loaded). Materialize it
          // exactly like moveDraft — otherwise the moved drafts vanish on a day miss.
          if (!nextDays.some((day) => day.id === targetDayId)) {
            return {
              days: [...nextDays, { ...makeCalendarDay(targetDayId), slots: movedDrafts }],
            };
          }

          return {
            days: nextDays.map((day) => {
              if (day.id === targetDayId) {
                return { ...day, slots: [...day.slots, ...movedDrafts] };
              }
              return day;
            }),
          };
        }),

      addDraft: (dayId, draft) =>
        set((state) => {
          // The target day may not be loaded (e.g. a "+" on a month-grid cell
          // outside the loaded set). Materialize it so the draft has a home rather
          // than being silently dropped by a day-id miss.
          if (!state.days.some((day) => day.id === dayId)) {
            return { days: [...state.days, { ...makeCalendarDay(dayId), slots: [draft] }] };
          }
          return {
            days: state.days.map((day) => {
              if (day.id !== dayId) return day;
              const exists = day.slots.findIndex((s) => s.id === draft.id);
              if (exists !== -1) {
                const slots = [...day.slots];
                slots[exists] = draft;
                return { ...day, slots };
              }
              return { ...day, slots: [...day.slots, draft] };
            }),
          };
        }),

      bulkDeleteDrafts: (draftIds) =>
        set((state) => {
          const draftIdSet = new Set(draftIds);
          // Collect the backend ids of the drafts being removed so the persistence
          // layer can delete the server rows too (RLS allows any brand member). A card is
          // its whole group: every member row goes with it.
          const backendIdsToDelete: string[] = [];
          for (const day of state.days) {
            for (const slot of day.slots) {
              if (!draftIdSet.has(slot.id)) continue;
              const rowIds = [
                slot.backendDraftId,
                ...(slot.groupMembers ?? []).map((member) => member.backendDraftId),
              ];
              for (const rowId of rowIds) {
                if (rowId && !backendIdsToDelete.includes(rowId)) backendIdsToDelete.push(rowId);
              }
            }
          }
          return {
            days: state.days.map((day) => ({
              ...day,
              slots: day.slots.filter((slot) => !draftIdSet.has(slot.id)),
            })),
            editingDraftId:
              state.editingDraftId && draftIdSet.has(state.editingDraftId)
                ? null
                : state.editingDraftId,
            pendingServerDeletes: backendIdsToDelete.length
              ? [...state.pendingServerDeletes, ...backendIdsToDelete]
              : state.pendingServerDeletes,
          };
        }),
      setSaveFailedDraftIds: (draftIds) =>
        set((state) =>
          draftIds.length === 0 && state.saveFailedDraftIds.length === 0
            ? ({} as Partial<CalendarState>)
            : { saveFailedDraftIds: draftIds },
        ),
      retryDraftSaves: () => set((state) => ({ saveRetryNonce: state.saveRetryNonce + 1 })),
      clearPendingServerDeletes: (backendIds) =>
        set((state) => {
          if (backendIds.length === 0) return {} as Partial<CalendarState>;
          const remove = new Set(backendIds);
          return {
            pendingServerDeletes: state.pendingServerDeletes.filter((id) => !remove.has(id)),
          };
        }),

      // Moving to a different draft abandons the edit intent; re-selecting the draft
      // already being edited leaves it standing.
      setSelectedDraftId: (id) =>
        set((state) => ({
          selectedDraftId: id,
          editingDraftId: state.editingDraftId === id ? state.editingDraftId : null,
        })),

      setEditingDraftId: (id) => set({ editingDraftId: id }),

      beginEditingDraft: (id) => set({ selectedDraftId: id, editingDraftId: id }),

      setFocusedDayId: (id) => set({ focusedDayId: id }),
      setSelectedDraftIds: (ids) => set({ selectedDraftIds: ids }),
      setPersistedWeekStartId: (weekStartId) => set({ persistedWeekStartId: weekStartId }),

      toggleDraftSelection: (id) =>
        set((state) => {
          const next = new Set(state.selectedDraftIds);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return { selectedDraftIds: Array.from(next) };
        }),

      // Every single-select click calls this; minting a fresh [] each time re-rendered
      // every cell that reads the multi-selection.
      clearDraftSelection: () =>
        set((state) => (state.selectedDraftIds.length > 0 ? { selectedDraftIds: [] } : state)),

      toggleTrend: (trendId, maxSelections = 5) =>
        set((state) => {
          const next = new Set(state.selectedTrendIds);
          if (next.has(trendId)) {
            next.delete(trendId);
          } else if (next.size < maxSelections) {
            next.add(trendId);
          }
          return { selectedTrendIds: Array.from(next) };
        }),

      setGridStatus: (status) =>
        set((state) => ({
          gridStatus: status,
          eventHistory: status === 'running' ? [] : state.eventHistory,
        })),
      setGridProgress: (progress) => set({ gridProgress: progress }),
      setGridError: (error) => set({ gridError: error }),
      setGridJobId: (jobId) => set({ gridJobId: jobId }),
      setPlacementProgress: (placementId, progress) =>
        set((state) => ({
          placementProgress: { ...state.placementProgress, [placementId]: progress },
        })),
      clearPlacementProgress: () => set({ placementProgress: {} }),
      upsertGeneration: (entry) =>
        set((state) => {
          const prev = state.generations[entry.jobId];
          return {
            generations: {
              ...state.generations,
              [entry.jobId]: {
                ...prev,
                ...entry,
                status: entry.status ?? prev?.status ?? 'queued',
                updatedAt: Date.now(),
              },
            },
          };
        }),
      removeGeneration: (jobId) =>
        set((state) => {
          if (!state.generations[jobId]) return {} as Partial<CalendarState>;
          const next = { ...state.generations };
          delete next[jobId];
          return { generations: next };
        }),
      clearGenerations: () => set({ generations: {} }),
      pruneGenerations: () =>
        set((state) => {
          const now = Date.now();
          const TERMINAL_TTL_MS = 20_000; // keep a finished card ~20s for "View draft"
          const STALE_ACTIVE_MS = 180_000; // a run silent for 3min is dead, not running
          const next: Record<string, GenerationEntry> = {};
          let changed = false;
          for (const [key, entry] of Object.entries(state.generations)) {
            const terminal =
              entry.status === 'completed' ||
              entry.status === 'failed' ||
              entry.status === 'cancelled';
            const age = now - entry.updatedAt;
            if (terminal && age > TERMINAL_TTL_MS) {
              changed = true;
              continue;
            }
            if (!terminal && age > STALE_ACTIVE_MS) {
              changed = true;
              continue;
            }
            next[key] = entry;
          }
          return changed ? { generations: next } : ({} as Partial<CalendarState>);
        }),
      addEvent: (event) =>
        set((state) => ({
          eventHistory: [...state.eventHistory, event].slice(-20),
        })),
      clearEventHistory: () => set({ eventHistory: [] }),

      setGhosts: (dayId, count) =>
        set((state) => ({
          ghosts: { ...state.ghosts, [dayId]: count },
        })),

      clearGhosts: () => set({ ghosts: {} }),

      // A hidden post cannot stay in the preview panel, so the selection goes with it.
      // Everything else — `days`, the grid status, the run history — is left standing.
      clearView: () =>
        set({
          isViewCleared: true,
          selectedDraftId: null,
          editingDraftId: null,
          selectedDraftIds: [],
        }),

      restoreView: () => set({ isViewCleared: false }),

      addScheduledEvent: (date, event) =>
        set((state) => {
          const newId = crypto.randomUUID();
          const currentEvents = state.scheduledEvents[date] || [];
          return {
            scheduledEvents: {
              ...state.scheduledEvents,
              [date]: [...currentEvents, { ...event, id: newId }],
            },
          };
        }),

      updateEventTime: (eventId, newTime) =>
        set((state) => {
          const newEvents = { ...state.scheduledEvents };
          for (const date in newEvents) {
            const index = newEvents[date].findIndex((e) => e.id === eventId);
            if (index !== -1) {
              newEvents[date] = [...newEvents[date]];
              newEvents[date][index] = {
                ...newEvents[date][index],
                startTime: newTime.start,
                endTime: newTime.end,
              };
              return { scheduledEvents: newEvents };
            }
          }
          return state;
        }),

      moveEventToDay: (eventId, targetDate) =>
        set((state) => {
          let eventToMove: ScheduledEvent | undefined;
          const newEvents = { ...state.scheduledEvents };

          for (const date in newEvents) {
            const index = newEvents[date].findIndex((e) => e.id === eventId);
            if (index !== -1) {
              const cloned = [...newEvents[date]];
              [eventToMove] = cloned.splice(index, 1);
              if (cloned.length === 0) {
                delete newEvents[date];
              } else {
                newEvents[date] = cloned;
              }
              break;
            }
          }

          if (!eventToMove) return state;

          const targetEvents = newEvents[targetDate] || [];
          newEvents[targetDate] = [...targetEvents, { ...eventToMove, date: targetDate }];

          return { scheduledEvents: newEvents };
        }),

      setViewMode: (mode) => set({ viewMode: mode, isViewCleared: false }),
      setDateRange: (range) => set({ dateRange: range, isViewCleared: false }),
      setShowPlanned: (value) => set({ showPlanned: value }),
      requestCalendarRefetch: () =>
        set((state) => ({ calendarRefetchNonce: state.calendarRefetchNonce + 1 })),

      addBacklogDraft: (draft) =>
        set((state) => ({
          backlogDrafts: [...state.backlogDrafts.filter((d) => d.id !== draft.id), draft],
        })),

      updateBacklogDraft: (draftId, updater) =>
        set((state) => ({
          backlogDrafts: state.backlogDrafts.map((d) => (d.id === draftId ? updater(d) : d)),
        })),

      deleteBacklogDraft: (draftId) =>
        set((state) => ({
          backlogDrafts: state.backlogDrafts.filter((d) => d.id !== draftId),
        })),

      promoteBacklogDraft: (draftId, dayId, timeLabel) =>
        set((state) => {
          const draft = state.backlogDrafts.find((d) => d.id === draftId);
          if (!draft) return {};
          const promoted: OrganicCalendarDraft = { ...draft, timeLabel, status: 'draft' };
          const day = state.days.find((d) => d.id === dayId);
          const dateLabel = day ? `${day.label}, ${day.dateLabel}` : draft.dateLabel;
          return {
            backlogDrafts: state.backlogDrafts.filter((d) => d.id !== draftId),
            days: state.days.map((d) => {
              if (d.id !== dayId) return d;
              return { ...d, slots: [...d.slots, { ...promoted, dateLabel }] };
            }),
          };
        }),

      duplicateDraft: (sourceDraftId, targetDayId, newTimeLabel) =>
        set((state) => {
          let sourceDraft: OrganicCalendarDraft | undefined;
          let sourceDayId: string | undefined;
          for (const day of state.days) {
            const found = day.slots.find((s) => s.id === sourceDraftId);
            if (found) {
              sourceDraft = found;
              sourceDayId = day.id;
              break;
            }
          }
          if (!sourceDraft) return {};

          const resolvedTargetDayId = targetDayId ?? sourceDayId;
          if (!resolvedTargetDayId) return {};

          // The target may be a day not yet in the loaded set (duplicating into
          // another month). Materialize it like moveDraft, or the copy has no home.
          const loadedTargetDay = state.days.find((d) => d.id === resolvedTargetDayId);
          const targetDay = loadedTargetDay ?? makeCalendarDay(resolvedTargetDayId);
          const clonedId = `draft-${crypto.randomUUID()}`;
          const cloned: OrganicCalendarDraft = {
            ...sourceDraft,
            untouchedQuickDraft: undefined,
            id: clonedId,
            // A duplicate is a NEW logical post the user now owns: fresh canonical
            // identity (override the spread source's) + manual origin so the autosave
            // persists it as its own row instead of colliding with the source.
            clientKey: clonedId,
            origin: 'manual',
            title: sourceDraft.title.endsWith(' (copy)')
              ? sourceDraft.title
              : `${sourceDraft.title} (copy)`,
            status: 'draft',
            timeLabel: newTimeLabel ?? sourceDraft.timeLabel,
            dateLabel: `${targetDay.label}, ${targetDay.dateLabel}`,
            seedTrendId: undefined,
            targetAccountId: undefined,
            // A copy is one new row on the card's own platform; the group's other rows stay theirs.
            platforms: [
              sourceDraft.groupMembers?.find(
                (member) => member.backendDraftId === sourceDraft.backendDraftId,
              )?.platform ??
                sourceDraft.platforms[0] ??
                'instagram',
            ],
            groupId: undefined,
            groupMembers: undefined,
            planSource: undefined,
            generationError: undefined,
            generationAttempts: undefined,
            platform_post_id: undefined,
            instagram_post_id: undefined,
            backendDraftId: undefined,
            publishingAssets: undefined,
            progress: undefined,
            generationStage: undefined,
          };

          if (!loadedTargetDay) {
            return { days: [...state.days, { ...targetDay, slots: [cloned] }] };
          }

          return {
            days: state.days.map((day) => {
              if (day.id === resolvedTargetDayId) {
                return { ...day, slots: [...day.slots, cloned] };
              }
              return day;
            }),
          };
        }),

      setAccountContext: (ctx) =>
        set({
          accountContext: {
            accountIds: ctx.accountIds,
            accountOptions: ctx.accountOptions ?? {},
            brandId: ctx.brandId,
            timeZone: ctx.timeZone ?? null,
          },
        }),

      selectAccount: (platform, accountId) =>
        set((state) => ({
          accountContext: {
            ...state.accountContext,
            accountIds: { ...state.accountContext.accountIds, [platform]: accountId },
          },
        })),

      resetForBrandSwitch: () =>
        set({
          days: [],
          ghosts: {},
          selectedDraftId: null,
          focusedDayId: null,
          editingDraftId: null,
          selectedDraftIds: [],
          selectedTrendIds: [],
          persistedWeekStartId: null,
          accountContext: { accountIds: {}, accountOptions: {}, brandId: null },
          gridStatus: 'idle',
          gridProgress: { percent: 0 },
          gridError: null,
          gridJobId: null,
          scheduledEvents: {},
          eventHistory: [],
          backlogDrafts: [],
          isViewCleared: false,
        }),
    }),
    {
      name: 'organic-calendar-storage',
      version: CALENDAR_STORE_VERSION,
      // sessionStorage: tab-scoped, survives hard navigation within a session,
      // does not bleed across tabs. Without a window (SSR, tests) nothing persists, but the
      // store keeps its persist API. Writes never throw: a brand too big for the quota
      // persists only its unsaved drafts.
      storage: createJSONStorage(() =>
        createCalendarSessionStorage(
          typeof window !== 'undefined' ? window.sessionStorage : NO_STORAGE,
        ),
      ),
      partialize: (state) => sanitizePersistedCalendarState(state),
      // v4 -> v5 introduces the month-default redesign + dateRange filter. Reset
      // viewMode to "month" on migration so existing sessions land on the new
      // primary view; ongoing persists keep whatever the user chooses thereafter.
      migrate: (persistedState) => ({
        ...sanitizePersistedCalendarState(persistedState as Partial<CalendarState>),
        viewMode: 'month' as const,
      }),
    },
  ),
);

// Register a teardown so brand switching wipes the calendar's persisted state.
// The store's storage key is not brand-scoped (would require Zustand re-mount);
// instead we reset in-memory state and clear the sessionStorage entry on switch.
if (typeof window !== 'undefined') {
  storeRegistry.register({
    name: 'organic-calendar',
    teardown: () => {
      try {
        useCalendarStore.getState().resetForBrandSwitch();
        window.sessionStorage.removeItem('organic-calendar-storage');
      } catch (error) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('[organic-calendar] teardown failed', error);
        }
      }
    },
  });
}
