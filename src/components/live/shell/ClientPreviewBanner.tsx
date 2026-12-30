'use client';

// «Ver como cliente» is on (src/lib/live/clientView.ts): one banner in the Live frame, on every tab,
// for as long as an owner or admin looks at Live as the brand's client does. It says what the
// client does not see, that a reload ends it, and leaves at once. A client never sees it: the
// client view is simply theirs.

import { useTranslations } from 'next-intl';
import { Eye } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LIVE_TYPE } from '../layout/typeScale';

export function ClientPreviewBanner({
  onExit,
  className,
}: {
  onExit: () => void;
  className?: string;
}) {
  const t = useTranslations('dashboard');
  const title = t('live_client_preview_title');
  return (
    <section
      aria-label={title}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-xl border border-[color-mix(in_srgb,var(--live-chrome-accent)_30%,transparent)] bg-[var(--live-chrome-accent-soft)] p-4 sm:flex-row sm:items-center',
        className,
      )}
      data-testid="live-client-preview"
      role="status"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--live-chrome-accent)] text-[var(--live-chrome-app)]">
        <Eye className="size-4.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn(LIVE_TYPE.module, 'font-semibold text-[var(--live-chrome-ink)]')}>
          {title}
        </p>
        <p className={cn(LIVE_TYPE.text, 'text-[var(--live-chrome-ink-muted)]')}>
          {t('live_client_preview_body')}
        </p>
      </div>
      <Button
        className="shrink-0 max-sm:h-11"
        data-testid="live-client-preview-exit"
        onClick={onExit}
        size="sm"
        variant="outline"
      >
        {t('live_client_preview_exit')}
      </Button>
    </section>
  );
}
