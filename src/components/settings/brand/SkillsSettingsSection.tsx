'use client';

// Settings → Skills, the one place skills are authored. Home for the
// creative-direction skills the AI Studio canvas (visual surface) and the organic
// agent (copy surface) apply. The agent chat only *applies* skills (composer
// picker / @-mention) and deep-links here to manage them.

import { useTranslations } from 'next-intl';
import { SkillList } from '@/components/skills/SkillList';
import { Skeleton } from '@/components/ui/skeleton';
import { archiveBrandSkill, useBrandSkills } from '@/lib/organic/skills';

export function SkillsSettingsSection({ brandId }: { brandId: string }) {
  const tUi = useTranslations('settings');
  const { skills, templates, isLoading, refresh } = useBrandSkills(brandId);

  if (isLoading) {
    return (
      <div className="flex max-w-3xl flex-col gap-3" aria-busy>
        <span className="sr-only">{tUi('m_c1c3862f6b')}</span>
        <Skeleton className="h-8 w-full bg-muted/70" />
        <Skeleton className="h-28 w-full bg-muted/70" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <SkillList
        brandId={brandId}
        skills={skills}
        templates={templates}
        onChangedAction={refresh}
        onArchiveAction={async (skill) => {
          await archiveBrandSkill(skill.id);
          await refresh();
        }}
      />
    </div>
  );
}
