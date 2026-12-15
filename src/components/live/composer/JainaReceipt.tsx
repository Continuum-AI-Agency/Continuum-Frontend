'use client';

// A Jaina turn in the Live chat, after it answers, under a line or two of the answer: how many
// modules it built and updated, a chip per module (marked new or updated) that takes you to it —
// it also wears the canvas's purple border while it is the latest turn's —, what it did to the
// canvas itself and what it could not, one Undo for the whole turn, and a link to the full answer
// in Jaina's own chat.
// While the turn runs, one quiet line says the canvas is being built — never the streamed text.
// "Guardado en …" (demo 2026-12-14: "it's hard to understand where answers land") names the
// canvas the modules landed on — Now's "Tus preguntas" for a person's own question, or the saved
// board — and opens it with the first module ringed.

import type { LiveCanvasAction, LiveCanvasReceipt, LiveModule } from '@continuum/contracts';
import { ArrowUpRight, LayoutGrid, MapPin, Sparkles, Undo2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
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

/** What Jaina did to the canvas itself, one line per kind, and what it could not do and why. */
function CanvasChanges({
  changes,
  chips,
}: {
  changes: LiveCanvasReceipt;
  /** Modules the receipt already shows as chips ("updated"): their re-read is not said twice. */
  chips: ReadonlySet<string>;
}) {
  const copy = useChatCopy();
  const locale = useChatLocale();
  const did = new Map<LiveCanvasAction, string[]>();
  for (const { action, moduleId, title } of changes.changed) {
    if ((action === 'change' || action === 'refresh') && chips.has(moduleId)) continue;
    did.set(action, [...(did.get(action) ?? []), title]);
  }
  const refused = new Set(
    changes.refused.map((item) =>
      copy.canvasRefused[item.why](
        item.title ? `“${item.title}”` : locale === 'es' ? 'Ese módulo' : 'That module',
      ),
    ),
  );
  if (did.size === 0 && refused.size === 0) return null;
  return (
    <ul className="flex flex-col gap-0.5 text-[12.5px]" data-testid="live-chat-canvas-changes">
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
  'inline-flex items-center gap-1 self-start font-medium text-primary text-xs hover:underline focus-visible:outline-2 focus-visible:outline-primary';

export function JainaReceipt({
  modules,
  fresh,
  href,
  onOpenFull,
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
  /** The full answer in Jaina's own chat; only a fallback when the chat cannot show it itself. */
  href: string;
  /** Shows the whole answer inside Live (the panel beside the canvas). */
  onOpenFull?: () => void;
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
  const headline = undone
    ? copy.turnUndone
    : modules.length > 0
      ? copy.jainaReceipt(placed, modules.length - placed)
      : changed
        ? copy.jainaChangedCanvas
        : copy.jainaReceiptNone;
  return (
    <div
      className="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5"
      data-modules={modules.length}
      data-testid="live-chat-jaina-receipt"
      data-undone={undone ? 'true' : 'false'}
    >
      <p className="flex items-center gap-1.5 font-medium text-[13px] text-foreground">
        <Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
        {headline}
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
      {savedIn && modules.length > 0 && !undone ? (
        <p
          className="flex min-w-0 items-center gap-1 text-[12.5px] text-muted-foreground"
          data-testid="live-chat-saved-in"
        >
          <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="shrink-0">{savedIn.label}</span>
          {savedIn.onOpen ? (
            <button
              className="min-w-0 truncate font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
              data-testid="live-chat-saved-in-open"
              onClick={savedIn.onOpen}
              type="button"
            >
              {savedIn.name}
            </button>
          ) : (
            <span className="min-w-0 truncate font-medium text-foreground">{savedIn.name}</span>
          )}
        </p>
      ) : null}
      {changes && !undone ? (
        <CanvasChanges changes={changes} chips={new Set(modules.map((module) => module.id))} />
      ) : null}
      {modules.length > 0 ? (
        <ul aria-label={copy.jainaReceiptModules} className="flex flex-wrap gap-1.5">
          {modules.map((module) => (
            <li key={module.id}>
              <button
                className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs hover:border-primary/60 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                data-fresh={fresh.has(module.id) ? 'true' : 'false'}
                data-module-id={module.id}
                data-testid="live-chat-module-chip"
                onClick={() => onShowModule(module.id)}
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
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {onOpenFull ? (
          <button
            className={ACTION}
            data-testid="live-chat-open-jaina"
            onClick={onOpenFull}
            type="button"
          >
            {copy.openJainaAnswer}
          </button>
        ) : (
          <Link
            className={ACTION}
            data-testid="live-chat-open-jaina"
            href={href}
            rel="noopener noreferrer"
            target="_blank"
          >
            {copy.openJainaAnswer}
            <ArrowUpRight aria-hidden="true" className="size-3" />
          </Link>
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
      </div>
    </div>
  );
}
