// Going to a part the left menu named (navigation v2, 2027-01-01): the board it opens reads before it
// draws, so the part is looked for until it shows, then the canvas goes there (focus lands on it),
// within a limit; a new request cancels the old one. Invented ids; happy-dom draws the page.

import { afterEach, describe, expect, it } from 'bun:test';
import { goWhenThere } from './go';

const MODULE_ID = '00000000-0000-4000-8000-0000000000f1';
const target = { kind: 'module' as const, id: MODULE_ID };

function drawCell(): HTMLElement {
  const cell = document.createElement('div');
  cell.setAttribute('data-testid', 'live-cell');
  cell.setAttribute('data-module-id', MODULE_ID);
  document.body.append(cell);
  return cell;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('goWhenThere', () => {
  it('goes at once to a part already on the page, and focus lands on it', async () => {
    const cell = drawCell();
    goWhenThere(target, { everyMs: 20, withinMs: 500 });
    await wait(30);
    expect(document.activeElement).toBe(cell);
  });

  it('waits for a part the board has not drawn yet', async () => {
    goWhenThere(target, { everyMs: 20, withinMs: 1_000 });
    await wait(80);
    const cell = drawCell();
    await wait(80);
    expect(document.activeElement).toBe(cell);
  });

  it('gives up after its limit', async () => {
    goWhenThere(target, { everyMs: 20, withinMs: 60 });
    await wait(120);
    const cell = drawCell();
    await wait(80);
    expect(document.activeElement).not.toBe(cell);
  });

  it('stops when cancelled', async () => {
    const cancel = goWhenThere(target, { everyMs: 20, withinMs: 1_000 });
    cancel();
    await wait(40);
    const cell = drawCell();
    await wait(80);
    expect(document.activeElement).not.toBe(cell);
  });
});
