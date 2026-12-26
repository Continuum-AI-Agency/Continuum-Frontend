// The Settings section registry: every section's key, scope, nav icon, label and search keywords.
// The nav, the per-section routes (/settings/<key>), the command palette and the redirect from the
// old ?section= links all read this list, so a section exists in exactly one place.

import {
  Bell,
  Blocks,
  BookOpen,
  BookText,
  Building2,
  CreditCard,
  FolderKanban,
  HardDrive,
  type IconComponent,
  IdCard,
  Library,
  Link2,
  MessageSquare,
  Plug,
  Rocket,
  Sparkles,
  User,
  Users,
} from '@/components/icons';
import type settingsMessages from '../../../../messages/settings/en.json';

export type SettingsMessageKey = keyof typeof settingsMessages;

export const SECTION_KEYS = [
  'setup',
  'general',
  'members',
  'brand-intelligence',
  'knowledge',
  'projects',
  'skills',
  'prompts',
  'integrations',
  'messaging',
  'billing',
  'profile',
  'connections',
  'apps',
  'notifications',
  'brands',
  'drive',
] as const;

export type SectionKey = (typeof SECTION_KEYS)[number];

export type SectionScope = 'brand' | 'account';

export type SectionDef = {
  key: SectionKey;
  scope: SectionScope;
  icon: IconComponent;
  labelKey: SettingsMessageKey;
  descriptionKey: SettingsMessageKey;
  /** Extra words the command palette matches on, in English (cmdk ranks fuzzy matches). */
  keywords: readonly string[];
};

const sectionDef = (
  key: SectionKey,
  scope: SectionScope,
  icon: IconComponent,
  labelKey: SettingsMessageKey,
  keywords: readonly string[],
): SectionDef => ({
  key,
  scope,
  icon,
  labelKey,
  // Every section's description lives at `<labelKey>Description`; sections.test.ts checks each exists.
  descriptionKey: `${labelKey}Description` as SettingsMessageKey,
  keywords,
});

export const SETTINGS_SECTIONS: readonly SectionDef[] = [
  sectionDef('setup', 'brand', Rocket, 'sectionSetup', ['activation', 'onboarding', 'get started']),
  sectionDef('general', 'brand', IdCard, 'sectionGeneral', [
    'brand name',
    'logo',
    'language',
    'time zone',
    'delete brand',
  ]),
  sectionDef('members', 'brand', Users, 'sectionMembers', [
    'team',
    'invite',
    'roles',
    'permissions',
  ]),
  sectionDef('brand-intelligence', 'brand', Library, 'sectionBrandIntelligence', [
    'brand book',
    'brand dna',
    'design system',
  ]),
  sectionDef('knowledge', 'brand', BookOpen, 'sectionKnowledge', [
    'documents',
    'guideline',
    'files',
  ]),
  sectionDef('projects', 'brand', FolderKanban, 'sectionProjects', ['campaigns', 'scope']),
  sectionDef('skills', 'brand', Sparkles, 'sectionSkills', ['creative skills']),
  sectionDef('prompts', 'brand', BookText, 'sectionPrompts', ['prompt library']),
  sectionDef('integrations', 'brand', Plug, 'sectionIntegrations', [
    'meta',
    'google',
    'tiktok',
    'ad accounts',
    'ad naming',
    'elevenlabs',
    'api key',
  ]),
  sectionDef('messaging', 'brand', MessageSquare, 'sectionMessaging', [
    'slack',
    'teams',
    'pulse',
    'email',
    'channels',
  ]),
  sectionDef('billing', 'brand', CreditCard, 'sectionBilling', [
    'plan',
    'invoices',
    'credits',
    'card',
  ]),
  sectionDef('profile', 'account', User, 'sectionProfile', [
    'name',
    'email',
    'sign out',
    'sessions',
  ]),
  sectionDef('connections', 'account', Link2, 'sectionConnections', [
    'oauth',
    'personal accounts',
    'sharing',
  ]),
  sectionDef('apps', 'account', Blocks, 'sectionApps', [
    'mcp',
    'claude',
    'connected apps',
    'activity',
  ]),
  sectionDef('notifications', 'account', Bell, 'sectionNotifications', [
    'alerts',
    'digest',
    'optimizer',
  ]),
  sectionDef('brands', 'account', Building2, 'sectionBrands', ['switch brand', 'workspaces']),
  sectionDef('drive', 'account', HardDrive, 'sectionDrive', ['storage', 'finder', 'webdav']),
];

export const BRAND_SECTIONS = SETTINGS_SECTIONS.filter((section) => section.scope === 'brand');
export const ACCOUNT_SECTIONS = SETTINGS_SECTIONS.filter((section) => section.scope === 'account');

export const DEFAULT_SECTION: SectionKey = 'general';

export function isSectionKey(value: string | undefined | null): value is SectionKey {
  return Boolean(value) && (SECTION_KEYS as readonly string[]).includes(value as string);
}

export function getSection(key: SectionKey): SectionDef {
  const section = SETTINGS_SECTIONS.find((candidate) => candidate.key === key);
  if (!section) throw new Error(`Unknown settings section: ${key}`);
  return section;
}

/** The URL of a section, with an optional in-page anchor (e.g. `settingsHref('drive', 'storage')`). */
export function settingsHref(key: SectionKey, anchor?: string): string {
  return anchor ? `/settings/${key}#${anchor}` : `/settings/${key}`;
}

// Names sections had before each one got its own URL. Only /settings?section=<name> still reads them.
const LEGACY_SECTION_NAMES: Readonly<Record<string, SectionKey>> = {
  activation: 'setup',
  'brand-book': 'brand-intelligence',
  brand: 'brand-intelligence',
  activity: 'apps',
};

/** Maps a `?section=` value (current or legacy name) to a section, defaulting to General. */
export function resolveSection(value: string | string[] | undefined | null): SectionKey {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate) return DEFAULT_SECTION;
  if (isSectionKey(candidate)) return candidate;
  return LEGACY_SECTION_NAMES[candidate] ?? DEFAULT_SECTION;
}

/** The section a pathname shows, or null outside /settings/<section>. */
export function sectionFromPathname(pathname: string | null | undefined): SectionKey | null {
  const segment = pathname?.match(/^\/settings\/([^/?#]+)/)?.[1];
  return isSectionKey(segment) ? segment : null;
}
