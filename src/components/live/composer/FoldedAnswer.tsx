'use client';

// A Jaina answer the Live chat folds to its summary because it placed modules (owner pick 1A,
// 2026-12-28): right under the summary and above the actions, one wide soft-violet button says
// what is behind it ("Ver respuesta completa · 3 partes · 40 s"), with "Abrir al lado" as an icon
// at its right. Tapping it unfolds the whole answer in place: the prose grows for 320 ms
// (--live-motion-glide) while its parts rise in one after another, and the button, now "Ver
// menos", rides down with the text. While the long text is read it stays stuck to the foot of the
// chat, until the reader scrolls back above the answer. Under reduced motion it just opens.

import { useReducedMotion } from 'motion/react';
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ChevronDown, ChevronUp, List, PanelRight } from '@/components/icons';
import { cn } from '@/lib/utils';
import { LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from '../motion/tokens';
import { ChatAnswer } from './ChatAnswer';
import { measureFold } from './answerFold';
import { useChatCopy } from './copy';
import '../tokens.generated.css';

const ms = (seconds: number) => Math.round(seconds * 1000);
const bezier = (points: readonly number[]) => `cubic-bezier(${points.join(',')})`;

/** The parts rise one after another, from just after the prose starts to grow. */
const PART_DELAY_MS = 90;
const PART_STEP_MS = 70;
const PART_MAX_STEPS = 8;

/** The blocks the markdown body draws (paragraphs, headings, lists, tables), past its wrappers. */
function bodyBlocks(box: HTMLElement): Element[] {
  let node: Element | null = box.querySelector('[data-chat-body]');
  while (node && node.children.length === 1 && node.firstElementChild?.tagName === 'DIV') {
    node = node.firstElementChild;
  }
  return node ? [...node.children] : [];
}

/** The nearest ancestor that scrolls (the chat's list): the page itself must never move. */
function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
}

/** Folded back, the summary comes into view when the reader had scrolled past its top. */
function revealTop(box: HTMLElement, smooth: boolean) {
  const scroller = scrollerOf(box);
  if (!scroller) return;
  const above = scroller.getBoundingClientRect().top - box.getBoundingClientRect().top;
  if (above <= 0) return;
  const top = Math.max(0, scroller.scrollTop - above - 12);
  if (typeof scroller.scrollTo === 'function') {
    scroller.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  } else {
    scroller.scrollTop = top;
  }
}

/** Open or folded, and the motion between the two. */
function useFold(initiallyOpen: boolean) {
  const [open, setOpen] = useState(initiallyOpen);
  const proseRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const pending = useRef<{ from: number; opening: boolean } | null>(null);
  const running = useRef<Animation[]>([]);

  const release = useCallback(() => {
    for (const animation of running.current) animation.cancel();
    running.current = [];
    const box = proseRef.current;
    if (box) {
      box.style.height = '';
      box.style.overflow = '';
    }
  }, []);

  const toggle = useCallback(() => {
    release();
    const box = proseRef.current;
    const opening = !open;
    if (box && !reduce && typeof box.animate === 'function') {
      // Held at its height for the frame the new text lands in; the growth starts from there.
      const from = box.getBoundingClientRect().height;
      box.style.height = `${from}px`;
      box.style.overflow = 'hidden';
      pending.current = { from, opening };
    } else {
      pending.current = null;
      if (box && !opening) revealTop(box, false);
    }
    setOpen(opening);
  }, [open, reduce, release]);

  useEffect(() => {
    const step = pending.current;
    const box = proseRef.current;
    if (!step || !box) return;
    pending.current = null;
    let frame = 0;
    let started = false;
    // Two frames: the markdown of the new text has drawn by then.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        started = true;
        const to = box.scrollHeight;
        const grow = box.animate([{ height: `${step.from}px` }, { height: `${to}px` }], {
          duration: ms(LIVE_DURATION.glide),
          easing: bezier(LIVE_EASE.glide),
        });
        grow.onfinish = () => {
          box.style.height = '';
          box.style.overflow = '';
        };
        const rises = step.opening
          ? bodyBlocks(box)
              .slice(1)
              .map((block, index) =>
                block.animate(
                  [
                    { opacity: 0, transform: `translateY(${LIVE_ENTER_RISE / 2}px)` },
                    { opacity: 1, transform: 'none' },
                  ],
                  {
                    duration: ms(LIVE_DURATION.enter),
                    delay: PART_DELAY_MS + Math.min(index, PART_MAX_STEPS) * PART_STEP_MS,
                    easing: bezier(LIVE_EASE.enter),
                    fill: 'backwards',
                  },
                ),
              )
          : [];
        running.current = [grow, ...rises];
        if (!step.opening) revealTop(box, true);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (!started) {
        box.style.height = '';
        box.style.overflow = '';
      }
    };
  }, [open]);

  useEffect(() => release, [release]);

  return { open, toggle, proseRef };
}

type FoldedAnswerProps = Omit<
  ComponentProps<typeof ChatAnswer>,
  'fold' | 'proseRef' | 'mode' | 'text'
> & {
  /** The whole answer's prose (its lifted lines taken out). */
  text: string;
  /** What the chat shows folded: its first sentence or two (shortAnswer). */
  summary: string;
  /** Opens the whole answer in the panel beside the canvas. */
  onBeside: () => void;
  /** Drawn open from the start (the Live gallery's open state). */
  defaultOpen?: boolean;
};

export function FoldedAnswer({
  text,
  summary,
  onBeside,
  defaultOpen = false,
  ...answer
}: FoldedAnswerProps) {
  const copy = useChatCopy();
  const { open, toggle, proseRef } = useFold(defaultOpen);
  const measure = useMemo(() => measureFold(text, summary), [text, summary]);
  const fold = (
    <div
      className={cn('z-10 flex items-stretch gap-2', open && 'sticky bottom-2')}
      data-chat-fold={open ? 'open' : 'folded'}
      data-testid="live-chat-fold"
    >
      <button
        aria-expanded={open}
        className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-[color-mix(in_oklab,var(--live-chrome-accent)_26%,transparent)] px-3 py-1.5 text-left text-[13px] text-[var(--live-chrome-accent-ink)] outline-none transition-colors [background:linear-gradient(var(--live-chrome-accent-soft),var(--live-chrome-accent-soft)),var(--live-canvas)] hover:[background:linear-gradient(color-mix(in_oklab,var(--live-chrome-accent)_16%,transparent),color-mix(in_oklab,var(--live-chrome-accent)_16%,transparent)),var(--live-canvas)] focus-visible:ring-2 focus-visible:ring-[var(--live-chrome-accent)] [&_svg]:size-4 [&_svg]:shrink-0"
        data-testid="live-chat-unfold"
        onClick={toggle}
        type="button"
      >
        {open ? <ChevronUp aria-hidden="true" /> : <List aria-hidden="true" />}
        <span className="truncate font-medium">{open ? copy.shortAnswer : copy.fullAnswer}</span>
        <span className="ml-auto shrink-0 text-xs tabular-nums" data-chat-fold-meta="">
          {open ? copy.shortAnswerMeta : copy.fullAnswerMeta(measure.parts, measure.seconds)}
        </span>
        {open ? null : <ChevronDown aria-hidden="true" />}
      </button>
      <button
        aria-label={copy.openBeside}
        className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--live-chrome-accent)] [&_svg]:size-4"
        data-testid="live-chat-open-beside"
        onClick={onBeside}
        title={copy.openBeside}
        type="button"
      >
        <PanelRight aria-hidden="true" />
      </button>
    </div>
  );
  return <ChatAnswer {...answer} fold={fold} proseRef={proseRef} text={open ? text : summary} />;
}
