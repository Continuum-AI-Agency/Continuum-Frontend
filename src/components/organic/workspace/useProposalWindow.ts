'use client';
import { type RefObject, useEffect, useRef } from 'react';
import { z } from 'zod';
import { useCreativeWorkspace } from '../CreativeWorkspaceContext';

const key = z.string().min(1).max(200);
const envelope = z.object({
  channel: z.literal('organic-preview'),
  brandId: key,
  roomId: z.string().uuid().optional(),
  sessionId: key.optional(),
  version: key.optional(),
  selected: z.array(key).max(32).optional(),
  focus: key.optional(),
  review: z.string().uuid().optional(),
  ready: z.boolean().optional(),
});

// Window references limit the channel to the opener and its own popup. Pass invalidations
// only. Each window reads the reviewed content under its own authenticated session.
export function useProposalWindow(
  brandId: string,
  home: 'pane' | 'window',
  popup: RefObject<Window | null>,
) {
  const value = useCreativeWorkspace();
  const {
    sessionId,
    roomId,
    proposal,
    target,
    bindSession,
    refresh,
    selection,
    selectionListener,
    onFocus,
    finishReviewRequest,
  } = value ?? {};
  const opened = useRef<string | undefined>(undefined);
  const version = proposal ? proposal.id + '/' + proposal.revision : undefined;
  const child = home === 'window';
  useEffect(() => {
    if (!selectionListener) return;
    const peer = () => (child ? (window.opener as Window | null) : popup.current);
    const post = (extra: Partial<z.infer<typeof envelope>>) => {
      const dest = peer();
      if (!dest || dest.closed) return;
      dest.postMessage(
        { channel: 'organic-preview', brandId, roomId, sessionId, version, ...extra },
        window.location.origin,
      );
    };
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || !event.source || event.source !== peer())
        return;
      const parsed = envelope.safeParse(event.data);
      if (!parsed.success || parsed.data.brandId !== brandId) return;
      const msg = parsed.data;
      if (!child && msg.ready) {
        post({ focus: target?.ref, review: target?.review });
        return;
      }
      if (!msg.sessionId || !msg.roomId || roomId !== msg.roomId) return;
      if (child && sessionId !== msg.sessionId) {
        bindSession?.(msg.sessionId);
        return;
      }
      if (sessionId !== msg.sessionId) return;
      if (!child && msg.review && msg.version === version) finishReviewRequest?.(msg.review);
      if (!child && msg.selected) selection?.(msg.selected);
      if (
        child &&
        msg.focus &&
        msg.review &&
        msg.version === version &&
        opened.current !== msg.review
      ) {
        opened.current = msg.review;
        onFocus?.(msg.focus, true);
        post({ review: msg.review });
      } else if (child && msg.focus && !msg.review && msg.focus !== target?.ref)
        onFocus?.(msg.focus);
      if (msg.version && msg.version !== version) void refresh?.();
    }
    window.addEventListener('message', receive);
    if (child) {
      selectionListener.current = (selected) => post({ selected });
      post({ ready: true });
      if (version) post({});
    } else post({ focus: target?.ref, review: target?.review });
    return () => {
      window.removeEventListener('message', receive);
      if (child) selectionListener.current = null;
    };
  }, [
    child,
    brandId,
    sessionId,
    roomId,
    version,
    target,
    bindSession,
    refresh,
    selection,
    selectionListener,
    onFocus,
    finishReviewRequest,
    popup,
  ]);
}
