import { afterEach, describe, expect, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ApiReachBeacon } from '@/lib/api/reachability/beacon';
import { createApiReachabilityStore } from '@/lib/api/reachability/store';
import { IMPERSONATION_COOKIE } from '@/lib/auth/impersonation';
import { ApiReachabilityNotice } from './ApiReachabilityNotice';
import { ImpersonationNotice, isImpersonatingUser } from './ImpersonationNotice';

afterEach(cleanup);

const copy = {
  unreachable: { title: 'Unreachable.', body: 'Check your network.' },
  trouble: { title: 'Trouble.', body: 'Try again soon.' },
  dismiss: 'Dismiss',
};
const blocked = {
  path: '/api/x',
  outcome: 'response',
  status: 503,
  contentType: 'text/html',
} as const;
const reached = {
  path: '/api/x',
  outcome: 'response',
  status: 200,
  contentType: 'application/json',
} as const;
const serverError = (path: string) =>
  ({ path, outcome: 'response', status: 500, contentType: 'application/json' }) as const;

function setup() {
  const store = createApiReachabilityStore();
  let starts = 0;
  const beacon: ApiReachBeacon = {
    start: () => {
      starts++;
      return () => {};
    },
  };
  render(<ApiReachabilityNotice copy={copy} store={store} beacon={beacon} />);
  return { store, startCount: () => starts };
}

describe('ApiReachabilityNotice', () => {
  test('hidden while reachable; shown on an episode; cleared by the next success', () => {
    const { store, startCount } = setup();
    expect(startCount()).toBe(1);
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => store.report(blocked));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Unreachable.');
    expect(alert.textContent).toContain('Check your network.');
    expect(alert.getAttribute('data-kind')).toBe('edge_block');
    act(() => store.report(reached));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a dismissal holds through flaps of its episode', () => {
    const { store } = setup();
    act(() => store.report(blocked));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => store.report(reached));
    act(() => store.report(blocked));
    expect(store.current()?.id).toBe(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('server-side trouble reads as trouble, without network advice', () => {
    const { store } = setup();
    act(() => {
      store.report(serverError('/api/a'));
      store.report(serverError('/api/b'));
      store.report(serverError('/api/a'));
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Trouble.');
    expect(alert.textContent).not.toContain('network');
  });
});

const CUSTOMER = '11111111-2222-4333-8444-555555555555';
const ADMIN = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const cookies = (entries: Record<string, string>) => ({
  get: (name: string) => (name in entries ? { value: entries[name] ?? '' } : undefined),
});
const impersonationCopy = {
  withEmail: (email: string) => `Viewing as ${email}`,
  withoutEmail: 'Viewing as this customer',
};

describe('ImpersonationNotice', () => {
  test('renders nothing without the marker cookie', () => {
    const { container } = render(
      <ImpersonationNotice
        cookieStore={cookies({})}
        userId={CUSTOMER}
        email="a@example.com"
        copy={impersonationCopy}
      />,
    );
    expect(container.innerHTML).toBe('');
  });

  test('names the account with the marker, and has no dismiss', () => {
    render(
      <ImpersonationNotice
        cookieStore={cookies({ [IMPERSONATION_COOKIE]: 'true' })}
        userId={CUSTOMER}
        email="a@example.com"
        copy={impersonationCopy}
      />,
    );
    expect(screen.getByRole('status').textContent).toBe('Viewing as a@example.com');
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('falls back when the session has no email', () => {
    render(
      <ImpersonationNotice
        cookieStore={cookies({ [IMPERSONATION_COOKIE]: 'true' })}
        userId={CUSTOMER}
        email={null}
        copy={impersonationCopy}
      />,
    );
    expect(screen.getByRole('status').textContent).toBe('Viewing as this customer');
  });

  test('a marker naming another user id is not shown; one naming the signed-in user is', () => {
    const marked = (value: string) => cookies({ [IMPERSONATION_COOKIE]: value });
    expect(isImpersonatingUser(marked(CUSTOMER), ADMIN)).toBe(false);
    expect(isImpersonatingUser(marked(CUSTOMER), CUSTOMER)).toBe(true);
    expect(isImpersonatingUser(marked(`uid:${CUSTOMER}`), CUSTOMER)).toBe(true);
    expect(isImpersonatingUser(marked(`uid:${CUSTOMER}`), null)).toBe(false);
    expect(isImpersonatingUser(marked('true'), ADMIN)).toBe(true);
    expect(isImpersonatingUser(cookies({}), CUSTOMER)).toBe(false);
  });
});
