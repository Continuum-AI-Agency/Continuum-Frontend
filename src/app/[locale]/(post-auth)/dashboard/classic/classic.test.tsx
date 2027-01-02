// /dashboard/classic, the old Inicio's address. Owner 2027-01-01 (supersedes M11 a): the old Inicio
// is gone, so the address sends every reader to Live (/dashboard) at once, on any day, with no
// error page. The page's real code runs; only the brand read and Next's redirect are stand-ins.

import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';
import type { ReactElement } from 'react';

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}

let brandContext: {
  activeBrandId: string | null;
  brandSummaries: { id: string; name: string }[];
  user: { id: string } | null;
} = { activeBrandId: null, brandSummaries: [], user: null };

// `mock.module` is not hoisted and lasts for the process: keep the rest of next/navigation real.
const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...navigation,
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));
mock.module('@/lib/brands/active-brand-context', () => ({
  getActiveBrandContext: async () => brandContext,
}));
function ClassicHomeStandIn() {
  return null;
}
mock.module('../ClassicHome', () => ({ ClassicHome: ClassicHomeStandIn }));

const { default: ClassicHomePage } = await import('./page');

async function open(search: Record<string, string> = {}): Promise<ReactElement | string> {
  try {
    return await ClassicHomePage({ searchParams: Promise.resolve(search) });
  } catch (error) {
    if (error instanceof Redirected) return error.to;
    throw error;
  }
}

describe('/dashboard/classic', () => {
  beforeEach(() => {
    brandContext = {
      activeBrandId: 'brand-1',
      brandSummaries: [{ id: 'brand-1', name: 'Demo brand' }],
      user: { id: 'user-1' },
    };
  });

  afterEach(() => {
    setSystemTime();
  });

  it('sends the reader to Live today, before the old last day, keeping no classic view', async () => {
    setSystemTime(new Date('2027-01-02T18:00:00Z'));
    expect(await open({ view: 'paid' })).toBe('/dashboard');
    expect(await open({ homeDraft: '1' })).toBe('/dashboard');
  });

  it('sends the reader to Live on the old last second of 7 February and after it', async () => {
    setSystemTime(new Date('2027-02-08T05:59:59Z'));
    expect(await open()).toBe('/dashboard');
    setSystemTime(new Date('2027-03-15T18:00:00Z'));
    expect(await open()).toBe('/dashboard');
  });

  it('sends a person with no brand yet to Live too, which sends them on to onboarding', async () => {
    brandContext = { activeBrandId: null, brandSummaries: [], user: { id: 'user-1' } };
    expect(await open()).toBe('/dashboard');
  });
});
