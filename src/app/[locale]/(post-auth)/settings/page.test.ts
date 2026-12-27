import { describe, expect, it, mock } from 'bun:test';

class Redirect extends Error {}
mock.module('next/navigation', () => ({
  redirect: (href: string) => {
    throw new Redirect(href);
  },
}));

const SettingsIndex = (await import('./page')).default;

const open = (params: Record<string, string | string[]>) =>
  SettingsIndex({ searchParams: Promise.resolve(params) });

describe('/settings', () => {
  it('opens General', async () => {
    await expect(open({})).rejects.toThrow(new Redirect('/settings/general'));
  });

  it('sends an old ?section= link to that section, renamed sections included', async () => {
    await expect(open({ section: 'members' })).rejects.toThrow(new Redirect('/settings/members'));
    await expect(open({ section: 'brand-book' })).rejects.toThrow(
      new Redirect('/settings/brand-intelligence'),
    );
    await expect(open({ section: 'activity' })).rejects.toThrow(new Redirect('/settings/apps'));
    await expect(open({ section: 'nope' })).rejects.toThrow(new Redirect('/settings/general'));
  });

  it('opens the card a merged section became, after any other parameters', async () => {
    await expect(open({ section: 'notifications', from: 'email' })).rejects.toThrow(
      new Redirect('/settings/profile?from=email#notifications'),
    );
  });

  it('keeps the other parameters a backend or email link carries', async () => {
    await expect(
      open({ section: 'billing', need: 'paid_media', from: '/scale', brand: ['a', 'b'] }),
    ).rejects.toThrow(
      new Redirect('/settings/billing?need=paid_media&from=%2Fscale&brand=a&brand=b'),
    );
  });
});
