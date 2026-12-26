'use client';

// Settings → Skills, the one place skills are authored. Home for the
// creative-direction skills the AI Studio canvas (visual surface) and the organic
// agent (copy surface) apply. The agent chat only *applies* skills (composer
// picker / @-mention) and deep-links here to manage them.

import { useTranslations } from 'next-intl';
import { SkillList } from '@/components/skills/SkillList';
import { Skeleton } from '@/components/ui/skeleton';
import { archiveBrandSkill, useBrandSkills } from '@/lib/organic/skills';
import { trackSettingsChange } from '@/lib/settings/telemetry';
import { LibraryLoadFailed } from './LibraryLoadFailed';

export function SkillsSettingsSection({ brandId, canEdit }: { brandId: string; canEdit: boolean }) {
  const tUi = useTranslations('settings');
  const { skills, templates, all, isLoading, isError, refresh } = useBrandSkills(brandId);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <span className="sr-only">{tUi('m_c1c3862f6b')}</span>
        <Skeleton className="h-9 w-full bg-muted/70" />
        <div className="grid gap-6 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-10 w-full bg-muted/70" />
            ))}
          </div>
          <Skeleton className="hidden h-48 w-full bg-muted/70 lg:block" />
        </div>
      </div>
    );
  }

  if (isError && all.length === 0) {
    return <LibraryLoadFailed message={tUi('skillsLoadFailed')} onRetry={() => void refresh()} />;
  }

  return (
    <div>
      <SkillList
        brandId={brandId}
        canEdit={canEdit}
        skills={skills}
        templates={templates}
        onChangedAction={() => {
          trackSettingsChange('skill_saved');
          void refresh();
        }}
        onArchiveAction={async (skill) => {
          await archiveBrandSkill(skill.id);
          trackSettingsChange('skill_archived');
          await refresh();
        }}
      />
    </div>
  );
}