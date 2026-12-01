'use client';

// The prompt browser for Settings → Skills, the one place prompts are authored.
// The composer only *applies* a prompt (picking one types its text into the box) and
// deep-links here to manage them, exactly as skills do. The card owns its frame so it can
// step aside entirely while the Backend it talks to has no prompt library.

import { useTranslations } from 'next-intl';
import { PromptList } from '@/components/prompts/PromptList';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { archiveBrandPrompt, useBrandPrompts } from '@/lib/organic/prompts-api';
import { trackSettingsChange } from '@/lib/settings/telemetry';

export function PromptsSettingsSection({
  brandId,
  canEdit,
}: {
  brandId: string;
  canEdit: boolean;
}) {
  const tUi = useTranslations('settings');
  const uiText = useTranslations('common');
  const { prompts, isLoading, isError, isUnavailable, refresh } = useBrandPrompts(brandId);

  if (isUnavailable) return null;

  let body: React.ReactNode;
  if (isLoading) {
    body = (
      <div className="flex flex-col gap-3" aria-busy>
        <span className="sr-only">{tUi('m_415af8d5e4')}</span>
        <Skeleton className="h-8 w-full bg-muted/70" />
        <Skeleton className="h-16 w-full bg-muted/70" />
      </div>
    );
  } else if (isError) {
    body = (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          {tUi('promptsLoadFailed')}
          <Button size="sm" variant="outline" onClick={() => void refresh()}>
            {uiText('retry')}
          </Button>
        </AlertDescription>
      </Alert>
    );
  } else {
    body = (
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

  return (
    <SettingsSection collapsible id="prompts" title={tUi('m_f693e7340a')} description={tUi('m_78aaf9c185')}>
      {body}
    </SettingsSection>
  );
}
