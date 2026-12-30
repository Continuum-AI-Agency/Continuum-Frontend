import { useTranslations } from 'next-intl';
import { X } from '@/components/icons';
import type { QueuedMessage } from '@/lib/organic/messageQueue';

/** What goes out when the running turn ends, each one still revocable. */
export function QueuedMessages({
  messages,
  onRemove,
  onRetry,
}: {
  messages: QueuedMessage[];
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}) {
  const uiText = useTranslations('organic');
  if (messages.length === 0) return null;
  return (
    <ul className="mb-2 flex flex-col gap-1">
      {messages.map(({ id, text, held }) => (
        <li
          key={id}
          className="flex min-w-0 items-center gap-2 rounded-md border border-border/60 bg-muted/40 py-1 pr-1 pl-3 text-xs text-muted-foreground"
        >
          <span className="min-w-0 flex-1 truncate">
            {uiText(held ? 'queuedMessageHeld' : 'queuedMessage', { text })}
          </span>
          {held ? (
            <button
              type="button"
              onClick={() => onRetry(id)}
              className="shrink-0 rounded-md px-2 py-1 font-medium text-foreground hover:bg-muted"
            >
              {uiText('queuedMessageRetry')}
            </button>
          ) : null}
          <button
            type="button"
            aria-label={uiText('queuedMessageRemove')}
            title={uiText('queuedMessageRemove')}
            onClick={() => onRemove(id)}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
