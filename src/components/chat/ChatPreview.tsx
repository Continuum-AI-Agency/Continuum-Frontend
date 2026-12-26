'use client';

// The one hover preview every agent chat uses (Organic, Jaina, Live): a media tile, a sent or
// pending attachment, a link the agent or the reader wrote. Before this each surface had its own
// HoverCard, which opened for a mouse and a keyboard but never for a finger, and a link opened a
// new tab before anyone could see where it went.
//
// One trigger, three ways in:
//   - mouse: hover, after a short delay (Base UI PreviewCard, mouse-only hover);
//   - keyboard: focus-visible opens it, Escape closes it, and the trigger is described by the
//     card while it is open, so a screen reader announces what the preview says;
//   - touch: the first tap previews, the second tap is the trigger's own action (tapIntent).
//
// The trigger is the caller's own element (a button, a link). Its onClick still runs on
// activation; only a previewing touch tap is held back.

import { useTranslations } from 'next-intl';
import {
  cloneElement,
  type MouseEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  useId,
  useRef,
  useState,
} from 'react';
import { FileText, Lock, LockOpen } from '@/components/icons';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { cn } from '@/lib/utils';
import { describeSource, documentFormatLabel, tapIntent } from './previewModel';

type TriggerProps = {
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  'aria-describedby'?: string;
};

export type ChatPreviewProps = {
  /** The element that carries the preview: a button or a link with an accessible name. */
  trigger: ReactElement<TriggerProps>;
  /** The card's body. */
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  className?: string;
  /** Media buttons already open a preview, so a touch needs no intermediate card. */
  activateOnTap?: boolean;
  /** Side-by-side on wide screens, above or below the trigger on narrow ones. */
  media?: boolean;
  openDelay?: number;
  closeDelay?: number;
};

export function ChatPreview({
  trigger,
  children,
  side = 'top',
  align = 'start',
  className,
  activateOnTap = false,
  media = false,
  openDelay = media ? 125 : 200,
  closeDelay = 120,
}: ChatPreviewProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState(side);
  function changeOpen(next: boolean) {
    // Check only at intent time. A strip can contain dozens of off-screen triggers.
    if (media && next) setPlacement(window.innerWidth >= 960 ? 'right' : 'top');
    setOpen(next);
  }
  const pointerTypeRef = useRef<string | null>(null);
  const cardId = useId();
  const own = trigger.props;

  const element = cloneElement(trigger, {
    'aria-describedby': open
      ? [own['aria-describedby'], cardId].filter(Boolean).join(' ')
      : own['aria-describedby'],
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      pointerTypeRef.current = event.pointerType;
      own.onPointerDown?.(event);
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      const intent = tapIntent(pointerTypeRef.current, open);
      pointerTypeRef.current = null;
      if (!activateOnTap && intent === 'preview') {
        event.preventDefault();
        event.stopPropagation();
        changeOpen(true);
        return;
      }
      if (activateOnTap) setOpen(false);
      own.onClick?.(event);
    },
  });

  return (
    <HoverCard open={open} onOpenChange={changeOpen} openDelay={openDelay} closeDelay={closeDelay}>
      <HoverCardTrigger render={element} />
      <HoverCardContent
        id={cardId}
        side={media ? placement : side}
        align={media ? 'center' : align}
        collisionPadding={12}
        data-testid="chat-preview"
        className={cn(
          'max-h-(--available-height) max-w-(--available-width) overflow-y-auto',
          media ? 'w-96 p-2' : 'w-72 p-3',
          className,
        )}
      >
        {children}
      </HoverCardContent>
    </HoverCard>
  );
}

/** Where a link goes, said before the reader goes there. */
export function SourcePreviewCard({ href }: { href: string }) {
  const tUi = useTranslations('common');
  const source = describeSource(href);
  if (!source) {
    return <p className="break-all text-muted-foreground text-xs">{href}</p>;
  }
  const SecurityIcon = source.secure ? Lock : LockOpen;
  return (
    <div className="flex flex-col gap-1" data-testid="chat-preview-source">
      <p className="font-medium text-[11px] text-muted-foreground uppercase tracking-wide">
        {tUi('m_6da13addb0')}
      </p>
      <p className="flex min-w-0 items-center gap-1.5 font-medium text-sm text-foreground">
        <SecurityIcon
          className={cn(
            'size-3.5 shrink-0',
            source.secure ? 'text-muted-foreground' : 'text-destructive',
          )}
          aria-hidden="true"
        />
        <span className="truncate">{source.host}</span>
      </p>
      {source.rest ? (
        <p className="line-clamp-3 break-all text-muted-foreground text-xs">{source.rest}</p>
      ) : null}
      <p className="text-muted-foreground text-xs">{tUi('m_6447282c66', { v0: source.host })}</p>
    </div>
  );
}

/** A document a turn carried: its name, its format and how long it is kept. */
export function DocumentPreviewCard({
  name,
  mediaType,
  status,
  excerpt,
}: {
  name: string;
  mediaType?: string | null;
  status?: string | null;
  /** Pasted text travels inline: its opening lines are the preview. */
  excerpt?: string | null;
}) {
  const format = documentFormatLabel(mediaType, name);
  return (
    <div className="flex items-start gap-2.5" data-testid="chat-preview-document">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <FileText className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="break-words font-medium text-sm text-foreground">{name}</p>
        <p className="text-muted-foreground text-xs">
          {[format, status].filter(Boolean).join(' · ')}
        </p>
        {excerpt?.trim() ? (
          <p className="line-clamp-6 whitespace-pre-wrap pt-1 text-foreground/80 text-xs">
            {excerpt.trim().slice(0, 600)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
