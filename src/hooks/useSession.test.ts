import { afterEach, expect, mock, test } from 'bun:test';
import { act, cleanup, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

type Notify = (event: string, session: { user: { id: string } } | null) => void;
const listeners: Notify[] = [];
const unsubscribe = mock(() => {});
const getSession = mock(async () => ({ data: { session: null } }));
mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession,
      onAuthStateChange: (notify: Notify) => {
        listeners.push(notify);
        return { data: { subscription: { unsubscribe } } };
      },
    },
  }),
}));
const { useSession } = await import('./useSession');

afterEach(() => {
  cleanup();
  listeners.length = 0;
  unsubscribe.mockClear();
  getSession.mockClear();
});

test('the dashboard shares one initial session and one subscription across route changes', () => {
  const consumers = Array.from({ length: 4 }, () => renderHook(useSession));
  expect(listeners).toHaveLength(1);
  expect(getSession).not.toHaveBeenCalled();
  expect(consumers[0].result.current.isLoading).toBe(true);
  act(() => listeners[0]('INITIAL_SESSION', { user: { id: 'first' } }));
  for (const consumer of consumers) expect(consumer.result.current.user?.id).toBe('first');
  const route = renderHook(useSession);
  expect(route.result.current.user?.id).toBe('first');
  expect(listeners).toHaveLength(1);
  for (const consumer of consumers) consumer.unmount();
  expect(unsubscribe).not.toHaveBeenCalled();
  act(() => listeners[0]('SIGNED_OUT', null));
  expect(route.result.current).toEqual({ session: null, user: null, isLoading: false });
  route.unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

test('server output, remounts and late callbacks cannot reuse the last account', () => {
  const first = renderHook(useSession);
  act(() => listeners[0]('INITIAL_SESSION', { user: { id: 'old' } }));
  function Identity() {
    return useSession().user?.id ?? 'loading';
  }
  expect(renderToString(createElement(Identity))).toBe('loading');
  first.unmount();
  const second = renderHook(useSession);
  expect(second.result.current.isLoading).toBe(true);
  act(() => listeners[1]('INITIAL_SESSION', null));
  expect(second.result.current.isLoading).toBe(false);
  act(() => listeners[1]('SIGNED_IN', { user: { id: 'new' } }));
  act(() => listeners[0]('TOKEN_REFRESHED', { user: { id: 'old' } }));
  expect(second.result.current.user?.id).toBe('new');
});
