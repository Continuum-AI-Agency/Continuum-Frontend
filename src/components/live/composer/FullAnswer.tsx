'use client';

// Jaina's whole answer inside Live (stage 9, owner 2026-12-11): the chat shows a line or two when
// the answer placed modules; the rest unfolds in the chat itself ("See the full answer") or opens in
// a panel beside the canvas ("Open beside"), never in another browser tab. The panel lists the
// modules the answer placed, each one a click away on the canvas.

import type { LiveModule } from '@continuum/contracts';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useChatCopy } from './copy';

export function FullAnswerSheet({
  open,
  onOpenChange,
  question,
  text,
  modules,
  onShowModule,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  question: string;
  text: string;
  modules: readonly Pick<LiveModule, 'id' | 'title'>[];
  onShowModule: (moduleId: string) => void;
}) {
  const copy = useChatCopy();
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-xl"
        data-testid="live-chat-full-answer"
        side="right"
      >
        <SheetHeader className="gap-1">
          <SheetTitle>{copy.besideTitle}</SheetTitle>
          {question ? <p className="text-muted-foreground text-sm">{question}</p> : null}
        </SheetHeader>
        <div className="px-4 text-foreground text-sm leading-relaxed">
          <SafeMarkdown content={text} mode="static" variant="answer" />
        </div>
        {modules.length > 0 ? (
          <section className="mx-4 flex flex-col gap-1.5 border-t pt-3">
            <p className="text-muted-foreground text-xs">{copy.jainaReceiptModules}</p>
            <ul className="flex flex-col gap-1">
              {modules.map((module) => (
                <li key={module.id}>
                  <button
                    className="w-full truncate rounded-md px-2 py-1 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      onOpenChange(false);
                      onShowModule(module.id);
                    }}
                    type="button"
                  >
                    {module.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
