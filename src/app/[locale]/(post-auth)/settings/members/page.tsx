import { getTranslations } from 'next-intl/server';
import { BrandMembersSection } from '@/components/settings/BrandMembersSection';
import { BrandInvitesSection } from '@/components/settings/brand/BrandInvitesSection';
import { InviteMemberForm } from '@/components/settings/brand/InviteMemberForm';
import { LazyProjectsSettingsSection } from '@/components/settings/lazySections';
import { RoleCapabilityLegend } from '@/components/settings/RoleCapabilityLegend';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { fetchBrandInviteLedger } from '@/lib/brands/members';
import { createBrandProfileRepository } from '@/lib/repositories/brandProfile';

export const generateMetadata = () => sectionMetadata('members');

export default function MembersSettingsPage() {
  return withBrand('members', async ({ brand, access }) => {
    const [t, members, invites] = await Promise.all([
      getTranslations('settings'),
      createBrandProfileRepository().fetchMembers(brand.id),
      fetchBrandInviteLedger(brand.id),
    ]);
    const readOnly = access.canEditBrand ? null : t('readOnlyAdmins');

    return (
      <SettingsPage section="members">
        <SettingsSection
          title={t('m_1cb449c112')}
          description={t('membersCardDescription')}
          readOnly={readOnly}
        >
          {access.canEditBrand ? <InviteMemberForm /> : null}
          <BrandMembersSection brandId={brand.id} members={members} canEdit={access.canEditBrand} />
          <RoleCapabilityLegend />
        </SettingsSection>
        <SettingsSection
          title={t('m_9b69a35ab5')}
          description={t('invitationsCardDescription')}
          readOnly={readOnly}
        >
          <BrandInvitesSection invites={invites} canEdit={access.canEditBrand} />
        </SettingsSection>
        <SettingsSection id="projects" title={t('m_53e890d5f0')} description={t('m_62af1136e7')}>
          <LazyProjectsSettingsSection brandId={brand.id} canEdit={access.canEditLibraries} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}