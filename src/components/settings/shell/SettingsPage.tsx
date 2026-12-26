import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { getSettingsContext, type SettingsContext } from '@/lib/settings/context.server';
import { SettingsPageHeader } from './SettingsPageHeader';
import { getSection, type SectionKey, settingsHref } from './sections';

export async function sectionMetadata(section: SectionKey): Promise<Metadata> {
  const t = await getTranslations('settings');
  return { title: t('metadataSectionTitle', { section: t(getSection(section).labelKey) }) };
}

/** A section page: its h1 and one-line description, then its cards. */
export async function SettingsPage({
  section,
  action,
  children,
}: {
  section: SectionKey;
  action?: ReactNode;
  children: ReactNode;
}) {
  const t = await getTranslations('settings');
  const def = getSection(section);
  return (
    <div className="space-y-[var(--page-section-gap)]">
      <SettingsPageHeader
        title={t(def.labelKey)}
        description={t(def.descriptionKey)}
        action={action}
      />
      {children}
    </div>
  );
}

type BrandSettingsContext = SettingsContext & { brand: NonNullable<SettingsContext['brand']> };

/**
 * Brand sections need an active brand. Without one the section says so and points to Brands,
 * instead of every brand page repeating the check.
 */
export async function withBrand(
  section: SectionKey,
  render: (context: BrandSettingsContext) => Promise<ReactNode> | ReactNode,
): Promise<ReactNode> {
  const context = await getSettingsContext();
  if (!context.brand) {
    const t = await getTranslations('settings');
    return (
      <SettingsPage section={section}>
        <div className="rounded-lg border border-dashed border-border/70 p-6 text-sm text-muted-foreground">
          <p>{t('m_2811a1ee09')}</p>
          <Link
            href={settingsHref('brands')}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'mt-3' })}
          >
            {t('sectionBrands')}
          </Link>
        </div>
      </SettingsPage>
    );
  }
  return render(context as BrandSettingsContext);
}
