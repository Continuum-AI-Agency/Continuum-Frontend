import type { StateStorage } from 'zustand/middleware';

/**
 * The calendar store persists the planner's loaded days so a hard navigation repaints at once.
 * Those days are a cache of server rows: a brand with hundreds of drafts (420 on La Chica de la IA,
 * Dec 18) outgrows the tab's storage quota, and a throwing setItem broke every store update —
 * view switches did nothing and a write during render took down the planner route.
 *
 * Above this many characters the write keeps only what the server cannot give back: drafts
 * that were never saved (no backendDraftId). The quota itself is ~5M characters per origin.
 */
export const CALENDAR_PERSIST_BUDGET_CHARS = 1_500_000;

type Slot = { backendDraftId?: unknown } & Record<string, unknown>;
type Day = { slots?: Slot[] } & Record<string, unknown>;
type PersistedEnvelope = {
  state?: { days?: Day[]; backlogDrafts?: Slot[] } & Record<string, unknown>;
} & Record<string, unknown>;

const isUnsaved = (slot: Slot) => typeof slot.backendDraftId !== 'string' || !slot.backendDraftId;

/** The envelope with only never-saved drafts kept, or null when it is not a persisted store. */
export function leanCalendarEnvelope(value: string): string | null {
  let envelope: PersistedEnvelope;
  try {
    envelope = JSON.parse(value) as PersistedEnvelope;
  } catch {
    return null;
  }
  const state = envelope?.state;
  if (!state || typeof state !== 'object') return null;
  const days = Array.isArray(state.days)
    ? state.days
        .map((day) => ({ ...day, slots: (day.slots ?? []).filter(isUnsaved) }))
        .filter((day) => day.slots.length > 0)
    : [];
  const backlogDrafts = Array.isArray(state.backlogDrafts)
    ? state.backlogDrafts.filter(isUnsaved)
    : [];
  return JSON.stringify({ ...envelope, state: { ...state, days, backlogDrafts } });
}

/** Where the store persists without a window: reads nothing, keeps nothing. */
export const NO_STORAGE: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

/**
 * A StateStorage over `storage` whose setItem never throws: a write over budget, or one the
 * browser refuses, falls back to the lean envelope, then to dropping the entry. Losing the
 * cache costs one refetch; throwing from a Zustand `set` costs the planner.
 */
export function createCalendarSessionStorage(
  storage: StateStorage,
  budgetChars: number = CALENDAR_PERSIST_BUDGET_CHARS,
): StateStorage {
  return {
    getItem: (name) => storage.getItem(name),
    removeItem: (name) => storage.removeItem(name),
    setItem: (name, value) => {
      const attempts = value.length > budgetChars ? [] : [value];
      const lean = leanCalendarEnvelope(value);
      if (lean !== null && lean.length <= budgetChars) attempts.push(lean);
      for (const attempt of attempts) {
        try {
          storage.setItem(name, attempt);
          return;
        } catch {
          // Quota or a disabled storage: try the smaller form, then drop the entry.
        }
      }
      try {
        storage.removeItem(name);
      } catch {
        // Storage unavailable: nothing persisted, nothing to clear.
      }
    },
  };
}
