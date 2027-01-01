// /dashboard/classic, the old Inicio's address while ⌘K offers it (owner decision M11 a): it renders
// the old Inicio through 7 February 2027 on Mexico City's calendar, and from the first second of
// the 8th it sends the reader to Live (/dashboard) instead of an error page. The page's real code
// runs; only the brand read, the old Inicio's own tree and Next's redirect are stand-ins.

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

const LAST_SECOND = new Date('2027-02-08T05:59:59Z');
const FIRST_SECOND_AFTER = new Date('2027-02-08T06:00:00Z');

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

  it('shows the old Inicio on the last second of 7 February, keeping its views on this page', async () => {
    setSystemTime(LAST_SECOND);
    const page = await open({ view: 'paid' });
    expect(typeof page).toBe('object');
    const element = page as ReactElement<Record<string, unknown>>;
    expect(element.type).toBe(ClassicHomeStandIn);
    expect(element.props).toEqual({
      brandId: 'brand-1',
      brandName: 'Demo brand',
      userId: 'user-1',
      view: 'paid',
      homeDraft: undefined,
      basePath: '/dashboard/classic',
    });
  });

  it('sends the reader to Live from midnight of 8 February in Mexico City', async () => {
    setSystemTime(FIRST_SECOND_AFTER);
    expect(await open({ view: 'paid' })).toBe('/dashboard');
    setSystemTime(new Date('2027-03-15T18:00:00Z'));
    expect(await open()).toBe('/dashboard');
  });

  it('still shows it at 19:00 of the 7th in Mexico City, when UTC is already the 8th', async () => {
    setSystemTime(new Date('2027-02-08T01:00:00Z'));
    expect(typeof (await open())).toBe('object');
  });

  it('sends a person with no brand yet to onboarding, as /dashboard does', async () => {
    setSystemTime(LAST_SECOND);
    brandContext = { activeBrandId: null, brandSummaries: [], user: { id: 'user-1' } };
    expect(await open()).toBe('/onboarding');
  });
});
