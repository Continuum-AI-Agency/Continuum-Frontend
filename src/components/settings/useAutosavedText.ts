'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// A text setting that saves itself on Enter or when the field loses focus. It saves only a real
// change, one save at a time and in order; a failed save puts the stored value back. Whatever is
// typed while a save runs is the member's next edit, so no result ever overwrites it.

type AutosavedText = {
  value: string;
  setValue: (next: string) => void;
  /** Call on blur and on submit. Enter submits and the field then blurs: still one save. */
  commit: () => void;
};

export function useAutosavedText({
  stored,
  save,
  onEmpty,
}: {
  stored: string;
  /** Saves the trimmed value and reports to the member; false when it was not saved. */
  save: (next: string) => Promise<boolean>;
  onEmpty?: () => void;
}): AutosavedText {
  const [value, setValue] = useState(stored);
  // What the server holds, and the newest value it has or is being sent.
  const held = useRef(stored);
  const sent = useRef(stored);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const settle = useCallback((from: string, to: string) => {
    setValue((current) => (current.trim() === from ? to : current));
  }, []);

  useEffect(() => {
    if (sent.current === held.current) {
      settle(sent.current, stored);
      sent.current = stored;
    }
    held.current = stored;
  }, [stored, settle]);

  const commit = () => {
    const next = value.trim();
    if (!next || next === sent.current) {
      setValue(sent.current);
      if (!next) onEmpty?.();
      return;
    }
    sent.current = next;
    queue.current = queue.current.then(async () => {
      if (await save(next).catch(() => false)) {
        held.current = next;
        settle(next, next);
        return;
      }
      if (sent.current === next) sent.current = held.current;
      settle(next, held.current);
    });
  };

  return { value, setValue, commit };
}
