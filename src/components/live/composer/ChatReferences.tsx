'use client';

// The references a Live chat turn carries (./references.ts): the hook that receives them (a drop on
// the chat, an "Ask Jaina" button anywhere on the page, a drag that should open the drawer), the
// chips above the composer, and the line under a sent question. LiveChat keeps only the wiring.

import {
  describeLiveReference,
  type LiveChatReference,
  liveReferenceTitle,
} from '@continuum/contracts';
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Megaphone, Paperclip, X } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { ChatLocale } from './copy';
import {
  dragCarriesReference,
  LIVE_REFERENCE_DRAG_EVENT,
  LIVE_REFERENCE_EVENT,
  referenceFromDrop,
  withReference,
} from './references';

const WORDS = {
  es: {
    attached: 'Adjunto',
    remove: (title: string) => `Quitar ${title}`,
    drop: 'Suelta el anuncio para preguntarle a Jaina sobre él',
    placeholder: 'Pregunta sobre este anuncio (o envía para saber por qué funciona)',
    defaultQuestion: '¿Por qué funciona este anuncio y cómo hacemos nuestra versión de su ángulo?',
    competitor: 'Anuncio de competidor',
    own: 'Anuncio propio',
  },
  en: {
    attached: 'Attached',
    remove: (title: string) => `Remove ${title}`,
    drop: 'Drop the ad to ask Jaina about it',
    placeholder: 'Ask about this ad (or send to learn why it works)',
    defaultQuestion: 'Why does this ad work, and how do we make our version of its angle?',
    competitor: 'Competitor ad',
    own: 'Own ad',
  },
} as const;

export const referenceWords = (locale: ChatLocale) => WORDS[locale];

/** The blocks the agent reads under the question, one per reference. */
export function referencesWire(references: readonly LiveChatReference[], locale: ChatLocale) {
  return references.map((reference) => describeLiveReference(reference, locale)).join('\n\n');
}

export function useChatReferences(
  brandId: string,
  { onArrive }: { onArrive: (focus: boolean) => void },
) {
  const [references, setReferences] = useState<LiveChatReference[]>([]);
  const [dragging, setDragging] = useState(false);
  const arrive = useRef(onArrive);
  arrive.current = onArrive;

  const attach = useCallback((reference: LiveChatReference) => {
    setReferences((held) => withReference(held, reference));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onReference = (event: Event) => {
      const reference = (event as CustomEvent<LiveChatReference>).detail;
      if (!reference || reference.brandId !== brandId) return;
      attach(reference);
      arrive.current(true);
    };
    const onDrag = (event: Event) => {
      const detail = (event as CustomEvent<{ brandId?: string }>).detail;
      if (detail?.brandId === brandId) arrive.current(false);
    };
    window.addEventListener(LIVE_REFERENCE_EVENT, onReference);
    window.addEventListener(LIVE_REFERENCE_DRAG_EVENT, onDrag);
    return () => {
      window.removeEventListener(LIVE_REFERENCE_EVENT, onReference);
      window.removeEventListener(LIVE_REFERENCE_DRAG_EVENT, onDrag);
    };
  }, [attach, brandId]);

  const dropProps = {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!dragCarriesReference(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      setDragging(true);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      setDragging(false);
      const reference = referenceFromDrop(event.dataTransfer);
      if (!reference || reference.brandId !== brandId) return;
      event.preventDefault();
      attach(reference);
      arrive.current(true);
    },
  };

  return {
    references,
    dragging,
    dropProps,
    remove: (reference: LiveChatReference) =>
      setReferences((held) =>
        held.filter((ref) => !(ref.kind === reference.kind && ref.id === reference.id)),
      ),
    clear: () => setReferences([]),
  };
}

function ReferenceIcon({ reference }: { reference: LiveChatReference }) {
  return reference.kind === 'competitor_ad' ? (
    <Megaphone aria-hidden="true" className="size-3 shrink-0" />
  ) : (
    <Paperclip aria-hidden="true" className="size-3 shrink-0" />
  );
}

/** The chips above the composer: what the next question carries. */
export function ReferenceChips({
  references,
  locale,
  onRemove,
}: {
  references: readonly LiveChatReference[];
  locale: ChatLocale;
  onRemove: (reference: LiveChatReference) => void;
}) {
  const words = referenceWords(locale);
  if (references.length === 0) return null;
  return (
    <ul
      aria-label={words.attached}
      className="mx-3 mb-1.5 flex flex-wrap gap-1.5"
      data-testid="live-chat-references"
    >
      {references.map((reference) => {
        const title = liveReferenceTitle(reference, locale);
        return (
          <li
            className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 py-0.5 pr-0.5 pl-2 text-xs"
            data-kind={reference.kind}
            data-testid="live-chat-reference"
            key={`${reference.kind}:${reference.id}`}
          >
            <ReferenceIcon reference={reference} />
            <span className="sr-only">
              {reference.kind === 'competitor_ad' ? words.competitor : words.own}:
            </span>
            <span className="truncate">{title}</span>
            <button
              aria-label={words.remove(title)}
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              data-testid="live-chat-reference-remove"
              onClick={() => onRemove(reference)}
              type="button"
            >
              <X aria-hidden="true" className="size-3" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Under a sent question: which ads it was about. */
export function TurnReferences({
  references,
  locale,
}: {
  references: readonly LiveChatReference[] | undefined;
  locale: ChatLocale;
}) {
  if (!references?.length) return null;
  return (
    <p
      className="mt-1 flex flex-wrap gap-x-2 text-[11px] opacity-80"
      data-testid="live-chat-turn-references"
    >
      {references.map((reference) => (
        <span className="inline-flex items-center gap-1" key={`${reference.kind}:${reference.id}`}>
          <ReferenceIcon reference={reference} />
          {liveReferenceTitle(reference, locale)}
        </span>
      ))}
    </p>
  );
}

/** The ring the chat shows while a reference is dragged over it. */
export function DropOverlay({ active, locale }: { active: boolean; locale: ChatLocale }) {
  if (!active) return null;
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/5 p-6 text-center text-sm font-medium text-primary',
      )}
      data-testid="live-chat-drop"
    >
      {referenceWords(locale).drop}
    </div>
  );
}
