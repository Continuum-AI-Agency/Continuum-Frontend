'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import { HoverBody, type MentionAnalyticsContext } from './mention-suggestion-hover';
import { mentionTone } from './recognizeMentions';

/**
 * Pulls up the data behind what the reader tagged, before they send: one tab per tagged item,
 * the newest open. The body is the picker's own hover card, so a tag shows exactly what the
 * picker showed, from the same already-loaded figures.
 */
export function TaggedDataPreview({
  items,
  analytics,
}: {
  items: AgentMentionSuggestion[];
  analytics?: MentionAnalyticsContext | null;
}) {
  const uiText = useTranslations('common');
  const [activeKey, setActiveKey] = React.useState<string | null>(null);
  const [hidden, setHidden] = React.useState(false);
  const newestKey = items.at(-1)?.key ?? null;

  React.useEffect(() => {
    setActiveKey(newestKey);
    setHidden(false);
  }, [newestKey]);

  const active = items.find((item) => item.key === activeKey) ?? items.at(-1);
  if (!active || hidden) return null;

  return (
    <section
      aria-label={active.label}
      className="rounded-xl border border-border/70 bg-card/80 p-2.5 backdrop-blur-sm"
    >
      <div className="flex items-center gap-1">
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {items.map((item) => (
            <Button
              key={item.key}
              type="button"
              size="xs"
              variant={item.key === active.key ? 'secondary' : 'ghost'}
              aria-pressed={item.key === active.key}
              onClick={() => setActiveKey(item.key)}
              className="max-w-48 shrink-0"
            >
              <span
                aria-hidden
                className="mention-tone-dot"
                data-mention-tone={mentionTone(item.type, item.reference?.metadata) ?? undefined}
              />
              <span className="truncate">{item.label}</span>
            </Button>
          ))}
        </div>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={uiText('close')}
          onClick={() => setHidden(true)}
        >
          <X />
        </Button>
      </div>
      <div className="mt-2 max-h-64 overflow-y-auto px-0.5">
        <HoverBody suggestion={active} analytics={analytics} open />
      </div>
    </section>
  );
}
