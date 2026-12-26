import { type SectionKey, sectionFromPathname } from './sections';

/**
 * What the Settings search can find. Each entry is a label the page renders (a section card's
 * title or a field's label), so picking it opens the section and scrolls to that same text.
 * `labelKey`/`descriptionKey` are `settings` messages; a provider's name is not translated.
 */
export type SettingsSearchEntry = {
  section: SectionKey;
  labelKey?: string;
  label?: string;
  descriptionKey?: string;
  /** Comma-separated words people search with that the label and description do not use. */
  keywordsKey?: string;
};

const PROVIDERS = [
  'Instagram',
  'Facebook',
  'Meta Ads',
  'TikTok',
  'LinkedIn',
  'YouTube',
  'Google Ads',
  'Google Analytics',
  'Pinterest',
  'Figma',
  'Slack',
];

export const SETTINGS_SEARCH_ENTRIES = [
  {
    section: 'general',
    labelKey: 'm_4b1efd53a2',
    descriptionKey: 'm_6a1ca7f0a2',
    keywordsKey: 'searchKeywordsIdentity',
  },
  { section: 'general', labelKey: 'm_6b4b8b5df0' },
  { section: 'general', labelKey: 'm_9dc8357635', descriptionKey: 'm_7903c85743' },
  { section: 'general', labelKey: 'brandTimezoneLabel', descriptionKey: 'brandTimezoneHelp' },
  {
    section: 'members',
    labelKey: 'm_1cb449c112',
    descriptionKey: 'membersCardDescription',
    keywordsKey: 'searchKeywordsMembers',
  },
  {
    section: 'messaging',
    labelKey: 'm_b1730daf81',
    descriptionKey: 'm_7343c12bb1',
    keywordsKey: 'searchKeywordsPulse',
  },
  {
    section: 'members',
    labelKey: 'm_9b69a35ab5',
    descriptionKey: 'invitationsCardDescription',
    keywordsKey: 'searchKeywordsInvites',
  },
  {
    section: 'general',
    labelKey: 'm_963a652eae',
    descriptionKey: 'm_bc3d6d79a9',
    keywordsKey: 'searchKeywordsDangerZone',
  },
  {
    section: 'members',
    labelKey: 'm_53e890d5f0',
    descriptionKey: 'm_62af1136e7',
    keywordsKey: 'searchKeywordsProjects',
  },
  {
    section: 'brand-intelligence',
    labelKey: 'm_3c41409a2e',
    descriptionKey: 'm_887acf7fca',
    keywordsKey: 'searchKeywordsBrandKit',
  },
  {
    section: 'skills',
    labelKey: 'm_8d39314955',
    descriptionKey: 'm_7104f736cb',
    keywordsKey: 'searchKeywordsSkills',
  },
  { section: 'skills', labelKey: 'm_f693e7340a', descriptionKey: 'm_78aaf9c185' },
  {
    section: 'integrations',
    labelKey: 'm_b3d2a2c0b3',
    descriptionKey: 'm_85e84b359e',
    keywordsKey: 'searchKeywordsAccounts',
  },
  {
    section: 'integrations',
    labelKey: 'm_ed20ee5ffe',
    descriptionKey: 'm_3df65c88be',
    keywordsKey: 'searchKeywordsShared',
  },
  { section: 'messaging', labelKey: 'm_b0317efbf5', descriptionKey: 'm_c124d3fb89' },
  { section: 'messaging', labelKey: 'm_600ba8d6dd', descriptionKey: 'm_1042ccfbfd' },
  { section: 'integrations', labelKey: 'm_7b3ee90365', descriptionKey: 'm_b3fd19e480' },
  ...PROVIDERS.map((label) => ({ section: 'integrations' as const, label })),
  {
    section: 'brand-intelligence',
    labelKey: 'm_dec1fccaba',
    descriptionKey: 'm_d4d6eb332b',
    keywordsKey: 'searchKeywordsKnowledge',
  },
  { section: 'brand-intelligence', labelKey: 'm_03693dc0e0', descriptionKey: 'm_cb4956899a' },
  {
    section: 'billing',
    labelKey: 'm_1448f8b233',
    descriptionKey: 'm_051916a367',
    keywordsKey: 'searchKeywordsBilling',
  },
  {
    section: 'profile',
    labelKey: 'm_c1c9cbe699',
    descriptionKey: 'm_f6ce988030',
    keywordsKey: 'searchKeywordsProfile',
  },
  { section: 'profile', labelKey: 'm_709a23220f' },
  { section: 'profile', labelKey: 'sessions_6fa3cbf', keywordsKey: 'searchKeywordsSessions' },
  // The interface language picker on Profile, apart from the brand's content language.
  { section: 'profile', labelKey: 'uiLanguageLabel', keywordsKey: 'searchKeywordsUiLanguage' },
  {
    section: 'connections',
    labelKey: 'm_0e0a6ba495',
    descriptionKey: 'm_f385058e96',
    keywordsKey: 'searchKeywordsConnections',
  },
  { section: 'messaging', labelKey: 'm_6c017c7903', descriptionKey: 'm_fcf432b361' },
  { section: 'apps', labelKey: 'm_8f5e8efc6c', keywordsKey: 'searchKeywordsApps' },
  { section: 'apps', labelKey: 'm_f12eb2ef76' },
  { section: 'apps', labelKey: 'm_a975cb8282', keywordsKey: 'searchKeywordsDrive' },
  { section: 'integrations', labelKey: 'm_5165369124', descriptionKey: 'm_b77bfe2289' },
  { section: 'brands', labelKey: 'm_4d9e35c63c', descriptionKey: 'm_03080d6fe4' },
  {
    section: 'profile',
    labelKey: 'm_753a22b2eb',
    descriptionKey: 'm_014e36fa40',
    keywordsKey: 'searchKeywordsNotifications',
  },
] as const satisfies readonly SettingsSearchEntry[];

const REVEAL_WITHIN_MS = 8_000;

/**
 * Scrolls to the setting named `label` once its section has streamed in, and moves focus to it.
 * Resolves false when the open section does not show it, e.g. a card this member's role hides.
 */
export async function revealSetting(section: SectionKey, label: string): Promise<boolean> {
  const deadline = Date.now() + REVEAL_WITHIN_MS;
  while (Date.now() < deadline) {
    const root = document.getElementById('settings-section');
    const isOpen = sectionFromPathname(window.location.pathname);
    const target = root && isOpen === section ? findSettingsLabel(root, label) : null;
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

/** The rendered element whose own text is `label`, preferring an exact match over a prefix. */
export function findSettingsLabel(root: Element, label: string): HTMLElement | null {
  const wanted = label.trim().toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let prefix: HTMLElement | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? '').trim().toLowerCase();
    if (!text || !node.parentElement) continue;
    if (text === wanted) return node.parentElement;
    if (!prefix && text.startsWith(wanted)) prefix = node.parentElement;
  }
  return prefix;
}