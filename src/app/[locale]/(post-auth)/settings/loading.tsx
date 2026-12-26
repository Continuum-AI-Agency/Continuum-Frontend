import { SettingsSectionSkeleton } from '@/components/settings/shell/SettingsSkeletons';

// Shows inside the settings layout while a section's page loads, so the nav never blanks.
export default function SettingsSectionLoading() {
  return <SettingsSectionSkeleton />;
}
