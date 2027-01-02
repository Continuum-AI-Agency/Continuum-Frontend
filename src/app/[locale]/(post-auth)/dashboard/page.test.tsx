// /dashboard is Live for every brand (owner, 2027-01-01: «sacamos el dashboard viejo»). When the
// Backend says Live is not open for the brand (403 live_not_enabled) or does not serve Live (404),
// the page draws Live's not-yet state, never the old Inicio and never a blank page. The page's real
// code runs; the reads, Next's request APIs and the heavy trees are stand-ins.

import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReactElement, ReactNode } from 'react';

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}

type NowRead = { kind: 'ready'; now: unknown } | { kind: 'not_enabled' } | { kind: 'not_deployed' };

let nowRead: NowRead = { kind: 'not_enabled' };
let brandContext: {
  activeBrandId: string | null;
  brandSummaries: { id: string; name: string }[];
  user: { id: string } | null;
} = { activeBrandId: null, brandSummaries: [], user: null };

const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...navigation,
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));
mock.module('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}));
mock.module('@/lib/brands/active-brand-context', () => ({
  getActiveBrandContext: async () => brandContext,
}));
mock.module('@/lib/live/now.server', () => ({
  readLiveNowOnServer: async () => nowRead,
  readLiveCanvasesOnServer: async () => ({ kind: 'deferred', reason: 'test' }),
}));
mock.module('@/lib/paid-media/paid-media-data.server.ts', () => ({
  fetchAssignedAdAccounts: async () => [],
}));
function ClassicHomeStandIn() {
  return null;
}
mock.module('./ClassicHome', () => ({ ClassicHome: ClassicHomeStandIn }));
function LiveShellStandIn() {
  return null;
}
mock.module('@/components/live/shell/LiveShell', () => ({ LiveShell: LiveShellStandIn }));
function LiveMessagesStandIn({ children }: { children: ReactNode }) {
  return children;
}
mock.module('./LiveMessages', () => ({ LiveMessages: LiveMessagesStandIn }));

const { default: DashboardPage } = await import('./page');
const { LiveNotOpen } = await import('@/components/live/shell/LiveNotOpen');

async function open(): Promise<ReactElement<{ children?: ReactNode }> | string> {
  try {
    return (await DashboardPage({ searchParams: Promise.resolve({}) })) as ReactElement<{
      children?: ReactNode;
    }>;
  } catch (error) {
    if (error instanceof Redirected) return error.to;
    throw error;
  }
}

describe('/dashboard', () => {
  beforeEach(() => {
    brandContext = {
      activeBrandId: 'brand-1',
      brandSummaries: [{ id: 'brand-1', name: 'Demo brand' }],
      user: { id: 'user-1' },
    };
  });

  for (const kind of ['not_enabled', 'not_deployed'] as const) {
    it(`draws Live's not-yet state when the Backend answers ${kind}, never the old Inicio`, async () => {
      nowRead = { kind };
      const page = await open();
      expect(typeof page).toBe('object');
      const element = page as ReactElement<{ children?: ReactNode }>;
      expect(element.type).not.toBe(ClassicHomeStandIn);
      expect(element.type).toBe(LiveMessagesStandIn);
      const child = element.props.children as ReactElement;
      expect(child.type).toBe(LiveNotOpen);
    });
  }

  it('draws the Live shell when Live is on', async () => {
    nowRead = {
      kind: 'ready',
      now: { canvas: { id: 'c1', kind: 'now' }, modules: [] },
    };
    const page = (await open()) as ReactElement<{ children?: ReactNode }>;
    expect(page.type).toBe(LiveMessagesStandIn);
    expect((page.props.children as ReactElement).type).toBe(LiveShellStandIn);
  });

  it('sends a person with no brand yet to onboarding', async () => {
    brandContext = { activeBrandId: null, brandSummaries: [], user: { id: 'user-1' } };
    expect(await open()).toBe('/onboarding');
  });
});
