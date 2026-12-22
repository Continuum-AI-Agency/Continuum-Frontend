// The chat drawer's width: 440 px the first time, dragged or stepped with the arrow keys between
// 320 and 640 px, and kept for the next visit (localStorage, a per-viewer convenience).

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { releaseStrandedLocks } from '@/lib/system/strandedLock';
import {
  CHAT_WIDTH_DEFAULT,
  CHAT_WIDTH_KEY,
  CHAT_WIDTH_MAX,
  CHAT_WIDTH_MIN,
  ChatDrawer,
  clampChatWidth,
} from './ChatDrawer';

function renderDrawer(open = true) {
  return render(
    <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
      <ChatDrawer open={open}>
        <p>chat</p>
      </ChatDrawer>
    </NextIntlClientProvider>,
  );
}

const drawer = () => screen.getByTestId('live-chat-drawer');
const resizer = () => screen.getByTestId('live-chat-resizer');

beforeEach(() => window.localStorage.removeItem(CHAT_WIDTH_KEY));
afterEach(cleanup);

describe('ChatDrawer', () => {
  it("stays inert while closed, even after the app's stranded-lock guard sweeps the page", () => {
    // The guard (StrandedLockGuard, mounted by the root layout) lifts any inert it finds with no
    // dialog open. It used to lift the closed drawer's own inert before React hydrated it: the
    // drawer then stayed reachable and hydration logged an attribute mismatch.
    renderDrawer(false);
    expect(drawer().hasAttribute('inert')).toBe(true);
    releaseStrandedLocks(document);
    expect(drawer().hasAttribute('inert')).toBe(true);
  });

  it('opens at 440 px with a focusable separator that says its range', () => {
    renderDrawer();
    expect(drawer().getAttribute('data-width')).toBe(String(CHAT_WIDTH_DEFAULT));
    const handle = resizer();
    expect(handle.getAttribute('role')).toBe('separator');
    expect(handle.getAttribute('tabindex')).toBe('0');
    expect(handle.getAttribute('aria-valuenow')).toBe('440');
    expect(handle.getAttribute('aria-valuemin')).toBe(String(CHAT_WIDTH_MIN));
    expect(handle.getAttribute('aria-valuemax')).toBe(String(CHAT_WIDTH_MAX));
  });

  it('steps 20 px with the arrow keys, clamps at both ends and keeps the width', () => {
    renderDrawer();
    fireEvent.keyDown(resizer(), { key: 'ArrowRight' });
    expect(drawer().getAttribute('data-width')).toBe('460');
    expect(window.localStorage.getItem(CHAT_WIDTH_KEY)).toBe('460');
    fireEvent.keyDown(resizer(), { key: 'End' });
    fireEvent.keyDown(resizer(), { key: 'ArrowRight' });
    expect(drawer().getAttribute('data-width')).toBe('640');
    fireEvent.keyDown(resizer(), { key: 'Home' });
    fireEvent.keyDown(resizer(), { key: 'ArrowLeft' });
    expect(drawer().getAttribute('data-width')).toBe('320');
    expect(window.localStorage.getItem(CHAT_WIDTH_KEY)).toBe('320');
  });

  it('follows a pointer drag and stores where it ends, clamped', () => {
    renderDrawer();
    const handle = resizer();
    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 560, pointerId: 1 });
    expect(drawer().getAttribute('data-width')).toBe('500');
    expect(drawer().getAttribute('data-resizing')).toBe('true');
    fireEvent.pointerUp(handle, { clientX: 900, pointerId: 1 });
    expect(drawer().getAttribute('data-width')).toBe('640');
    expect(drawer().hasAttribute('data-resizing')).toBe(false);
    expect(window.localStorage.getItem(CHAT_WIDTH_KEY)).toBe('640');
  });

  it('opens at the stored width next time, ignoring a value out of range', () => {
    window.localStorage.setItem(CHAT_WIDTH_KEY, '520');
    renderDrawer();
    expect(drawer().getAttribute('data-width')).toBe('520');
    cleanup();
    window.localStorage.setItem(CHAT_WIDTH_KEY, '9999');
    renderDrawer();
    expect(drawer().getAttribute('data-width')).toBe('640');
  });

  it('has no handle while closed', () => {
    renderDrawer(false);
    expect(screen.queryByTestId('live-chat-resizer')).toBeNull();
    expect(drawer().getAttribute('data-open')).toBe('false');
  });

  it('clamps any number into range and falls back on junk', () => {
    expect(clampChatWidth(100)).toBe(320);
    expect(clampChatWidth(700)).toBe(640);
    expect(clampChatWidth(Number.NaN)).toBe(CHAT_WIDTH_DEFAULT);
  });
});
