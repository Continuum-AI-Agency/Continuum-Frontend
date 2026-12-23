'use client';

// A creative handed to the Live chat as a typed reference (contracts `LiveChatReference`): a
// competitor's ad from the competitor wall, or one of the brand's own ads. Two ways in, same result:
//   drag     the card's `referenceDragProps` put the reference on the drag under
//            LIVE_REFERENCE_MIME and announce the drag (LIVE_REFERENCE_DRAG_EVENT) so the chat
//            drawer opens to receive it; the chat takes the drop.
//   button   "Ask Jaina" (`askJainaAbout`) — the keyboard and screen-reader path — sends it as a
//            window event (LIVE_REFERENCE_EVENT); the chat attaches it and takes focus, and the
//            sheet the card sits in closes.
// The drag carries no link (no text/uri-list): a link dropped on the canvas starts a remake.

import {
  LIVE_REFERENCE_MIME,
  type LiveChatReference,
  parseLiveReference,
} from '@continuum/contracts';
import type { DragEvent } from 'react';

export const LIVE_REFERENCE_EVENT = 'continuum:live-reference';
export const LIVE_REFERENCE_DRAG_EVENT = 'continuum:live-reference-drag';

/** The most references one turn carries. */
export const MAX_TURN_REFERENCES = 3;

/** Sends a reference to the Live chat (the button path). */
export function askJainaAbout(reference: LiveChatReference): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(LIVE_REFERENCE_EVENT, { detail: reference }));
}

/** What a draggable card spreads on its root. */
export function referenceDragProps(reference: LiveChatReference) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData(LIVE_REFERENCE_MIME, JSON.stringify(reference));
      if (typeof window !== 'undefined')
        window.dispatchEvent(
          new CustomEvent(LIVE_REFERENCE_DRAG_EVENT, { detail: { brandId: reference.brandId } }),
        );
    },
  } as const;
}

/** Whether a drag carries a reference (types are readable during dragover; data is not). */
export function dragCarriesReference(transfer: Pick<DataTransfer, 'types'> | null): boolean {
  return Boolean(transfer && Array.from(transfer.types).includes(LIVE_REFERENCE_MIME));
}

/** The reference a drop carries, or null. */
export function referenceFromDrop(
  transfer: Pick<DataTransfer, 'getData'>,
): LiveChatReference | null {
  return parseLiveReference(transfer.getData(LIVE_REFERENCE_MIME));
}

/** Adds a reference to the held ones: no duplicate, the newest kept when full. */
export function withReference(
  held: readonly LiveChatReference[],
  next: LiveChatReference,
): LiveChatReference[] {
  const others = held.filter((ref) => !(ref.kind === next.kind && ref.id === next.id));
  return [...others, next].slice(-MAX_TURN_REFERENCES);
}
