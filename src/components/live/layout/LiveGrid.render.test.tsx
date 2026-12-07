// The fitted stage's first paint. A desktop must never see the long scrolling (flow) layout and
// then the jump to the fitted one: the server's markup of a stage asked to fit is transparent from md
// up until the stage is measured, and the client measures before it paints. Once measured, a
// desktop-width stage draws every cell as a size container (the demo's piece), and a phone-width
// stage draws the flow layout at once. The stage's size is the only stand-in (happy-dom lays
// nothing out, so getBoundingClientRect answers the size a browser would).

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveModule, LiveSize } from '@continuum/contracts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import type * as LiveGridModule from './LiveGrid';
import { solveLiveLayout } from './solver';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

let LiveGrid: typeof LiveGridModule.LiveGrid;
beforeAll(async () => {
  ({ LiveGrid } = await import('./LiveGrid'));
}, COLD_IMPORT_TIMEOUT_MS);

const realRect = HTMLElement.prototype.getBoundingClientRect;
function stageOf(width: number, height: number) {
  HTMLElement.prototype.getBoundingClientRect = function rect() {
    return { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height } as DOMRect;
  };
}
afterEach(() => {
  cleanup();
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

const dashboard = (await import('../../../../messages/dashboard/en.json')).default;

function Providers({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboard }}>
      {children}
    </NextIntlClientProvider>
  );
}

let counter = 0;
function moduleOf(size: LiveSize, zone: LiveModule['zone'] = 'focus'): LiveModule {
  counter += 1;
  const n = counter.toString(16).padStart(12, '0');
  const at = new Date(Date.UTC(2026, 11, 2, 0, 0, counter)).toISOString();
  return {
    id: `00000000-0000-4000-8000-${n}`,
    brandId: '00000000-0000-4000-8000-2000000000a1',
    canvasId: '00000000-0000-4000-8000-1000000000a1',
    type: 'home-opportunities',
    archetype: 'ranked_list',
    title: `Module ${counter}`,
    reason: '',
    origin: 'system',
    sessionRef: null,
    params: {},
    spec: { tool: 'home', args: {} },
    envelope: { status: 'pending', source: { surface: 'http' } },
    zone,
    size,
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: at,
    updatedAt: at,
    seq: counter,
  };
}

const modules = [moduleOf('XL'), moduleOf('L'), moduleOf('M'), moduleOf('S', 'rail')];
const order = modules.map((module) => module.id);
const options = { order };
const layout = solveLiveLayout(modules, options);

function Grid({ fit }: { fit: boolean }) {
  return (
    <Providers>
      <LiveGrid
        fit={fit}
        layout={layout}
        modules={modules}
        options={options}
        renderModule={(module) => <div data-testid="piece">{module.title}</div>}
      />
    </Providers>
  );
}

describe('LiveGrid — the fitted stage', () => {
  it("the server's markup of a stage asked to fit is transparent from md up until it is measured (still readable)", () => {
    const html = renderToString(<Grid fit />);
    expect(html).toContain('data-measuring="true"');
    expect(html).toContain('md:opacity-0');
    expect(html).not.toContain('invisible');
    // The pieces are in the markup (a phone shows them at once): only a desktop waits.
    expect(html).toContain('Module 1');
  });

  it('a flowing canvas (a session, no fit) is never held back', () => {
    const html = renderToString(<Grid fit={false} />);
    expect(html).not.toContain('data-measuring');
    expect(html).not.toContain('md:opacity-0');
  });

  it('a desktop-width stage is fitted by the first paint, every cell a size container', () => {
    stageOf(1280, 800);
    render(<Grid fit />);
    const grid = screen.getByTestId('live-grid');
    expect(grid.getAttribute('data-fit')).toBe('true');
    expect(grid.getAttribute('data-measuring')).toBeNull();
    expect(grid.className).not.toContain('opacity-0');
    const cells = screen.getAllByTestId('live-cell');
    expect(cells).toHaveLength(modules.length);
    for (const cell of cells) {
      expect(cell.className).toContain('[container-type:size]');
      expect(cell.className).toContain('[container-name:piece]');
      expect(cell.style.height).toMatch(/^\d+px$/);
    }
  });

  it('a phone-width stage flows at once: measured, visible, and no size containers', () => {
    stageOf(390, 700);
    render(<Grid fit />);
    const grid = screen.getByTestId('live-grid');
    expect(grid.getAttribute('data-fit')).toBe('false');
    expect(grid.getAttribute('data-measuring')).toBeNull();
    expect(grid.className).not.toContain('opacity-0');
    for (const cell of screen.getAllByTestId('live-cell')) {
      expect(cell.className).not.toContain('[container-type:size]');
    }
  });
});

/** A module body that hides `hidden` px below its fitted height (happy-dom lays nothing out). */
function Body({ hidden }: { hidden: number }) {
  return (
    <div
      data-testid="live-module-body"
      ref={(element) => {
        if (!element) return;
        Object.defineProperty(element, 'clientHeight', { configurable: true, value: 100 });
        Object.defineProperty(element, 'scrollHeight', { configurable: true, value: 100 + hidden });
      }}
    >
      <p>brief</p>
    </div>
  );
}

function HeadlineGrid({ hidden }: { hidden: number }) {
  return (
    <Providers>
      <LiveGrid
        fit
        layout={layout}
        modules={modules}
        options={options}
        renderModule={(module) =>
          module.id === order[0] ? <Body hidden={hidden} /> : <div>{module.title}</div>
        }
      />
    </Providers>
  );
}

describe('LiveGrid — the headline opens only as far as its text', () => {
  it('a brief that hides nothing offers no "show more"', () => {
    stageOf(1280, 800);
    render(<HeadlineGrid hidden={0} />);
    expect(screen.queryByTestId('live-headline-more')).toBeNull();
  });

  it('an opened brief grows by what it hid, not to most of the stage', async () => {
    stageOf(1280, 800);
    render(<HeadlineGrid hidden={60} />);
    const cell = screen
      .getAllByTestId('live-cell')
      .find((element) => element.getAttribute('data-zone') === 'headline');
    const closed = Number.parseInt(cell?.style.height ?? '0', 10);
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-headline-more'));
    });
    expect(cell?.getAttribute('data-expanded')).toBe('true');
    expect(Number.parseInt(cell?.style.height ?? '0', 10)).toBe(closed + 60);
  });
});
