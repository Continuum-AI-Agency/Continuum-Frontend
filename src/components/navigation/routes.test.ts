import { describe, expect, it } from 'bun:test';
import { House, Radio } from '@/components/icons';

import {
  APP_NAVIGATION,
  APP_NAVIGATION_FOOTER,
  APP_NAVIGATION_GROUPS,
  getContextualSuggestions,
  headerRouteFor,
  isRouteActive,
  withLanding,
} from './routes';

function params(query = ''): URLSearchParams {
  return new URLSearchParams(query);
}

describe('navigation structure', () => {
  it('keeps a flat list of navigable areas for breadcrumb + command palette', () => {
    expect(APP_NAVIGATION.map((i) => i.label)).toEqual([
      'Home',
      'Chat',
      'Canvas',
      'Automations',
      'Ad watches',
      'Organic +',
      'Performance +',
      'Library',
      'Brand Spy',
      'Forge',
    ]);
    expect(APP_NAVIGATION.map((i) => i.href)).toEqual([
      '/dashboard',
      '/chat',
      '/ai-studio',
      '/automations',
      '/watches',
      '/organic',
      '/scale',
      '/library',
      '/competitor-spy',
      '/forge',
    ]);
  });

  // The sidebar is the three PRODUCTS, named the way they are sold. "Scale",
  // "Intelligence" and "Storage" were internal words that appeared nowhere in a
  // customer's head, and every destination now belongs to exactly one product.
  it('groups the sidebar into the three products', () => {
    expect(APP_NAVIGATION_GROUPS.map((g) => g.label)).toEqual([
      null,
      'Organic +',
      'Performance +',
      'Creative +',
    ]);
  });

  it('gives every destination exactly one product, with nothing orphaned', () => {
    const grouped = APP_NAVIGATION_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(grouped).size).toBe(grouped.length);
    for (const href of ['/ai-studio', '/library', '/competitor-spy', '/forge']) {
      expect(grouped).toContain(href);
    }
  });

  it('keeps Goals out of the global sidebar lead group', () => {
    const lead = APP_NAVIGATION_GROUPS[0];
    expect(lead.label).toBeNull();
    // Canvas moved into Creative +; the lead group is what is not a product.
    // The chat belongs to both products, so it sits with Home, not under one of them.
    expect(lead.items.map((i) => i.href)).toEqual([
      '/dashboard',
      '/chat',
      '/automations',
      '/watches',
    ]);
    expect(
      APP_NAVIGATION_GROUPS.flatMap((group) => group.items).some((i) => i.href === '/goals'),
    ).toBe(false);
  });

  it('nests Organic sub-routes with area-qualified labels', () => {
    const organic = APP_NAVIGATION_GROUPS.find((g) => g.label === 'Organic +');
    expect(organic?.items.map((i) => i.label)).toEqual([
      'Organic Analytics',
      'Calendar',
      'Comment Rules',
    ]);
    expect(organic?.items.map((i) => i.href)).toEqual([
      '/organic?tab=metrics',
      '/organic?tab=planner',
      '/organic?tab=rules',
    ]);
  });

  it('nests Performance + sub-routes as Optimizer, Reports, with Dashboards hidden', () => {
    const scale = APP_NAVIGATION_GROUPS.find((g) => g.label === 'Performance +');
    expect(scale?.items.map((i) => i.label)).toEqual(['Optimizer', 'Reports']);
    expect(scale?.items.map((i) => i.href)).toEqual([
      '/scale?tab=performance',
      '/scale?tab=reports',
    ]);
    // Dashboards is unfinished: no sidebar entry, from any group.
    expect(
      APP_NAVIGATION_GROUPS.flatMap((g) => g.items).some((i) => i.href === '/scale?tab=dashboard'),
    ).toBe(false);
  });

  it('never repeats a sub-label across Organic + and Performance +', () => {
    const organic = APP_NAVIGATION_GROUPS.find((g) => g.label === 'Organic +');
    const scale = APP_NAVIGATION_GROUPS.find((g) => g.label === 'Performance +');
    const organicLabels = organic?.items.map((i) => i.label) ?? [];
    const scaleLabels = scale?.items.map((i) => i.label) ?? [];

    expect(organicLabels.length).toBeGreaterThan(0);
    expect(scaleLabels.length).toBeGreaterThan(0);
    // No bare "Agent"/"Analytics" survives, and no label is shared across areas.
    for (const label of [...organicLabels, ...scaleLabels]) {
      expect(label).not.toBe('Agent');
      expect(label).not.toBe('Analytics');
    }
    expect(organicLabels.some((label) => scaleLabels.includes(label))).toBe(false);
  });

  // Library, Canvas, Brand Spy and Forge are ONE product now. Library was its own
  // "Storage" section and Brand Spy its own "Intelligence" one; both were internal
  // words, and neither is a thing a customer buys.
  it('gathers the creative surface under Creative +', () => {
    const creative = APP_NAVIGATION_GROUPS.find((g) => g.label === 'Creative +');
    expect(creative?.items.map((i) => i.label)).toEqual([
      'Canvas',
      'Library',
      'Brand Spy',
      'Forge',
    ]);
    expect(creative?.items.map((i) => i.href)).toEqual([
      '/ai-studio',
      '/library',
      '/competitor-spy',
      '/forge',
    ]);
  });

  it('has no section named after an internal area', () => {
    const labels = APP_NAVIGATION_GROUPS.map((g) => g.label);
    for (const internal of ['Scale', 'Intelligence', 'Storage', 'Organic']) {
      expect(labels).not.toContain(internal);
    }
  });

  it('exposes Forge as a real destination, not the old locked placeholder', () => {
    const forge = APP_NAVIGATION_GROUPS.flatMap((g) => g.items).find((i) => i.label === 'Forge');
    expect(forge).toBeDefined();
    expect(forge!.href).toBe('/forge');
    // It replaced the `Developers` placeholder, which was disabled+locked with no route behind
    // it. Forge has a route, so it must NOT be inert — a link that goes nowhere is the thing
    // BUG-009 was about.
    expect(forge!.disabled).toBeUndefined();
    expect(forge!.locked).toBeUndefined();
    // Paid media is enforced at the page (ProductGate) and on the server, the same shape
    // /ai-studio and /scale use; the nav only carries the product for its lock badge.
    expect(
      APP_NAVIGATION_GROUPS.flatMap((g) => g.items).find((i) => i.label === 'Developers'),
    ).toBeUndefined();
  });

  it('tags every product destination with the billing product its page gates on', () => {
    const byProduct = (product: string) =>
      APP_NAVIGATION_GROUPS.flatMap((g) => g.items)
        .filter((i) => i.product === product)
        .map((i) => i.label);
    expect(byProduct('paid_media')).toEqual(['Optimizer', 'Reports', 'Forge']);
    expect(byProduct('organic_agent')).toEqual(['Organic Analytics', 'Calendar']);
    expect(byProduct('studio')).toEqual(['Canvas']);
    // Free surfaces never lock.
    for (const label of ['Home', 'Automations', 'Library', 'Brand Spy']) {
      expect(
        APP_NAVIGATION_GROUPS.flatMap((g) => g.items).find((i) => i.label === label)?.product,
      ).toBeUndefined();
    }
  });

  it('has ONE Chat entry, opened by either plan, and no Organic agent entry', () => {
    const items = APP_NAVIGATION_GROUPS.flatMap((g) => g.items);
    const chat = items.filter((i) => i.label === 'Chat');
    expect(chat).toHaveLength(1);
    expect(chat[0]?.href).toBe('/chat');
    expect(chat[0]?.product).toBeUndefined();
    expect(chat[0]?.anyOfProducts).toEqual(['paid_media', 'organic_agent']);
    expect(items.some((i) => i.label === 'Organic Agent' || i.href.includes('tab=agent'))).toBe(
      false,
    );
    expect(items.some((i) => i.href.includes('tab=jaina'))).toBe(false);
    expect(APP_NAVIGATION.filter((i) => i.href === '/chat')).toHaveLength(1);
    expect(items.some((i) => /jaina/i.test(`${i.label} ${i.href}`))).toBe(false);
  });

  it('footer is Settings + admin-gated Admin', () => {
    expect(APP_NAVIGATION_FOOTER.map((i) => i.label)).toEqual(['Settings', 'Admin']);
    expect(APP_NAVIGATION_FOOTER.find((i) => i.label === 'Admin')?.adminOnly).toBe(true);
  });

  it('carries no Beta badge anywhere', () => {
    expect(APP_NAVIGATION.every((i) => i.badge?.label !== 'Beta')).toBe(true);
  });
});

// /dashboard renders Live only for a brand the Backend has in the Live beta; every other brand gets
// the classic Home there. The entry names what the brand will actually land on.
describe('the landing entry', () => {
  it('stays Home with its house for a brand without Live', () => {
    const [landing] = withLanding(APP_NAVIGATION, false);
    expect(landing).toMatchObject({ label: 'Home', href: '/dashboard', icon: House });
    expect(withLanding(APP_NAVIGATION_GROUPS[0].items, false).map((i) => i.label)).toEqual([
      'Home',
      'Chat',
      'Automations',
      'Ad watches',
    ]);
  });

  it('becomes Live with the radio for a brand in the Live beta, same destination', () => {
    const [landing] = withLanding(APP_NAVIGATION, true);
    expect(landing).toMatchObject({ label: 'Live', href: '/dashboard', icon: Radio });
    expect(withLanding(APP_NAVIGATION_GROUPS[0].items, true).map((i) => i.label)).toEqual([
      'Live',
      'Chat',
      'Automations',
      'Ad watches',
    ]);
    // Only the landing entry changes.
    expect(withLanding(APP_NAVIGATION, true).slice(1)).toEqual(APP_NAVIGATION.slice(1));
  });

  // Owner, 2026-12-30: once Live is every brand's home, the old Inicio stays one entry away for
  // 30 days («Inicio anterior»), then goes.
  it('keeps the old Inicio beside Live while it is offered, and only then', () => {
    const first = APP_NAVIGATION_GROUPS[0]?.items ?? [];
    expect(withLanding(first, true, true).map((item) => [item.label, item.href])).toEqual([
      ['Live', '/dashboard'],
      ['Previous Home', '/dashboard/classic'],
      ['Chat', '/chat'],
      ['Automations', '/automations'],
      ['Ad watches', '/watches'],
    ]);
    expect(withLanding(first, true, true)[1]?.icon).toBe(House);
    expect(withLanding(first, true, false).map((item) => item.label)).not.toContain(
      'Previous Home',
    );
    // A brand without Live already lands on the old Inicio: no second entry for it.
    expect(withLanding(first, false, true).map((item) => item.label)).toEqual([
      'Home',
      'Chat',
      'Automations',
      'Ad watches',
    ]);
  });

  it('marks the old Inicio, not Live, as the page you are on at /dashboard/classic', () => {
    expect(isRouteActive('/dashboard/classic', params(), { href: '/dashboard/classic' })).toBe(
      true,
    );
    expect(isRouteActive('/dashboard/classic', params(), { href: '/dashboard' })).toBe(false);
  });

  it('lets the header name /dashboard for what the brand lands on', () => {
    expect(headerRouteFor('/dashboard', true)).toMatchObject({ label: 'Live', icon: Radio });
    expect(headerRouteFor('/dashboard', false)).toMatchObject({ label: 'Home', icon: House });
    expect(headerRouteFor('/scale/approvals', true)?.label).toBe('Performance +');
  });
});

describe('isRouteActive', () => {
  it('matches Home only on exact /dashboard', () => {
    expect(isRouteActive('/dashboard', params(), { href: '/dashboard' })).toBe(true);
    expect(isRouteActive('/dashboard/x', params(), { href: '/dashboard' })).toBe(false);
  });

  it('matches /scale as a parent prefix', () => {
    expect(isRouteActive('/scale', params(), { href: '/scale' })).toBe(true);
    expect(isRouteActive('/scale/approvals', params(), { href: '/scale' })).toBe(true);
    expect(isRouteActive('/scaled', params(), { href: '/scale' })).toBe(false);
  });

  it('matches query-bearing sub-routes only when every param matches', () => {
    expect(
      isRouteActive('/scale', params('tab=performance'), { href: '/scale?tab=performance' }),
    ).toBe(true);
    expect(
      isRouteActive('/scale', params('tab=dashboard'), { href: '/scale?tab=performance' }),
    ).toBe(false);
    expect(isRouteActive('/organic', params('tab=metrics'), { href: '/organic?tab=metrics' })).toBe(
      true,
    );
    expect(isRouteActive('/scale', params(), { href: '/scale?tab=reports' })).toBe(false);
  });
});

describe('getContextualSuggestions', () => {
  it('offers Scale-specific actions on /scale', () => {
    const labels = getContextualSuggestions('/scale').map((s) => s.label);
    expect(labels).toEqual(['Ask in Chat', 'Analyze ROAS drop', 'Optimize campaigns']);
  });

  it('offers Organic-specific actions on /organic', () => {
    const labels = getContextualSuggestions('/organic').map((s) => s.label);
    expect(labels).toContain('Create reel plan');
    // One chat: the Organic area asks it too.
    expect(labels).toContain('Ask in Chat');
    expect(labels).not.toContain('Ask the Organic Agent');
  });

  it('inherits the area set on a nested sub-path via longest-prefix match', () => {
    expect(getContextualSuggestions('/scale/approvals').map((s) => s.label)).toEqual(
      getContextualSuggestions('/scale').map((s) => s.label),
    );
  });

  it('returns no suggestions for an unmapped route', () => {
    expect(getContextualSuggestions('/nowhere')).toEqual([]);
  });

  it('only points suggestions at real navigable hrefs', () => {
    const hrefs = getContextualSuggestions('/dashboard').map((s) => s.href);
    for (const href of hrefs) {
      expect(href.startsWith('/')).toBe(true);
    }
  });
});

// PP-DT-C-header-pill-says-home-on-scale-subroutes: the header matched the pathname exactly and
// fell back to "Home", so /scale/approvals and /scale/campaign-canvas said "Home" with a house.
describe('headerRouteFor', () => {
  it('names the module of every route under it', () => {
    expect(headerRouteFor('/scale')?.label).toBe('Performance +');
    expect(headerRouteFor('/scale/approvals')?.label).toBe('Performance +');
    expect(headerRouteFor('/scale/campaign-canvas')?.label).toBe('Performance +');
    expect(headerRouteFor('/organic/primitives')?.label).toBe('Organic +');
    expect(headerRouteFor('/forge/scene/abc')?.label).toBe('Forge');
  });

  it('keeps Home for Home and for a path no module owns', () => {
    expect(headerRouteFor('/dashboard')?.label).toBe('Home');
    expect(headerRouteFor('/scalewise')).toBeNull();
    expect(headerRouteFor('/nowhere')).toBeNull();
  });
});
