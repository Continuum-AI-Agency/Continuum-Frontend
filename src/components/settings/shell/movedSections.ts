// Sections that joined another one, and the card on that page that holds them now. No imports, so
// next.config.ts can build its redirects from the same list the ?section= links resolve through.

export const MOVED_SECTIONS = {
  knowledge: { section: 'brand-intelligence', anchor: 'knowledge' },
  projects: { section: 'members', anchor: 'projects' },
  prompts: { section: 'skills', anchor: 'prompts' },
  notifications: { section: 'profile', anchor: 'notifications' },
  drive: { section: 'apps', anchor: 'drive' },
} as const;

/** `/settings/<old name>` still opens: bookmarks, sent emails and Library pings link to it. */
export function movedSectionRedirects() {
  return Object.entries(MOVED_SECTIONS).map(([key, { section, anchor }]) => ({
    source: `/settings/${key}`,
    destination: `/settings/${section}#${anchor}`,
    permanent: false,
  }));
}
