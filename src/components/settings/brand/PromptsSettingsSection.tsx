'use client';

// The prompt browser for Settings → Skills, the one place prompts are authored.
// The composer only *applies* a prompt (picking one types its text into the box) and
// deep-links here to manage them, exactly as skills do.

import { useTranslations } from 'next-intl';
import { PromptList } from '@/components/prompts/PromptList';
import { Skeleton } from '@/components/ui/skeleton';
import { archiveBrandPrompt, useBrandPrompts } from '@/lib/organic/prompts-api';
import { trackSettingsChange } from '@/lib/settings/telemetry';
import { LibraryLoadFailed } from './LibraryLoadFailed';

type PromptsSettingsSectionProps = { brandId: string; canEdit: boolean };

export function PromptsSettingsSection({ brandId, canEdit }: PromptsSettingsSectionProps) {
  const tUi = useTranslations('settings');
  const { prompts, isLoading, isError, refresh } = useBrandPrompts(brandId);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <span className="sr-only">{tUi('m_415af8d5e4')}</span>
        <Skeleton className="h-8 w-full bg-muted/70" />
        <Skeleton className="h-16 w-full bg-muted/70" />
      </div>
    );
  }
  if (isError && prompts.length === 0) {
    return <LibraryLoadFailed message={tUi('promptsLoadFailed')} onRetry={() => void refresh()} />;
  }
  return (
    <PromptList
      brandId={brandId}
      canEdit={canEdit}
      prompts={prompts}
      onChangedAction={() => {
        trackSettingsChange('prompt_saved');
        void refresh();
      }}
      onArchiveAction={async (prompt) => {
        await archiveBrandPrompt(prompt.id);
        trackSettingsChange('prompt_archived');
        await refresh();
      }}
    />
  );
}