// Closing Google's window without signing in used to leave the button on "Connecting" for the two
// minutes the message wait lasts. The button must come back at once, while a sign-in that still
// finishes afterwards must land.

import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { act, cleanup, waitFor } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';
import * as navigation from '@/i18n/navigation';
import { useAuth } from './useAuth';

const restores: Array<() => void> = [];
const replace = mock((_href: string) => undefined);
let popup: { closed: boolean; focus: () => void; close: () => void };

beforeEach(() => {
  replace.mockClear();
  popup = {
    closed: false,
    focus: () => undefined,
    close: () => {
      popup.closed = true;
    },
  };
  const open = spyOn(window, 'open').mockImplementation(() => popup as unknown as Window);
  const router = spyOn(navigation, 'useRouter').mockReturnValue({
    replace,
  } as unknown as ReturnType<typeof navigation.useRouter>);
  restores.push(
    () => open.mockRestore(),
    () => router.mockRestore(),
  );
});

afterEach(() => {
  cleanup();
  for (const restore of restores.splice(0)) restore();
});

function start() {
  const hook = renderHook(() => useAuth());
  let done: Promise<void> = Promise.resolve();
  act(() => {
    done = hook.result.current.signInWithGooglePopup('/jaina');
  });
  expect(hook.result.current.isGooglePending).toBe(true);
  return { hook, done };
}

const finish = (type: 'oauth:success' | 'oauth:error') =>
  window.dispatchEvent(
    new window.MessageEvent('message', {
      origin: window.location.origin,
      data: { type, provider: 'google', context: 'login', accountId: null, message: 'refused' },
    }),
  );

test('closing the Google window frees the button without an error', async () => {
  const { hook } = start();
  popup.closed = true;
  await waitFor(() => expect(hook.result.current.isGooglePending).toBe(false), { timeout: 2_000 });
  expect(hook.result.current.error).toBeNull();
  expect(replace).not.toHaveBeenCalled();
});

test('a sign-in that finishes after the window reads as closed still lands', async () => {
  const { hook, done } = start();
  popup.closed = true;
  await waitFor(() => expect(hook.result.current.isGooglePending).toBe(false), { timeout: 2_000 });
  await act(async () => {
    finish('oauth:success');
    await done;
  });
  expect(replace).toHaveBeenCalledWith('/jaina');
});

test('an open Google window keeps the button waiting, and a refusal is shown', async () => {
  const { hook, done } = start();
  await act(() => new Promise((resolve) => setTimeout(resolve, 700)));
  expect(hook.result.current.isGooglePending).toBe(true);
  await act(async () => {
    finish('oauth:error');
    await done;
  });
  expect(hook.result.current.isGooglePending).toBe(false);
  expect(hook.result.current.error).toBe('Authentication failed. Please try again');
});
