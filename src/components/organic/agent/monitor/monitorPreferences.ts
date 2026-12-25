// What this person hid or switched off, per brand. A convenience kept in the browser: it changes
// what the monitor shows them and nothing else.

import { useMemo, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { MONITOR_WATCHES, type MonitorFinding, type MonitorWatch } from './monitorModel';

const MAX_MUTED = 200;
const MAX_DISMISSED = 100;
const MAX_CONVERSATIONS = 20;

const preferencesSchema = z.object({
  /** Watches switched off for the brand. */
  off: z.array(z.enum(MONITOR_WATCHES)),
  /** Subjects never to raise again. The label is what the list to undo it from shows. */
  muted: z.array(z.object({ key: z.string(), label: z.string() })),
  /** Findings hidden in one conversation, newest conversation last. */
  dismissed: z.array(z.object({ sessionId: z.string(), ids: z.array(z.string()) })),
});
export type MonitorPreferences = z.infer<typeof preferencesSchema>;

const EMPTY: MonitorPreferences = { off: [], muted: [], dismissed: [] };
const STORAGE_PREFIX = 'continuum:organic:monitor:v1:';

export const monitorStorageKey = (userId: string, brandId: string) =>
  `${STORAGE_PREFIX}${userId}:${brandId}`;

export function parsePreferences(raw: string | null): MonitorPreferences {
  if (!raw) return EMPTY;
  try {
    const parsed = preferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

const dismissedIn = (preferences: MonitorPreferences, sessionId: string) =>
  preferences.dismissed.find((entry) => entry.sessionId === sessionId)?.ids ?? [];

function withDismissed(
  preferences: MonitorPreferences,
  sessionId: string,
  ids: string[],
): MonitorPreferences {
  const others = preferences.dismissed.filter((entry) => entry.sessionId !== sessionId);
  const dismissed = ids.length
    ? [...others, { sessionId, ids: ids.slice(-MAX_DISMISSED) }]
    : others;
  return { ...preferences, dismissed: dismissed.slice(-MAX_CONVERSATIONS) };
}

// Holds a choice the browser refused to store, so it still lasts until the page reloads.
const unsaved = new Map<string, string>();
const listeners = new Set<() => void>();

function readRaw(key: string): string | null {
  const held = unsaved.get(key);
  if (held !== undefined) return held;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useMonitorPreferences(scope: {
  userId: string;
  brandId: string;
  sessionId: string;
}) {
  const { userId, brandId, sessionId } = scope;
  const key = monitorStorageKey(userId, brandId);
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null,
  );
  return useMemo(() => {
    const preferences = parsePreferences(raw);
    const off = new Set(preferences.off);
    const mutedKeys = new Set(preferences.muted.map((entry) => entry.key));
    const dismissedIds = new Set(dismissedIn(preferences, sessionId));
    // Reads storage again rather than this render's copy: another tab may have written since.
    const update = (change: (current: MonitorPreferences) => MonitorPreferences) =>
      writeRaw(key, JSON.stringify(change(parsePreferences(readRaw(key)))));
    return {
      isOn: (watch: MonitorWatch) => !off.has(watch),
      isHidden: (finding: MonitorFinding) =>
        dismissedIds.has(finding.id) || mutedKeys.has(finding.muteKey),
      muted: preferences.muted,
      dismissedCount: dismissedIds.size,
      setWatch: (watch: MonitorWatch, on: boolean) =>
        update((current) => ({
          ...current,
          off: on
            ? current.off.filter((item) => item !== watch)
            : [...new Set([...current.off, watch])],
        })),
      dismiss: (id: string) =>
        update((current) =>
          withDismissed(current, sessionId, [
            ...dismissedIn(current, sessionId).filter((known) => known !== id),
            id,
          ]),
        ),
      restoreDismissed: () => update((current) => withDismissed(current, sessionId, [])),
      mute: (muteKey: string, label: string) =>
        update((current) => ({
          ...current,
          muted: [
            ...current.muted.filter((entry) => entry.key !== muteKey),
            { key: muteKey, label },
          ].slice(-MAX_MUTED),
        })),
      unmute: (muteKey: string) =>
        update((current) => ({
          ...current,
          muted: current.muted.filter((entry) => entry.key !== muteKey),
        })),
    };
  }, [raw, key, sessionId]);
}
