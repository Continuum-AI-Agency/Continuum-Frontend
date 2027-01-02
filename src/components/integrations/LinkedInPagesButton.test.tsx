import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { LinkedInPagesRefresh } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { ApiError } from '@/lib/api/errors';

const answer = (overrides: Partial<LinkedInPagesRefresh>): LinkedInPagesRefresh => ({
  integrationId: 'login-1',
  profileName: 'Gallery House',
  outcome: 'no_page_role',
  pages: [],
  pagesWithoutPostingRole: [],
  ...overrides,
});

let lookup: () => Promise<LinkedInPagesRefresh>;
const refreshMock = mock((_id: string) => lookup());
const routerRefresh = mock(() => {});
const linkedinPages = await import('@/lib/integrations/linkedinPages');
mock.module('@/lib/integrations/linkedinPages', () => ({
  ...linkedinPages,
  refreshLinkedInPages: refreshMock,
}));
const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...navigation,
  useRouter: () => ({ refresh: routerRefresh, push: () => {}, replace: () => {} }),
}));

const { LinkedInPagesButton } = await import('./LinkedInPagesButton');

beforeEach(() => {
  refreshMock.mockClear();
  routerRefresh.mockClear();
});
afterEach(cleanup);

async function look(): Promise<HTMLElement> {
  render(<LinkedInPagesButton integrationId="login-1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Find my Pages' }));
  const dialog = await screen.findByRole('dialog');
  await waitFor(() => expect(dialog.textContent).not.toContain('Checking LinkedIn'));
  expect(refreshMock).toHaveBeenCalledWith('login-1');
  return dialog;
}

describe('LinkedInPagesButton', () => {
  it('lists the Pages found and leads to where a brand picks them', async () => {
    lookup = async () =>
      answer({
        outcome: 'pages_found',
        pages: [{ organizationId: '1', name: 'Gallery House MX', role: 'CONTENT_ADMINISTRATOR' }],
      });
    const dialog = await look();

    expect(dialog.textContent).toContain('1 Page found');
    expect(dialog.textContent).toContain('Gallery House MX');
    expect(dialog.textContent).toContain('Content admin');
    expect(
      screen.getByRole('link', { name: 'Choose Pages for a brand' }).getAttribute('href'),
    ).toContain('/settings/integrations');
    expect(routerRefresh).toHaveBeenCalled();
  });

  it('says which profile has no role on any Page, which role it needs and who gives it', async () => {
    lookup = async () => answer({});
    const dialog = await look();

    expect(dialog.textContent).toContain('Gallery House has no role on any LinkedIn Page');
    expect(dialog.textContent).toContain('Super admin or Content admin');
    expect(dialog.textContent).toContain('connect their own LinkedIn login');
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it('names the Page where the role held cannot post', async () => {
    lookup = async () =>
      answer({
        outcome: 'no_posting_role',
        pagesWithoutPostingRole: [
          { organizationId: '5', name: 'Analyst Co', roles: ['ANALYST'] },
          { organizationId: '6', name: null, roles: ['CURATOR'] },
        ],
      });
    const dialog = await look();

    expect(dialog.textContent).toContain("Gallery House has a role that can't post");
    expect(dialog.textContent).toContain('Analyst Co');
    expect(dialog.textContent).toContain('Page 6');
    expect(dialog.textContent).toContain('Super admin or Content admin');
  });

  it('looks again after the role is granted, without reconnecting', async () => {
    lookup = async () => answer({});
    const dialog = await look();
    lookup = async () =>
      answer({
        outcome: 'pages_found',
        pages: [{ organizationId: '1', name: 'Gallery House MX', role: 'ADMINISTRATOR' }],
      });
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }));

    await waitFor(() => expect(dialog.textContent).toContain('Gallery House MX'));
    expect(dialog.textContent).not.toContain('has no role');
  });

  it('never reads a refused lookup as a missing role', async () => {
    lookup = async () => {
      throw new ApiError('x', 409, undefined, { error: 'linkedin_reconnect_required' });
    };
    const dialog = await look();

    expect(dialog.textContent).toContain('Connect LinkedIn Organic again');
    expect(dialog.textContent).not.toContain('has no role');
  });
});
