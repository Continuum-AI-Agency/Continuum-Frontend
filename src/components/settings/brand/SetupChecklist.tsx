import { getTranslations } from 'next-intl/server';
import { Check } from '@/components/icons';
import type { SetupProgress } from '@/lib/settings/context.server';

/** How far the brand is through the steps that unlock its data: connect, assign, brand book. */
export async function SetupChecklist({ progress }: { progress: SetupProgress }) {
  const t = await getTranslations('settings');
  const percent = progress.total ? Math.round((progress.completed / progress.total) * 100) : 0;
  return (
    <div className="rounded-lg border border-border/70 bg-card p-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        <p className="font-medium text-foreground">
          {progress.complete
            ? t('setupDone')
            : t('setupProgress', { done: progress.completed, total: progress.total })}
        </p>
        {progress.complete ? <Check className="size-4 text-[color:var(--success)]" /> : null}
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.completed}
        aria-label={t('sectionSetup')}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
