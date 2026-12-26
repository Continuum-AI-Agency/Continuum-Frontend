'use client';

// A Jaina turn in the Live chat, after it answers: one line ABOVE the conclusion saying how many
// modules it built and updated and where they landed (the canvas name opens it on the first one),
// with one Undo for the whole turn (owner's format, 2026-12-16: "recibo en una línea y
// conclusión"). What it did to the canvas itself and what it could not follows as a list when the
// change is simple, and as before/after chips when it touched more than a few modules.
// While the turn runs, one quiet line says the canvas is being built — never the streamed text.
// "Guardado en …" (demo 2026-12-14: "it's hard to understand where answers land") names the
// canvas the modules landed on — Now's "Tus preguntas" for a person's own question, or the saved
// board — and opens it with the first module ringed.

import type { LiveCanvasAction, LiveCanvasReceipt, LiveModule } from '@continuum/contracts';
import { LayoutGrid, Lock, Sparkles, Undo2 } from '@/components/icons';
import { scrollIntoScroller } from '@/lib/live/scrollInto';
import { cn } from '@/lib/utils';
import { type ChatLocale, useChatCopy, useChatLocale } from './copy';

const FLASH_MS = 1200;
/** How long a chip waits for its module when another canvas has to open first. */
const WAIT_FOR_CANVAS_MS = 4_000;
const PHONE = '(max-width: 767px)';

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const onPhone = () =>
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
  // Only the canvas scrolls: scrollIntoView also moved Live's clipped frame (lib/live/scrollInto).
  scrollIntoScroller(node, { block: 'center', smooth: !reducedMotion() });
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

/** Flashes a module as soon as it is on screen: at once, or once its canvas has loaded. */
export function flashModuleWhenThere(
  moduleId: string,
  delayMs = 0,
  waitMs = WAIT_FOR_CANVAS_MS,
): void {
  const until = Date.now() + delayMs + waitMs;
  const attempt = () => {
    if (flashModule(moduleId) || Date.now() > until) return;
    window.setTimeout(attempt, 150);
  };
  window.setTimeout(attempt, delayMs);
}

/** "Gasto diario, Embudo y 3 más": the first titles, then how many more. */
function titlesText(titles: readonly string[], locale: ChatLocale): string {
  const named = titles.slice(0, 3).map((title) => `“${title}”`);
  const more = titles.length - named.length;
  if (more > 0) named.push(locale === 'es' ? `${more} más` : `${more} more`);
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(named);
}

/** Past this many changed or refused modules, the changes read as before/after chips. */
const CHIPS_AFTER = 3;

/** What Jaina did to the canvas itself, and what it could not do and why. */
export function CanvasChanges({
  changes,
  chips,
}: {
  changes: LiveCanvasReceipt;
  /** Modules the receipt already counts ("updated"): their re-read is not said twice. */
  chips: ReadonlySet<string>;
}) {
  const copy = useChatCopy();
  const locale = useChatLocale();
  const shown = changes.changed.filter(
    ({ action, moduleId }) =>
      !((action === 'change' || action === 'refresh') && chips.has(moduleId)),
  );
  if (shown.length === 0 && changes.refused.length === 0) return null;
  if (shown.length + changes.refused.length > CHIPS_AFTER) {
    return (
      <ul
        className="flex flex-wrap gap-1.5"
        data-mode="chips"
        data-testid="live-chat-canvas-changes"
      >
        {shown.map(({ action, moduleId, title }) => (
          <li
            className={cn(
              'rounded-md border px-1.5 py-px text-[12px]',
              action === 'remove'
                ? 'border-border border-dashed text-muted-foreground line-through'
                : 'border-primary/50 text-primary',
            )}
            data-action={action}
            key={`${action}:${moduleId}`}
          >
            {title}
          </li>
        ))}
        {changes.refused.map((item, index) => (
          <li
            className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-px text-[12px] text-muted-foreground"
            data-testid="live-chat-canvas-refused"
            // biome-ignore lint/suspicious/noArrayIndexKey: refusals of one turn, in order
            key={`refused:${index}`}
            title={copy.canvasRefused[item.why](
              item.title ? `“${item.title}”` : locale === 'es' ? 'Ese módulo' : 'That module',
            )}
          >
            <Lock aria-hidden="true" className="size-3" />
            {item.title ?? copy.aModule}
          </li>
        ))}
      </ul>
    );
  }
  const did = new Map<LiveCanvasAction, string[]>();
  for (const { action, title } of shown) did.set(action, [...(did.get(action) ?? []), title]);
  const refused = new Set(
    changes.refused.map((item) =>
      copy.canvasRefused[item.why](
        item.title ? `“${item.title}”` : locale === 'es' ? 'Ese módulo' : 'That module',
      ),
    ),
  );
  return (
    <ul
      className="flex flex-col gap-0.5 text-[12.5px]"
      data-mode="list"
      data-testid="live-chat-canvas-changes"
    >
      {[...did].map(([action, titles]) => (
        <li className="text-foreground" data-action={action} key={action}>
          {copy.canvasDid[action](titlesText(titles, locale))}
        </li>
      ))}
      {[...refused].map((line) => (
        <li className="text-muted-foreground" data-testid="live-chat-canvas-refused" key={line}>
          {line}
        </li>
      ))}
    </ul>
  );
}

const ACTION =
  'inline-flex items-center gap-1 font-medium text-primary text-xs hover:underline focus-visible:outline-2 focus-visible:outline-primary';

export function JainaReceipt({
  modules,
  fresh,
  changes,
  undone,
  onShowModule,
  onGoToNow,
  onUndo,
  savedIn,
}: {
  /** Where the modules landed, and a way to open that canvas on the first of them. */
  savedIn?: { label: string; name: string; onOpen?: () => void };
  /** The modules this turn placed or updated, in canvas order. */
  modules: readonly Pick<LiveModule, 'id' | 'title'>[];
  /** Which of them the turn placed (the rest it updated). */
  fresh: ReadonlySet<string>;
  /** What the turn changed on the canvas itself, when it did. */
  changes?: LiveCanvasReceipt;
  undone: boolean;
  onShowModule: (moduleId: string) => void;
  /** Set when the canvas on screen was locked and the answer went to Now. */
  onGoToNow?: () => void;
  /** Takes back everything the turn did; absent when there is nothing to take back. */
  onUndo?: () => void;
}) {
  const copy = useChatCopy();
  const placed = modules.filter((module) => fresh.has(module.id)).length;
  const changed = (changes?.changed.length ?? 0) > 0;
  const first = modules[0];
  const headline = undone
    ? copy.turnUndone
    : modules.length > 0
      ? copy.jainaReceipt(placed, modules.length - placed)
      : changed
        ? copy.jainaChangedCanvas
        : copy.jainaReceiptNone;
  // Where it landed: the saved board by name, or the first module on the canvas in view.
  const open = savedIn?.onOpen ?? (first ? () => onShowModule(first.id) : undefined);
  return (
    <div
      className="flex flex-col gap-1.5"
      data-modules={modules.length}
      data-testid="live-chat-jaina-receipt"
      data-undone={undone ? 'true' : 'false'}
    >
      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] text-muted-foreground">
        <Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
        {open && modules.length > 0 && !undone ? (
          <button
            className="min-w-0 text-left text-foreground hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            data-module-id={first?.id}
            data-testid="live-chat-receipt-open"
            onClick={open}
            type="button"
          >
            {headline}
            {savedIn ? (
              <span className="text-muted-foreground" data-testid="live-chat-saved-in">
                {' · '}
                {savedIn.label} <span className="font-medium text-primary">{savedIn.name}</span>
              </span>
            ) : null}
          </button>
        ) : (
          <span className="text-foreground">{headline}</span>
        )}
        {onUndo ? (
          <button
            className={ACTION}
            data-testid="live-chat-turn-undo"
            onClick={onUndo}
            type="button"
          >
            <Undo2 aria-hidden="true" className="size-3" />
            {copy.turnUndo}
          </button>
        ) : null}
      </p>
      {onGoToNow && !undone ? (
        <p className="text-[12.5px] text-muted-foreground" data-testid="live-chat-on-now">
          {copy.landedOnNow}{' '}
          <button
            className="font-medium text-primary hover:underline"
            onClick={onGoToNow}
            type="button"
          >
            {copy.goToNow}
          </button>
        </p>
      ) : null}
      {changes && !undone ? (
        <CanvasChanges changes={changes} chips={new Set(modules.map((module) => module.id))} />
      ) : null}
    </div>
  );
}
