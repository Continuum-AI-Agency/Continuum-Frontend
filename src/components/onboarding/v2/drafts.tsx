'use client';

// Typed text that is not saved yet. It outlives a refresh of this tab, for this account and brand
// only, and logging out purges it with every other `continuum:` key.
//
// Files are never stored: while one is only in this tab, or still uploading, whoever holds it says
// so, and what would rebuild the page waits.

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

type DraftContextValue = {
  /** Null keeps drafts in memory only. */
  scope: string | null;
  onUnsaved: (box: string, unsaved: boolean) => void;
  onHoldingFiles?: (holder: string, holding: boolean) => void;
};

const DraftContext = createContext<DraftContextValue>({ scope: null, onUnsaved: () => {} });

export const draftScope = (accountId: string, brandId: string) =>
  `continuum:onboarding-draft:${accountId}:${brandId}:`;

/** Storage can be missing or full. Typing must never depend on it. */
function withStorage<T>(use: (storage: Storage) => T): T | null {
  try {
    return use(window.sessionStorage);
  } catch {
    return null;
  }
}

export function clearDrafts(scope: string) {
  withStorage((storage) => {
    for (const key of Object.keys(storage)) if (key.startsWith(scope)) storage.removeItem(key);
  });
}

export function DraftProvider({
  scope,
  onUnsaved,
  onHoldingFiles,
  children,
}: DraftContextValue & { children: ReactNode }) {
  const value = useMemo(
    () => ({ scope, onUnsaved, onHoldingFiles }),
    [scope, onUnsaved, onHoldingFiles],
  );
  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

/** Says that `holder` has files which a rebuilt page would lose. */
export function useHoldingFiles(holder: string, holding: boolean) {
  const { onHoldingFiles } = useContext(DraftContext);
  useEffect(() => {
    onHoldingFiles?.(holder, holding);
    return () => onHoldingFiles?.(holder, false);
  }, [holder, holding, onHoldingFiles]);
}

/** `saved` is shown until something else is typed. */
export function useDraft(box: string, saved: string) {
  const { scope, onUnsaved } = useContext(DraftContext);
  const [draft, setDraft] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const key = scope ? scope + box : null;

  // After the first paint: the server cannot know what this tab holds.
  useEffect(() => {
    const stored = key ? withStorage((storage) => storage.getItem(key)) : null;
    if (stored === null) return;
    setDraft(stored);
    setRestored(true);
  }, [key]);

  const unsaved = draft !== null;
  useEffect(() => {
    onUnsaved(box, unsaved);
    return () => onUnsaved(box, false);
  }, [box, unsaved, onUnsaved]);

  const setText = (next: string) => {
    const kept = next === saved ? null : next;
    setDraft(kept);
    if (key)
      withStorage((storage) =>
        kept === null ? storage.removeItem(key) : storage.setItem(key, kept),
      );
  };
  /** Drops the draft, unless more was typed since `sent`. */
  const clear = useCallback(
    (sent?: string) => {
      setDraft((current) => (sent !== undefined && current !== sent ? current : null));
      if (!key) return;
      withStorage((storage) => {
        if (sent === undefined || storage.getItem(key) === sent) storage.removeItem(key);
      });
    },
    [key],
  );
  return { text: draft ?? saved, setText, clear, restored };
}
