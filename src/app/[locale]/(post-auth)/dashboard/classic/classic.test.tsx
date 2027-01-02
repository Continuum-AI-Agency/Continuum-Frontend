// /dashboard/classic, the old Inicio's address. Owner 2027-01-01 (supersedes M11 a): the old Inicio
// is gone, so the address sends every reader to Live (/dashboard) at once, on any day, with no
// error page. The page's real code runs; only Next's redirect is a stand-in.

import { afterEach, describe, expect, it, mock, setSystemTime } from 'bun:test';

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}

// `mock.module` is not hoisted and lasts for the process: keep the rest of next/navigation real.
const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...navigation,
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

const { default: ClassicHomePage } = await import('./page');

function open(search: Record<string, string> = {}): string {
  try {
    ClassicHomePage({ searchParams: Promise.resolve(search) });
  } catch (error) {
    if (error instanceof Redirected) return error.to;
    throw error;
  }
  throw new Error('the page rendered instead of redirecting');
}

describe('/dashboard/classic', () => {
  afterEach(() => {
    setSystemTime();
  });

  it('sends the reader to Live today, keeping no classic view', () => {
    setSystemTime(new Date('2027-01-02T18:00:00Z'));
    expect(open({ view: 'paid' })).toBe('/dashboard');
    expect(open({ homeDraft: '1' })).toBe('/dashboard');
  });

  it('sends the reader to Live on the old last second of 7 February and after it', () => {
    setSystemTime(new Date('2027-02-08T05:59:59Z'));
    expect(open()).toBe('/dashboard');
    setSystemTime(new Date('2027-03-15T18:00:00Z'));
    expect(open()).toBe('/dashboard');
  });
});
