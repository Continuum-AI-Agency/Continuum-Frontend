'use client';

import * as React from 'react';

import {
  buildScaffoldForRange,
  buildUnscheduledDay,
  formatDayId,
  startOfWeek,
  UNSCHEDULED_DAY_ID,
} from '@/components/organic/primitives/calendar-utils';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
} from '@/components/organic/primitives/types';
import {
  buildPersistedDraftPayload,
  collapseDraftGroups,
  isBlankManualDraft,
  isPersistedDraftRowLike,
  mapPersistedRowToCalendarEntry,
  mergeUnsavedLocalDrafts,
  type PersistedOrganicDraftRow,
  resolvePersistedRowDayId,
} from '@/lib/organic/calendar-draft-persistence';
import { getVisibleMonthRange } from '@/lib/organic/calendar-posts';
import { trashDrafts } from '@/lib/organic/drafts-trash';
import type { OrganicPlatformKey } from '@/lib/organic/platforms';
import { newDraftFieldPatch } from '@/lib/organic/publishPlan';
import { useCalendarStore } from '@/lib/organic/store';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/sessionUser';
import {
  type CalendarDraftsLoadError,
  CalendarDraftsLoadFailure,
  loadCalendarDraftRows,
  logCalendarDraftsLoadFailure,
  toCalendarDraftsLoadError,
} from './calendarDraftsLoad';
import { useDraftFieldPersistence } from './useDraftFieldEditor';

type CalendarEntry = {
  dayId: string;
  draft: OrganicCalendarDraft;
};

type UseCalendarDraftPersistenceOptions = {
  brandProfileId?: string;
  calendarDays: OrganicCalendarDay[];
  setCalendarDays: (days: OrganicCalendarDay[]) => void;
  updateDraftById: (
    draftId: string,
    updater: (draft: OrganicCalendarDraft) => OrganicCalendarDraft,
  ) => void;
  platformAccountIds?: Partial<Record<OrganicPlatformKey, string>>;
  /** The brand's zone: a chip's time of day names a moment there, as the field route reads it. */
  timeZone?: string;
  /** A scheduled post's moment had passed, so the write floored it forward: tell the user. */
  onScheduleFloored?: (title: string, scheduledIso: string) => void;
  /** Deleted drafts landed in Trash (backend row ids): offer Undo. */
  onDraftsTrashed?: (backendIds: string[]) => void;
};

function parseUpdatedAt(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

// The week a given day falls in — written as informational metadata into slot_data
// so a draft on any day records a correct (per-day) week, not one ambient week.
function weekStartIdForDay(dayId: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayId);
  if (!match) return '';
  return formatDayId(
    startOfWeek(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))),
  );
}

function parseDayBoundary(dayId: string): Date {
  return new Date(`${dayId}T12:00:00`);
}

// The drafts the browser autosave owns: manually-authored, settled, on a real day.
// Everything the generation pipeline produces (agent posts, grid/trend seeds,
// "Generate with AI" placeholders — origin 'agent' or undefined) is server-owned
// and persisted by the backend with a canonical client_key. A positive allowlist
// (origin === 'manual') is the fix for duplicate posts: the old denylist
// (origin !== 'agent') let undefined-origin generation drafts slip through and
// get inserted a second time alongside the backend's own row. Same-clientKey
// entries (a store-level duplicate) collapse so each logical draft is written once.
function selectPersistableEntries(calendarDays: OrganicCalendarDay[]): CalendarEntry[] {
  const seenClientKeys = new Set<string>();
  return (
    calendarDays
      // The unscheduled sentinel is not a real date; its drafts are server-owned
      // and must never be written back with a bogus scheduled_date.
      .filter((day) => day.id !== UNSCHEDULED_DAY_ID)
      .flatMap((day) =>
        day.slots
          .filter((draft) => draft.status !== 'streaming')
          .filter((draft) => draft.origin === 'manual' && !draft.untouchedQuickDraft)
          // A new post nobody wrote anything into is not saved, even when an incidental update
          // (a cleared field, a platform tick) dropped its untouched mark.
          .filter((draft) => !isBlankManualDraft(draft))
          // ...and only until it has a row. A row that exists is written only through the
          // backend: the field route for content, platform and time, the status routes for
          // approve and unschedule. This effect used to UPDATE it from the browser after
          // every edit, half a second behind the field route, with the time composed in the
          // browser's zone and a client-clock updated_at that failed the next field save's
          // concurrency check.
          .filter((draft) => !draft.backendDraftId)
          .map((draft) => ({ dayId: day.id, draft })),
      )
      .filter((entry) => {
        const key = entry.draft.clientKey ?? entry.draft.id;
        if (seenClientKeys.has(key)) return false;
        seenClientKeys.add(key);
        return true;
      })
  );
}

function entryKey({ draft }: CalendarEntry): string {
  return draft.clientKey ?? draft.id;
}

function serializeEntry({ dayId, draft }: CalendarEntry): string {
  return JSON.stringify({
    id: draft.id,
    dayId,
    status: draft.status,
    title: draft.title,
    summary: draft.summary,
    captionPreview: draft.captionPreview,
    platforms: draft.platforms,
    timeLabel: draft.timeLabel,
    mediaCount: draft.mediaCount,
    generationError: draft.generationError ?? null,
    instagram_post_id: draft.instagram_post_id ?? null,
  });
}

// The synced state, one serialized form per logical draft, so a change is
// attributable to the draft that changed and only that draft is written.
type SyncedIndex = ReadonlyMap<string, string>;

function indexEntries(entries: CalendarEntry[]): SyncedIndex {
  return new Map(entries.map((entry) => [entryKey(entry), serializeEntry(entry)]));
}

function selectChangedEntries(entries: CalendarEntry[], synced: SyncedIndex): CalendarEntry[] {
  return entries.filter((entry) => synced.get(entryKey(entry)) !== serializeEntry(entry));
}

export function useCalendarDraftPersistence({
  brandProfileId,
  calendarDays,
  setCalendarDays,
  updateDraftById,
  platformAccountIds = {},
  timeZone,
  onScheduleFloored,
  onDraftsTrashed,
}: UseCalendarDraftPersistenceOptions) {
  const selectedId = useCalendarStore((state) => state.selectedDraftId);
  React.useEffect(() => {
    // The editor flushes queued typing on unmount. Leave that card alone until the edit lands.
    const { days, pendingDraftEdits } = useCalendarStore.getState();
    const abandoned = (draft: OrganicCalendarDraft) =>
      (draft.untouchedQuickDraft || isBlankManualDraft(draft)) &&
      !draft.backendDraftId &&
      draft.id !== selectedId &&
      !pendingDraftEdits[draft.id];
    if (!days.some((day) => day.slots.some(abandoned))) return;
    useCalendarStore.setState({
      days: days.map((day) =>
        day.slots.some(abandoned)
          ? { ...day, slots: day.slots.filter((draft) => !abandoned(draft)) }
          : day,
      ),
    });
  }, [selectedId]);

  const hydratedKeyRef = React.useRef<string | null>(null);
  // Re-render-visible mirror of hydratedKeyRef so consumers (e.g. the AI Studio
  // apply-on-return effect, selection restore) can wait for the initial fetch-all
  // to finish before acting, instead of racing it.
  const [isHydrated, setIsHydrated] = React.useState(false);
  // A ref, so a new callback identity never re-arms the autosave effect.
  const onScheduleFlooredRef = React.useRef(onScheduleFloored);
  onScheduleFlooredRef.current = onScheduleFloored;
  const knownBackendIdsRef = React.useRef<Set<string>>(new Set());
  const saveRetryNonce = useCalendarStore((state) => state.saveRetryNonce);
  const setSaveFailedDraftIds = useCalendarStore((state) => state.setSaveFailedDraftIds);
  const lastSyncedRef = React.useRef<SyncedIndex>(new Map());
  const syncInFlightRef = React.useRef(false);
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const { persistDraftFields } = useDraftFieldPersistence();
  // Live view of the current grid so a refetch can preserve in-flight local drafts
  // (manual constructions not yet autosaved) instead of clobbering them.
  const calendarDaysRef = React.useRef(calendarDays);
  calendarDaysRef.current = calendarDays;
  // Only the latest load may write the grid. An older answer landing after a newer one
  // would put back a group as it was before a platform was ticked, and the next tick, built
  // from that stale card, would delete the new member row on the server.
  const refetchSeqRef = React.useRef(0);
  // At most one list load in flight per brand, plus at most one queued behind it. Every
  // realtime change, autosave and restore asks for a reload, and each answer is the brand's
  // whole list (1.4 MB for the largest): a burst of N asks used to cost N full GETs, which is
  // how one browser reached 139 loads an hour. A caller that asks while a load is in flight
  // gets the queued load, which starts after the current one ends and so sees its write.
  const inFlightRef = React.useRef<{ brandId: string; promise: Promise<void> } | null>(null);
  const queuedRef = React.useRef<{ brandId: string; promise: Promise<void> } | null>(null);
  // The brand the Planner shows NOW. A load started for another brand (in flight, or queued
  // behind one, when the user switched) must neither paint its rows into this brand's grid,
  // where an edit would then write the other brand's rows, nor raise this brand's banner.
  const currentBrandRef = React.useRef(brandProfileId);
  currentBrandRef.current = brandProfileId;
  const [draftsLoadError, setDraftsLoadError] = React.useState<CalendarDraftsLoadError | null>(
    null,
  );

  const loadRows = React.useCallback(
    async (brandId: string): Promise<unknown[]> => {
      try {
        return await loadCalendarDraftRows(brandId);
      } catch (error) {
        // An expired access token reaches the route as a 401 before the browser client has
        // refreshed it. Refresh once and ask again; a second 401 is a real sign-out.
        if (!(error instanceof CalendarDraftsLoadFailure) || error.detail.status !== 401) {
          throw error;
        }
        const { data, error: refreshError } = await supabase.auth.refreshSession();
        if (refreshError || !data.session) throw error;
        return loadCalendarDraftRows(brandId);
      }
    },
    [supabase],
  );

  const loadAndApply = React.useCallback(
    async (brandId: string) => {
      const seq = ++refetchSeqRef.current;

      // Fetch ALL of the brand's drafts (no date window). The calendar is no longer
      // week-scoped: every draft is loaded once, and each view filters/derives its
      // own slice locally, so a draft can never be hidden by the fetch range again.
      let rows: unknown[];
      try {
        rows = await loadRows(brandId);
      } catch (error) {
        const detail = toCalendarDraftsLoadError(error);
        logCalendarDraftsLoadFailure(detail);
        // The grid keeps whatever it already shows: a failed load is a banner, never an
        // empty calendar.
        if (seq === refetchSeqRef.current && brandId === currentBrandRef.current) {
          setDraftsLoadError(detail);
        }
        throw error;
      }
      if (seq !== refetchSeqRef.current || brandId !== currentBrandRef.current) return;
      setDraftsLoadError(null);

      // One malformed row costs that row, never the list: each row is resolved and mapped
      // on its own, and the ones that cannot be are counted and logged.
      let droppedRows = 0;
      const resolvedRows: Array<{ row: PersistedOrganicDraftRow; dayId: string }> = [];
      for (const row of rows) {
        if (!isPersistedDraftRowLike(row)) {
          droppedRows += 1;
          continue;
        }
        try {
          resolvedRows.push({ row, dayId: resolvePersistedRowDayId(row, timeZone) });
        } catch {
          droppedRows += 1;
        }
      }

      // Scaffold must contain a home day for every loaded draft (or the mapper drops
      // it), so pre-scan day ids before mapping. The visible month around today seeds
      // an always-paintable span even for a brand with no drafts there.
      const loadedDayIds = resolvedRows.map(({ dayId }) => dayId);
      const visibleMonth = getVisibleMonthRange(new Date());
      const days = buildScaffoldForRange(
        loadedDayIds,
        parseDayBoundary(visibleMonth.start),
        parseDayBoundary(visibleMonth.end),
      );
      if (loadedDayIds.includes(UNSCHEDULED_DAY_ID)) {
        days.push(buildUnscheduledDay());
      }

      const mapped: CalendarEntry[] = [];
      const updatedAtByDraftId = new Map<string, number>();
      const knownIds = new Set<string>();

      for (const { row } of resolvedRows) {
        let entry: CalendarEntry | null;
        try {
          entry = mapPersistedRowToCalendarEntry(row, days, timeZone);
        } catch {
          droppedRows += 1;
          continue;
        }
        if (!entry) continue;

        mapped.push(entry);
        const updatedAt = parseUpdatedAt(row.updated_at);
        updatedAtByDraftId.set(
          entry.draft.id,
          Math.max(updatedAtByDraftId.get(entry.draft.id) ?? 0, updatedAt),
        );
        knownIds.add(row.id);
      }
      if (droppedRows > 0) {
        console.warn('[planner] dropped malformed draft rows', {
          dropped: droppedRows,
          loaded: rows.length,
        });
      }

      // Fan-out siblings are N rows of ONE post. Collapse them before the dedupe so the
      // grid gets one card with N platform badges instead of N identical cards.
      const dedupedByDraftId = new Map<string, { updatedAt: number; entry: CalendarEntry }>();
      for (const entry of collapseDraftGroups(mapped)) {
        const updatedAt = updatedAtByDraftId.get(entry.draft.id) ?? 0;
        const existing = dedupedByDraftId.get(entry.draft.id);
        if (!existing || updatedAt >= existing.updatedAt) {
          dedupedByDraftId.set(entry.draft.id, { updatedAt, entry });
        }
      }

      for (const { entry } of dedupedByDraftId.values()) {
        const day = days.find((item) => item.id === entry.dayId);
        if (!day) continue;
        day.slots.push(entry.draft);
      }

      // What the server holds IS the synced state. Baselining the signature here is
      // what keeps hydration (and every later reconcile) from writing the unchanged
      // rows straight back: the autosave only fires for a draft that differs from
      // this set, never for the act of loading it. Without this the first effect
      // after hydration compared the grid against an empty signature and PATCHed
      // every manual draft on every planner mount.
      lastSyncedRef.current = indexEntries(selectPersistableEntries(days));
      // Non-destructive reconcile: keep never-persisted local drafts that the server
      // hasn't echoed yet, so a refetch racing a fresh manual construction can't wipe it.
      setCalendarDays(mergeUnsavedLocalDrafts(days, calendarDaysRef.current));
      knownBackendIdsRef.current = knownIds;
    },
    [loadRows, setCalendarDays, timeZone],
  );

  const refetch = React.useCallback((): Promise<void> => {
    if (!brandProfileId) return Promise.resolve();
    const brandId = brandProfileId;

    const start = (): Promise<void> => {
      const promise = loadAndApply(brandId).finally(() => {
        if (inFlightRef.current?.promise === promise) inFlightRef.current = null;
      });
      inFlightRef.current = { brandId, promise };
      return promise;
    };

    const inFlight = inFlightRef.current;
    if (inFlight?.brandId !== brandId) return start();

    const queued = queuedRef.current;
    if (queued?.brandId === brandId) return queued.promise;
    const promise = inFlight.promise
      // The queued load runs whether the current one failed or not; its own outcome is what
      // its callers see.
      .catch(() => undefined)
      .then(() => {
        if (queuedRef.current?.promise === promise) queuedRef.current = null;
        // Queued for a brand the Planner has since left: there is nothing to reload.
        if (brandId !== currentBrandRef.current) return;
        return start();
      });
    queuedRef.current = { brandId, promise };
    return promise;
  }, [brandProfileId, loadAndApply]);

  React.useEffect(() => {
    if (!brandProfileId) return;

    const key = brandProfileId;
    // A reload queued for the previous brand must not run after the switch.
    if (queuedRef.current && queuedRef.current.brandId !== key) queuedRef.current = null;
    hydratedKeyRef.current = null;
    setIsHydrated(false);
    setDraftsLoadError(null);
    lastSyncedRef.current = new Map();
    knownBackendIdsRef.current = new Set();

    const load = async () => {
      try {
        await refetch();
      } catch {
        // Not silent: the load recorded `draftsLoadError` and logged it. The Planner shows
        // the banner and Retry; hydration still completes so the local cache stays usable.
      } finally {
        hydratedKeyRef.current = key;
        setIsHydrated(true);
      }
    };

    void load();
  }, [brandProfileId, refetch]);

  React.useEffect(() => {
    if (!brandProfileId) return;
    if (hydratedKeyRef.current !== brandProfileId) return;

    const persistableEntries = selectPersistableEntries(calendarDays);
    const changedEntries = selectChangedEntries(persistableEntries, lastSyncedRef.current);
    if (changedEntries.length === 0) return;

    const timer = setTimeout(() => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;

      const sync = async () => {
        try {
          const user = await getSessionUser();
          if (!user) return;

          const organicSchema = supabase.schema('organic' as never) as any;
          // The autosave NEVER deletes. It used to infer a delete from "a row I
          // created is no longer in `days`", which made every transient empty or
          // partial grid a mass delete: the Clear button, a brand switch, a failed
          // refetch and a partial hydration all silently destroyed rows, and only
          // agent-created drafts came back on the next fetch. Deletion is now
          // exclusively the explicit `pendingServerDeletes` queue that user-initiated
          // deletes populate and the sibling effect below drains.
          const failedIds: string[] = [];
          for (const entry of changedEntries) {
            const payload = buildPersistedDraftPayload({
              brandId: brandProfileId,
              weekStartId: weekStartIdForDay(entry.dayId),
              dayId: entry.dayId,
              draft: entry.draft,
              platformAccountIds,
              timeZone,
            });

            // UPSERT on the canonical (brand_id, client_key): if a refetch already
            // echoed this logical draft (or a write-back was missed), this updates
            // the existing row instead of minting a duplicate.
            const { data: created, error } = await organicSchema
              .from('organic_calendar_drafts')
              .upsert(
                {
                  brand_id: payload.brand_id,
                  client_key: payload.client_key,
                  platform: payload.platform,
                  platform_account_id: payload.platform_account_id,
                  status: payload.status,
                  scheduled_date: payload.scheduled_date,
                  slot_data: payload.slot_data,
                  user_id: user.id,
                },
                { onConflict: 'brand_id,client_key' },
              )
              .select('id, updated_at')
              .single();
            if (error || !created?.id) {
              // Never silent: the card says "Failed to save" and offers Recreate.
              failedIds.push(entry.draft.id);
              continue;
            }
            // The floor is kept (a past scheduled_date would publish on the poller's next
            // tick), but it is never silent: the user picked a moment that has passed.
            if (payload.scheduledDateFloored && payload.scheduled_date) {
              onScheduleFlooredRef.current?.(entry.draft.title, payload.scheduled_date);
            }

            knownBackendIdsRef.current.add(created.id);
            updateDraftById(entry.draft.id, (draft) => ({
              ...draft,
              backendDraftId: created.id,
              updatedAt: created.updated_at ?? draft.updatedAt,
            }));
            // The insert carries the post's content only inside the snapshot, which the
            // publisher never reads. The field route puts it in content_json, where the preview
            // already showed it; typed since the tick began is included.
            const latest =
              calendarDaysRef.current
                .flatMap((day) => day.slots)
                .find((draft) => draft.id === entry.draft.id) ?? entry.draft;
            const saved = await persistDraftFields(
              { id: latest.id, backendDraftId: created.id, updatedAt: created.updated_at ?? null },
              newDraftFieldPatch(latest),
            );
            if (saved.ok && saved.updatedAt) {
              const updatedAt = saved.updatedAt;
              updateDraftById(entry.draft.id, (draft) => ({ ...draft, updatedAt }));
            }
          }

          // A failed insert stays out of the synced baseline, so Recreate (or the next edit)
          // tries it again.
          const failed = new Set(failedIds);
          lastSyncedRef.current = indexEntries(
            persistableEntries.filter((entry) => !failed.has(entry.draft.id)),
          );
          setSaveFailedDraftIds(failedIds);
          await refetch();
        } finally {
          syncInFlightRef.current = false;
        }
      };

      void sync();
    }, 500);

    return () => clearTimeout(timer);
  }, [
    brandProfileId,
    calendarDays,
    persistDraftFields,
    platformAccountIds,
    refetch,
    saveRetryNonce,
    setSaveFailedDraftIds,
    supabase,
    timeZone,
    updateDraftById,
  ]);

  // Drain user-initiated draft deletions to the server. This is the ONLY path that
  // deletes: an explicit, user-initiated, confirmed delete. It moves the rows to Trash
  // through the Backend (brand-scoped, so agent- and teammate-created rows go too), where
  // they stay restorable for 30 days. A row the server refused (published since) comes
  // back on the refetch.
  const pendingServerDeletes = useCalendarStore((s) => s.pendingServerDeletes);
  const clearPendingServerDeletes = useCalendarStore((s) => s.clearPendingServerDeletes);
  const onDraftsTrashedRef = React.useRef(onDraftsTrashed);
  onDraftsTrashedRef.current = onDraftsTrashed;
  React.useEffect(() => {
    if (!brandProfileId) return;
    if (pendingServerDeletes.length === 0) return;
    const ids = pendingServerDeletes;
    let cancelled = false;

    const run = async () => {
      try {
        const result = await trashDrafts(brandProfileId, ids);
        for (const id of result.trashed) knownBackendIdsRef.current.delete(id);
        if (result.trashed.length > 0) onDraftsTrashedRef.current?.(result.trashed);
        if (result.refused.length > 0) await refetch();
      } catch {
        // The cards are already gone locally; a refetch puts back anything the server kept.
        await refetch().catch(() => undefined);
      }
      // Clear the snapshot we processed regardless of outcome so a row that is already
      // gone can't wedge the queue; newly-queued ids survive.
      if (!cancelled) clearPendingServerDeletes(ids);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [brandProfileId, pendingServerDeletes, clearPendingServerDeletes, refetch]);

  return { refetch, isHydrated, draftsLoadError };
}
