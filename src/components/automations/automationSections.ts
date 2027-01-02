// The Automatizaciones area's sections, shown in the app header's one bar (PageTopBar) by each of
// its pages: the workflows, the ad watches and Scout's settings. Each is its own page, so each
// section is a link. Labels come from the page's own translator (server or client).

import type { PageTopBarSection } from '@/components/navigation/PageTopBar';

export type AutomationSection = 'workflows' | 'watches' | 'scout';

export function automationSections(
  uiText: (key: 'topbarWorkflows' | 'watch_page_title' | 'watch_agents_title') => string,
): PageTopBarSection<AutomationSection>[] {
  return [
    { view: 'workflows', label: uiText('topbarWorkflows'), href: '/automations' },
    { view: 'watches', label: uiText('watch_page_title'), href: '/watches' },
    { view: 'scout', label: uiText('watch_agents_title'), href: '/automations/scout' },
  ];
}
