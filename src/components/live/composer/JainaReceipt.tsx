'use client';

// A Jaina turn in the Live chat, after it answers. Its answer is what shaped the canvas, so the
// chat does not print it: one line says how many modules it built and updated there, a chip per
// module (marked new or updated) takes you to that module — which also wears the canvas's purple
// border while it is the latest turn's — and a link opens the full answer in Jaina's own chat.
// While the turn runs, one quiet line says the canvas is being built — never the streamed text.

import type { LiveModule } from '@continuum/contracts';
import { ArrowUpRight, LayoutGrid, Sparkles } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { useChatCopy } from './copy';

const FLASH_MS = 1200;
const PHONE = '(max-width: 767px)';

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const onPhone = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(PHONE).matches;

function moduleNode(moduleId: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const id = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(moduleId) : moduleId;
  return (
    document.querySelector<HTMLElement>(`[data-testid="live-module"][data-module-id="${id}"]`) ??
    document.querySelector<HTMLElement>(`[data-module-id="${id}"]`)
  );
}

/** Brings a module into view and rings it for a moment, so the eye lands on it. */
export function flashModule(moduleId: string): boolean {
  const node = moduleNode(moduleId);
  if (!node) return false;
  node.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  const before = { boxShadow: node.style.boxShadow, transition: node.style.transition };
  node.setAttribute('data-live-flash', '');
  node.style.transition = 'box-shadow 300ms ease';
  node.style.boxShadow =
    '0 0 0 3px var(--primary), 0 0 0 8px color-mix(in srgb, var(--primary) 22%, transparent)';
  window.setTimeout(() => {
    node.removeAttribute('data-live-flash');
    node.style.boxShadow = before.boxShadow;
    node.style.transition = before.transition;
  }, FLASH_MS);
  return true;
}

export function JainaBuilding() {
  const copy = useChatCopy();
  return (
    <p
      className="flex animate-pulse items-center gap-1.5 text-muted-foreground text-xs"
      data-testid="live-chat-building"
    >
      <LayoutGrid aria-hidden="true" className="size-3.5 text-primary" />
      {copy.jainaBuilding}
    </p>
  );
}

export function JainaReceipt({
  modules,
  fresh,
  href,
  onLeaveChat,
}: {
  /** The modules this turn placed or updated, in canvas order. */
  modules: readonly Pick<LiveModule, 'id' | 'title'>[];
  /** Which of them the turn placed (the rest it updated). */
  fresh: ReadonlySet<string>;
  /** The full answer in Jaina's own chat. */
  href: string;
  /** On a phone the drawer covers the canvas: close it before showing the module. */
  onLeaveChat?: () => void;
}) {
  const copy = useChatCopy();
  const placed = modules.filter((module) => fresh.has(module.id)).length;
  return (
    <div
      className="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5"
      data-testid="live-chat-jaina-receipt"
      data-modules={modules.length}
    >
      <p className="flex items-center gap-1.5 font-medium text-[13px] text-foreground">
        <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
        {modules.length > 0
          ? copy.jainaReceipt(placed, modules.length - placed)
          : copy.jainaReceiptNone}
      </p>
      {modules.length > 0 ? (
        <ul aria-label={copy.jainaReceiptModules} className="flex flex-wrap gap-1.5">
          {modules.map((module) => (
            <li key={module.id}>
              <button
                className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs hover:border-primary/60 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                data-fresh={fresh.has(module.id) ? 'true' : 'false'}
                data-module-id={module.id}
                data-testid="live-chat-module-chip"
                onClick={() => {
                  if (onPhone()) onLeaveChat?.();
                  // After the drawer closes on a phone, the module is where the eye can see it.
                  window.setTimeout(() => flashModule(module.id), onPhone() ? 320 : 0);
                }}
                type="button"
              >
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
                <span className="truncate">{module.title}</span>
                <span className="shrink-0 text-[10.5px] text-muted-foreground">
                  {fresh.has(module.id) ? copy.jainaReceiptNew : copy.jainaReceiptUpdated}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Link
        className="inline-flex items-center gap-1 self-start font-medium text-primary text-xs hover:underline"
        data-testid="live-chat-open-jaina"
        href={href}
        rel="noopener noreferrer"
        target="_blank"
      >
        {copy.openJainaAnswer}
        <ArrowUpRight aria-hidden="true" className="size-3" />
      </Link>
    </div>
  );
}
