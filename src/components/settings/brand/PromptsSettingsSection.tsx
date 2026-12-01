'use client';

// The prompt browser for Settings → Skills, the one place prompts are authored.
// The composer only *applies* a prompt (picking one types its text into the box) and
// deep-links here to manage them, exactly as skills do.

import { useTranslations } from 'next-intl';
import { PromptList } from '@/components/prompts/PromptList';
import { Skeleton } from '@/components/ui/skeleton';
import { archiveBrandPrompt, useBrandPrompts } from '@/lib/organic/prompts-api';

export function PromptsSettingsSection({ brandId }: { brandId: string }) {
  const tUi = useTranslations('settings');
  const { prompts, isLoading, refresh } = useBrandPrompts(brandId);

  if (isLoading) {
    return (
      <div className="flex max-w-3xl flex-col gap-3" aria-busy>
        <span className="sr-only">{tUi('m_415af8d5e4')}</span>
        <Skeleton className="h-8 w-full bg-muted/70" />
        <Skeleton className="h-16 w-full bg-muted/70" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <PromptList
        brandId={brandId}
        prompts={prompts}
        onChangedAction={refresh}
        onArchiveAction={async (prompt) => {
          await archiveBrandPrompt(prompt.id);
          await refresh();
        }}
      />
    </div>
  );
}
