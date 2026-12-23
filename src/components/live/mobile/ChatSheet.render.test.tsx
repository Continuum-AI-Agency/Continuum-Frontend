// The phone chat sheet, drawn by the shell's ChatDrawer below md: a peek bar while closed (tap,
// push up or ask from it to open), a modal sheet while open (focus moves in to the composer, Tab
// stays inside, Esc / the grip / a pull down / a tap outside close it and focus goes back), above
// the on-screen keyboard, with the motion switched off for reduced motion. The chat inside is a
// stand-in with the controls LiveChat has (a header button, a composer, a send button).

import { afterEach, describe, expect, it } from 'bun:test';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import messages from '../../../../messages/dashboard/en.json';
import { ChatDrawer } from '../shell/ChatDrawer';

const realMatchMedia = window.matchMedia;
function atWidth(width: number) {
  window.matchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    return {
      matches: max ? width <= Number(max[1]) : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof window.matchMedia;
}
afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
});

function Harness({ asked }: { asked: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <NextIntlClientProvider locale="en" messages={{ dashboard: messages }} timeZone="UTC">
      <button type="button" data-testid="outside">
        outside
      </button>
      <ChatDrawer
        open={open}
        onOpenChange={setOpen}
        onAsk={(text) => {
          asked.push(text);
          setOpen(true);
        }}
      >
        <div data-testid="live-chat">
          <section data-testid="live-chat-panel">
            <header>
              <button type="button" data-testid="chat-new">
                new
              </button>
            </header>
          </section>
          <form data-testid="live-chat-form">
            <textarea aria-label="composer" data-testid="chat-composer" />
            <button type="submit" data-testid="chat-send">
              send
            </button>
          </form>
        </div>
      </ChatDrawer>
    </NextIntlClientProvider>
  );
}

const focusedId = () => document.activeElement?.getAttribute('data-testid') ?? null;
const sheet = () => screen.getByTestId('live-chat-drawer');
const peek = () => screen.queryByTestId('live-mobile-peek');
function renderPhone(asked: string[] = []) {
  atWidth(390);
  return render(<Harness asked={asked} />);
}
function openFromPeek() {
  fireEvent.click(screen.getByTestId('live-mobile-peek-open'));
}

describe('ChatDrawer as a phone sheet', () => {
  it('is closed at first: off screen, inert, with a peek bar whose controls are 44px', () => {
    renderPhone();
    expect(sheet().getAttribute('data-layout')).toBe('sheet');
    expect(sheet().getAttribute('data-open')).toBe('false');
    expect(sheet().className).toContain('translate-y-full');
    expect(sheet().hasAttribute('inert')).toBe(true);
    expect(peek()).not.toBeNull();
    for (const id of ['live-mobile-peek-open', 'live-mobile-peek-input', 'live-mobile-peek-send']) {
      const className = screen.getByTestId(id).className;
      expect(className.includes('size-11') || className.includes('h-11')).toBe(true);
    }
    // 16px text, so iOS does not zoom the page when the input takes focus.
    expect(screen.getByTestId('live-mobile-peek-input').className).toContain('text-base');
    expect(screen.getByTestId('live-mobile-peek-open').getAttribute('aria-expanded')).toBe('false');
  });

  it('opens on a tap as a modal and moves focus to the composer', () => {
    renderPhone();
    openFromPeek();
    expect(sheet().getAttribute('data-open')).toBe('true');
    expect(sheet().getAttribute('role')).toBe('dialog');
    expect(sheet().getAttribute('aria-modal')).toBe('true');
    expect(sheet().getAttribute('aria-label')).toBe(messages.live_mobile_sheet_label);
    expect(sheet().className).toContain('translate-y-0');
    expect(sheet().hasAttribute('inert')).toBe(false);
    expect(peek()).toBeNull();
    expect(screen.getByTestId('live-mobile-sheet-backdrop')).toBeTruthy();
    expect(focusedId()).toBe('chat-composer');
  });

  it('traps Tab inside the open sheet, both ways', () => {
    renderPhone();
    openFromPeek();
    const grip = screen.getByTestId('live-mobile-sheet-grip');
    const send = screen.getByTestId('chat-send');
    send.focus();
    fireEvent.keyDown(send, { key: 'Tab' });
    expect(focusedId()).toBe('live-mobile-sheet-grip');
    fireEvent.keyDown(grip, { key: 'Tab', shiftKey: true });
    expect(focusedId()).toBe('chat-send');
    // In the middle, Tab is the browser's own move: the trap does not take it.
    const composer = screen.getByTestId('chat-composer');
    composer.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    composer.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('closes on Esc and gives focus back to what opened it', () => {
    renderPhone();
    const opener = screen.getByTestId('live-mobile-peek-open');
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(screen.getByTestId('chat-composer'), { key: 'Escape' });
    expect(sheet().getAttribute('data-open')).toBe('false');
    expect(peek()).not.toBeNull();
    expect(focusedId()).toBe('live-mobile-peek-open');
  });

  it('closes on a tap on the grip and on a tap outside', () => {
    renderPhone();
    openFromPeek();
    fireEvent.click(screen.getByTestId('live-mobile-sheet-grip'));
    expect(sheet().getAttribute('data-open')).toBe('false');
    openFromPeek();
    fireEvent.click(screen.getByTestId('live-mobile-sheet-backdrop'));
    expect(sheet().getAttribute('data-open')).toBe('false');
  });

  it('follows a pull down on the grip, closes past the threshold and snaps back short of it', () => {
    renderPhone();
    openFromPeek();
    const grip = screen.getByTestId('live-mobile-sheet-grip');
    fireEvent.pointerDown(grip, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientY: 130, pointerId: 1 });
    expect(sheet().style.transform).toBe('translateY(30px)');
    // While the finger holds it, the sheet does not animate.
    expect(sheet().className).not.toContain('transition-transform');
    // A slow, short pull snaps back (the click that follows a drag is not a tap).
    Bun.sleepSync(80);
    fireEvent.pointerUp(grip, { clientY: 130, pointerId: 1 });
    fireEvent.click(grip);
    expect(sheet().getAttribute('data-open')).toBe('true');
    expect(sheet().style.transform).toBe('');
    // A long pull closes it.
    fireEvent.pointerDown(grip, { clientY: 100, pointerId: 2 });
    fireEvent.pointerMove(grip, { clientY: 260, pointerId: 2 });
    fireEvent.pointerUp(grip, { clientY: 260, pointerId: 2 });
    expect(sheet().getAttribute('data-open')).toBe('false');
  });

  it('opens when the peek bar is pushed up', () => {
    renderPhone();
    const bar = screen.getByTestId('live-mobile-peek');
    fireEvent.pointerDown(bar, { clientY: 800, pointerId: 1 });
    fireEvent.pointerMove(bar, { clientY: 700, pointerId: 1 });
    fireEvent.pointerUp(bar, { clientY: 700, pointerId: 1 });
    expect(sheet().getAttribute('data-open')).toBe('true');
  });

  it('hands a question typed in the peek bar to the chat, which opens the sheet', () => {
    const asked: string[] = [];
    renderPhone(asked);
    const input = screen.getByTestId('live-mobile-peek-input');
    expect((screen.getByTestId('live-mobile-peek-send') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '  How did spend move this week?  ' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(asked).toEqual(['How did spend move this week?']);
    expect(sheet().getAttribute('data-open')).toBe('true');
  });

  it("gives the chat's own controls 44px and a 16px composer, and honours reduced motion", () => {
    renderPhone();
    const className = sheet().className;
    expect(className).toContain('[&_[data-testid=live-chat-form]_button]:size-11');
    expect(className).toContain('[&_[data-testid=live-chat-panel]>header_button]:min-h-11');
    expect(className).toContain('[&_[data-testid=live-chat-form]_textarea]:text-base');
    expect(className).toContain('motion-reduce:transition-none');
    expect(className).toContain('pb-[env(safe-area-inset-bottom)]');
  });

  it('sits above the on-screen keyboard', () => {
    const visual = new window.EventTarget() as EventTarget & { height: number; offsetTop: number };
    visual.height = window.innerHeight;
    visual.offsetTop = 0;
    const realVisual = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: visual });
    try {
      renderPhone();
      expect(peek()?.style.bottom).toBe('0px');
      act(() => {
        visual.height = window.innerHeight - 300;
        visual.dispatchEvent(new window.Event('resize'));
      });
      expect(peek()?.style.bottom).toBe('300px');
      expect(sheet().style.getPropertyValue('--live-kb')).toBe('300px');
    } finally {
      if (realVisual) Object.defineProperty(window, 'visualViewport', realVisual);
      else Reflect.deleteProperty(window, 'visualViewport');
    }
  });
});

describe('ChatDrawer at desktop width', () => {
  it('draws none of the sheet: no peek bar, no grip, no dialog role', () => {
    atWidth(1440);
    render(<Harness asked={[]} />);
    expect(peek()).toBeNull();
    expect(screen.queryByTestId('live-mobile-sheet-grip')).toBeNull();
    expect(sheet().hasAttribute('role')).toBe(false);
    expect(sheet().hasAttribute('data-layout')).toBe(false);
    expect(sheet().className).toContain('relative shrink-0 overflow-hidden bg-background');
    expect(sheet().className).toContain('w-0');
  });
});
