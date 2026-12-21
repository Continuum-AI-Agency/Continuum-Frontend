// The sheet's decisions on their own: Tab wrapping, what counts as a pull to close or a push to
// open, and how much of the screen the keyboard takes.

import { afterEach, describe, expect, it } from 'bun:test';
import {
  dragCloses,
  dragOpens,
  focusablesIn,
  initialFocusIn,
  keyboardInset,
  SHEET_CLOSE_DISTANCE_PX,
  SHEET_OPEN_DISTANCE_PX,
  trapTab,
} from './sheetBehavior';

afterEach(() => {
  document.body.innerHTML = '';
});

function sheetWith(html: string): HTMLElement {
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.append(container);
  return container;
}

function tab(container: HTMLElement, shiftKey = false) {
  let prevented = false;
  const moved = trapTab(
    { key: 'Tab', shiftKey, preventDefault: () => (prevented = true) },
    container,
  );
  return { moved, prevented };
}

describe('focusablesIn', () => {
  it('lists enabled controls and skips disabled, inert and aria-hidden ones', () => {
    const container = sheetWith(
      '<button id="a">a</button><button disabled>x</button><div inert><button>y</button></div><a href="#" aria-hidden="true">z</a><textarea id="b"></textarea><span tabindex="-1">w</span>',
    );
    expect(focusablesIn(container).map((element) => element.id)).toEqual(['a', 'b']);
  });
});

describe('trapTab', () => {
  it('wraps from the last to the first, and Shift+Tab from the first to the last', () => {
    const container = sheetWith(
      '<button id="first">1</button><button id="mid">2</button><button id="last">3</button>',
    );
    (container.querySelector('#last') as HTMLElement).focus();
    expect(tab(container)).toEqual({ moved: true, prevented: true });
    expect(document.activeElement?.id).toBe('first');
    expect(tab(container, true)).toEqual({ moved: true, prevented: true });
    expect(document.activeElement?.id).toBe('last');
  });

  it('leaves a Tab in the middle to the browser and pulls stray focus back in', () => {
    const container = sheetWith(
      '<button id="first">1</button><button id="mid">2</button><button id="last">3</button>',
    );
    (container.querySelector('#mid') as HTMLElement).focus();
    expect(tab(container)).toEqual({ moved: false, prevented: false });
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();
    expect(tab(container).moved).toBe(true);
    expect(document.activeElement?.id).toBe('first');
  });

  it('ignores other keys and holds focus when there is nothing to land on', () => {
    const empty = sheetWith('<p>nothing</p>');
    expect(trapTab({ key: 'Enter', shiftKey: false, preventDefault: () => {} }, empty)).toBe(false);
    expect(tab(empty)).toEqual({ moved: true, prevented: true });
  });
});

describe('initialFocusIn', () => {
  it('prefers the composer, else the first control', () => {
    expect(initialFocusIn(sheetWith('<button>a</button><textarea id="t"></textarea>'))?.id).toBe(
      't',
    );
    expect(initialFocusIn(sheetWith('<button id="b">a</button>'))?.id).toBe('b');
    expect(initialFocusIn(sheetWith('<p>none</p>'))).toBeNull();
  });
});

describe('dragCloses / dragOpens', () => {
  it('closes on a long pull down or a fast flick, never on a tap or a slow short pull', () => {
    expect(dragCloses(SHEET_CLOSE_DISTANCE_PX, 2000)).toBe(true);
    expect(dragCloses(40, 50)).toBe(true);
    expect(dragCloses(40, 400)).toBe(false);
    expect(dragCloses(4, 1)).toBe(false);
    expect(dragCloses(-200, 100)).toBe(false);
  });

  it('opens on a push up past the threshold or a fast flick up, never on a tap or a pull down', () => {
    expect(dragOpens(-SHEET_OPEN_DISTANCE_PX, 2000)).toBe(true);
    expect(dragOpens(-20, 20)).toBe(true);
    expect(dragOpens(-20, 400)).toBe(false);
    expect(dragOpens(-3, 1)).toBe(false);
    expect(dragOpens(200, 100)).toBe(false);
  });
});

describe('keyboardInset', () => {
  it('is what the visual viewport no longer shows at the bottom', () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0);
    expect(keyboardInset(844, { height: 508, offsetTop: 0 })).toBe(336);
    expect(keyboardInset(844, { height: 508, offsetTop: 36 })).toBe(300);
    expect(keyboardInset(844, null)).toBe(0);
    expect(keyboardInset(844, { height: 900, offsetTop: 0 })).toBe(0);
  });
});
