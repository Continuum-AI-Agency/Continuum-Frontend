import { useCallback, useEffect, useState } from 'react';
import type { TimelineMode } from './timelineEdits';

const STORAGE_KEY = 'continuum:video-studio:timeline-mode';

/** How this person likes to edit. A preference of the page, never part of the project. */
export function useTimelineMode(): [TimelineMode, (mode: TimelineMode) => void] {
  const [mode, setMode] = useState<TimelineMode>('magnetic');
  // Read after mount: the server renders the default.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === 'free') setMode('free');
    } catch {
      // Storage blocked: every visit starts magnetic.
    }
  }, []);
  const choose = useCallback((next: TimelineMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage blocked: the choice lasts until the page closes.
    }
  }, []);
  return [mode, choose];
}
