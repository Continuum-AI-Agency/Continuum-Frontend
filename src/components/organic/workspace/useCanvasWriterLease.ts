'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  type CanvasLeaseSnapshot,
  CanvasWriterLease,
  createBroadcastLeaseTransport,
} from './canvasWriterLease';

const IDLE: CanvasLeaseSnapshot = {
  status: 'idle',
  holderId: null,
  roomId: null,
  deniedReason: null,
};
const noopSubscribe = () => () => undefined;

function newWindowId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * This window's lease on the brand canvas. While `wanted`, it claims the canvas; when it
 * stops wanting it, it releases. The page hiding (close, reload, navigation) hands the
 * canvas back to whichever window gave it here.
 */
export function useCanvasWriterLease({
  brandId,
  wanted,
  flush,
  initialRoomId,
}: {
  brandId: string;
  wanted: boolean;
  flush: () => Promise<boolean>;
  initialRoomId?: string | null;
}) {
  const flushRef = useRef(flush);
  flushRef.current = flush;
  const initialRoomRef = useRef(initialRoomId ?? null);
  const wantedRef = useRef(wanted);
  wantedRef.current = wanted;
  const [lease, setLease] = useState<CanvasWriterLease | null>(null);

  useEffect(() => {
    const next = new CanvasWriterLease({
      id: newWindowId(),
      transport: createBroadcastLeaseTransport(brandId),
      flush: () => flushRef.current(),
      initialRoomId: initialRoomRef.current,
    });
    next.start();
    setLease(next);
    const onPageHide = () => next.release({ handBack: true });
    // A page restored from the back/forward cache released on the way out; ask again.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && wantedRef.current) next.claim();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      next.dispose();
      setLease(null);
    };
  }, [brandId]);

  useEffect(() => {
    if (!lease) return;
    if (wanted) lease.claim();
    else lease.release();
  }, [lease, wanted]);

  const snapshot = useSyncExternalStore(
    lease?.subscribe ?? noopSubscribe,
    lease?.getSnapshot ?? (() => IDLE),
    () => IDLE,
  );

  const claim = useCallback(() => lease?.claim(), [lease]);
  const release = useCallback(
    (options?: { handBack?: boolean }) => lease?.release(options),
    [lease],
  );
  const setRoom = useCallback((roomId: string) => lease?.setRoom(roomId), [lease]);
  const markHolderGone = useCallback(() => lease?.markHolderGone(), [lease]);
  const requestHolderFlush = useCallback(
    () => lease?.requestHolderFlush() ?? Promise.resolve(true),
    [lease],
  );

  return { snapshot, claim, release, setRoom, markHolderGone, requestHolderFlush };
}
