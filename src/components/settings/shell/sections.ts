import {
  Building2,
  CreditCard,
  FolderKanban,
  HardDrive,
  IdCard,
  Library,
  Link2,
  type LucideIcon,
  Plug,
  Rocket,
  Sparkles,
  User,
  Users,
} from 'lucide-react';

export type SectionDef = {
  key: SectionKey;
  label: string;
  icon: LucideIcon;
  scope: 'brand' | 'account';
};

// General leads as the landing page; the rest follow 90 days of prod changes (2026-12-01):
// documents and design systems ~900, accounts ~400, members ~320, billing ~280, then the rare
// skills and projects, and activation, a one-time setup.
export const BRAND_SECTIONS = [
  { key: 'general', label: 'General', icon: IdCard, scope: 'brand' },
  { key: 'brand-intelligence', label: 'Documents & Brand Kit', icon: Library, scope: 'brand' },
  { key: 'integrations', label: 'Integrations', icon: Plug, scope: 'brand' },
  { key: 'members', label: 'Members', icon: Users, scope: 'brand' },
  { key: 'billing', label: 'Billing', icon: CreditCard, scope: 'brand' },
  { key: 'skills', label: 'Skills', icon: Sparkles, scope: 'brand' },
  { key: 'projects', label: 'Projects', icon: FolderKanban, scope: 'brand' },
  { key: 'activation', label: 'Activation', icon: Rocket, scope: 'brand' },
] as const satisfies readonly SectionDef[];

export const ACCOUNT_SECTIONS = [
  { key: 'profile', label: 'Profile', icon: User, scope: 'account' },
  { key: 'connections', label: 'Connections', icon: Link2, scope: 'account' },
  { key: 'brands', label: 'Brands', icon: Building2, scope: 'account' },
  { key: 'drive', label: 'Drive', icon: HardDrive, scope: 'account' },
] as const satisfies readonly SectionDef[];

export const ALL_SECTION_KEYS = [
  'activation',
  'general',
  'members',
  'projects',
  'brand-intelligence',
  'skills',
  'integrations',
  'billing',
  'profile',
  'connections',
  'brands',
  'drive',
] as const;

export type SectionKey = (typeof ALL_SECTION_KEYS)[number];

export const DEFAULT_SECTION: SectionKey = 'general';

export function isSectionKey(value: string | undefined | null): value is SectionKey {
  if (!value) return false;
  return (ALL_SECTION_KEYS as readonly string[]).includes(value);
}

// Sections that were folded into another; their old links still land on the right page.
const MERGED_SECTIONS = {
  'brand-book': 'brand-intelligence',
  knowledge: 'brand-intelligence',
  prompts: 'skills',
  activity: 'connections',
  notifications: 'profile',
} as const satisfies Record<string, SectionKey>;

export function resolveSection(value: string | string[] | undefined | null): SectionKey {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (candidate && Object.hasOwn(MERGED_SECTIONS, candidate)) {
    return MERGED_SECTIONS[candidate as keyof typeof MERGED_SECTIONS];
  }
  return isSectionKey(candidate) ? candidate : DEFAULT_SECTION;
}

export const sectionMessageKeys = {
  activation: 'sectionActivation',
  general: 'sectionGeneral',
  members: 'sectionMembers',
  projects: 'sectionProjects',
  'brand-intelligence': 'sectionBrandIntelligence',
  skills: 'sectionSkills',
  integrations: 'sectionIntegrations',
  billing: 'sectionBilling',
  profile: 'sectionProfile',
  connections: 'sectionConnections',
  brands: 'sectionBrands',
  drive: 'sectionDrive',
} as const satisfies Record<SectionKey, string>;
