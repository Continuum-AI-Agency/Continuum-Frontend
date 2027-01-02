import { afterEach, describe, expect, it } from 'bun:test';
import type { CommentDelivery } from '@continuum/contracts';
import { cleanup, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { CommentDeliveryNotice } from './CommentDeliveryNotice';

afterEach(cleanup);

const account = (overrides: Partial<CommentDelivery> = {}): CommentDelivery => ({
  igAccountId: '17841400000000009',
  username: 'hausmeistertovar',
  status: 'missing_permission',
  login: 'facebook',
  missingScopes: ['instagram_manage_comments', 'pages_manage_metadata'],
  detail: 'for agents',
  ...overrides,
});

const show = (delivery: CommentDelivery[] | undefined) =>
  render(<CommentDeliveryNotice delivery={delivery} />);

describe('CommentDeliveryNotice', () => {
  it('says which account cannot answer, what to connect, and what that login cannot do', () => {
    show([account()]);
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toContain('@hausmeistertovar');
    expect(notice.textContent).toContain('Instagram only');
    expect(notice.textContent).toContain("can't publish");
    expect(screen.getByRole('link').getAttribute('href')).toBe('/settings/integrations');
  });

  it('does not blame Facebook for an Instagram connection missing the permission', () => {
    show([account({ login: 'instagram' })]);
    expect(screen.getByRole('alert').textContent).toContain('allow comments');
    expect(screen.getByRole('alert').textContent).not.toContain('Facebook');
  });

  it('says it could not check, instead of claiming either answer', () => {
    show([account({ status: 'unknown' })]);
    expect(screen.getByRole('alert').textContent).toContain("couldn't check");
  });

  it('says so when the brand has no Instagram account at all', () => {
    show([]);
    expect(screen.getByRole('alert').textContent).toContain('No Instagram account');
  });

  it('stays quiet when every account delivers, or when the answer is not there', () => {
    show([account({ status: 'subscribed', login: 'instagram' })]);
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    show(undefined);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
