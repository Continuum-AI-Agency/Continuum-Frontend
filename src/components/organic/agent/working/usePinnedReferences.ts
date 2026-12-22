import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { AgentMentionReference } from '@/lib/agent-references';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import { getCanvasPreview } from '../canvasMentions';
import {
  pinStorageKey,
  readPins,
  referenceKey,
  withMetadata,
  withPins,
  writePins,
} from './workingContextModel';

type PinScope = { storageKey: string | null; pins: AgentMentionReference[] };

/**
 * The pinned half of the working context. A pin outlives the composer: when a send, a reload or a
 * conversation change empties the chips, the missing pins go back through `onChange`.
 */
export function usePinnedReferences({
  userId,
  brandId,
  sessionId,
  references,
  onChange,
}: {
  userId: string;
  brandId: string;
  sessionId: string;
  references: AgentMentionReference[];
  onChange: (next: AgentMentionReference[]) => void;
}) {
  const storageKey = pinStorageKey(userId, brandId, sessionId);
  const [scope, setScope] = useState<PinScope>({ storageKey: null, pins: [] });
  const pins = scope.storageKey === storageKey ? scope.pins : [];

  // Stored pins carry no URL, and the Backend only sees a node's pixels through one. The open
  // Canvas has the current one, whenever its nodes finish loading.
  const urlless = pins.filter((pin) => pin.type === 'canvas_node' && !pin.metadata?.previewUrl);
  const liveUrls = useStudioStore(
    useShallow((state) =>
      urlless.map((pin) => {
        if (!state.activeRoomId || state.activeRoomId !== pin.metadata?.roomId) return null;
        const node = state.nodes.find((candidate) => candidate.id === pin.id);
        return (node && getCanvasPreview(node)?.url) ?? null;
      }),
    ),
  );

  const latestOnChange = useRef(onChange);
  useEffect(() => {
    latestOnChange.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (scope.storageKey !== storageKey) {
      const restored = readPins(storageKey);
      // Another conversation's pins stay in that conversation.
      const left = new Set(scope.pins.map(referenceKey));
      const kept = references.filter((reference) => !left.has(referenceKey(reference)));
      setScope({ storageKey, pins: restored });
      const next = withPins(kept, restored);
      if (next.length !== references.length || kept.length !== references.length) {
        latestOnChange.current(next);
      }
      return;
    }

    const urls = new Map<string, string>();
    scope.pins
      .filter((pin) => pin.type === 'canvas_node' && !pin.metadata?.previewUrl)
      .forEach((pin, index) => {
        const url = liveUrls[index];
        if (url) urls.set(referenceKey(pin), url);
      });
    const fill = (reference: AgentMentionReference) => {
      const url = urls.get(referenceKey(reference));
      return url && !reference.metadata?.previewUrl
        ? withMetadata(reference, 'previewUrl', url)
        : reference;
    };
    const filledPins = urls.size ? scope.pins.map(fill) : scope.pins;
    if (urls.size) setScope({ storageKey, pins: filledPins });
    const next = withPins(urls.size ? references.map(fill) : references, filledPins);
    if (next !== references) latestOnChange.current(next);
  }, [scope, storageKey, references, liveUrls]);

  return {
    pins,
    savePins: (next: AgentMentionReference[]) => {
      writePins(storageKey, next);
      setScope({ storageKey, pins: next });
    },
  };
}
