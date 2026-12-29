// The Live canvas backdrop as the person meets it: the Live header's "⋯" menu has a Fondo section listing the four backdrops with
// Puntos finos chosen, picking one repaints the canvas layer at once and is still there after a
// reload (a fresh mount reading localStorage), the boot script stamps the stored choice before
// React, and a browser whose storage throws gets the default and still applies a pick for the
// session. The real menu, store and layer run; nothing is stood in for but the storage failure.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import en from '../../../../messages/dashboard/en.json';
import es from '../../../../messages/dashboard/es.json';
import {
  BACKDROP_ASSETS,
  renderStardustSvg,
  renderStarlightSvg,
  STAR_CLASSES,
} from '../../../../scripts/live/backdrop-assets.mjs';
import { LIVE_BACKDROP_CLASSES, LIVE_BACKDROP_LAYER } from '../shell/frame';
import { LiveBackdropPicker } from './LiveBackdropPicker';
import { LiveCanvasBackdrop } from './LiveCanvasBackdrop';
import {
  chooseLiveBackdrop,
  DEFAULT_LIVE_BACKDROP,
  LIVE_BACKDROP_BOOT_SCRIPT,
  LIVE_BACKDROP_STORAGE_KEY,
  LIVE_BACKDROPS,
} from './liveBackdrop';

const RENDER_TIMEOUT_MS = 30_000;
const PUBLIC_DIR = join(import.meta.dir, '../../../../public');

function Page({ locale = 'en' }: { locale?: 'en' | 'es' }) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ dashboard: locale === 'es' ? es : en }}
      timeZone="UTC"
    >
      <LiveBackdropPicker />
      <main>
        <LiveCanvasBackdrop />
      </main>
    </NextIntlClientProvider>
  );
}

const layer = () => screen.getByTestId('live-canvas-backdrop');

function picker() {
  return screen.getByRole('radiogroup');
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('the Fondo section of the header menu', () => {
  it(
    'lists the four backdrops in order with Puntos finos chosen',
    () => {
      render(<Page locale="es" />);
      expect(picker().getAttribute('aria-label')).toBe('Fondo');
      const items = within(picker()).getAllByRole('radio');
      expect(items.map((item) => item.textContent)).toEqual([
        'Liso',
        'Puntos finos',
        'Grano fino',
        'Estrellas',
      ]);
      expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual([
        'false',
        'true',
        'false',
        'false',
      ]);
      expect(layer().getAttribute('data-live-backdrop')).toBe('dots');
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'applies a pick to the canvas at once and keeps it across a reload',
    () => {
      const first = render(<Page />);
      fireEvent.click(within(picker()).getByText('Stars'));
      expect(layer().getAttribute('data-live-backdrop')).toBe('stars');
      expect(window.localStorage.getItem(LIVE_BACKDROP_STORAGE_KEY)).toBe('stars');

      first.unmount();
      render(<Page />);
      expect(layer().getAttribute('data-live-backdrop')).toBe('stars');
      const items = within(picker()).getAllByRole('radio');
      expect(items[3]?.getAttribute('aria-checked')).toBe('true');
    },
    RENDER_TIMEOUT_MS,
  );

  it('moves the choice with the arrow keys, as a radio group does', () => {
    render(<Page />);
    act(() => {
      fireEvent.keyDown(within(picker()).getByText('Fine dots'), { key: 'ArrowDown' });
    });
    expect(layer().getAttribute('data-live-backdrop')).toBe('grain');
    expect(document.activeElement?.textContent).toBe('Fine grain');
    act(() => {
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowUp' });
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowUp' });
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowUp' });
    });
    expect(layer().getAttribute('data-live-backdrop')).toBe('stars');
  });

  it('ignores a stored value that is not a backdrop', () => {
    window.localStorage.setItem(LIVE_BACKDROP_STORAGE_KEY, 'nebula');
    render(<Page />);
    expect(layer().getAttribute('data-live-backdrop')).toBe(DEFAULT_LIVE_BACKDROP);
  });
});

describe('a browser whose storage throws', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
  });
  afterEach(() => {
    if (original) Object.defineProperty(window, 'localStorage', original);
    act(() => chooseLiveBackdrop(DEFAULT_LIVE_BACKDROP));
  });

  it(
    'falls back to Puntos finos and still applies a pick for the session',
    () => {
      render(<Page />);
      expect(layer().getAttribute('data-live-backdrop')).toBe('dots');
      fireEvent.click(within(picker()).getByText('Plain'));
      expect(layer().getAttribute('data-live-backdrop')).toBe('plain');
    },
    RENDER_TIMEOUT_MS,
  );
});

describe('before first paint', () => {
  it('the server renders the default and the boot script stamps the stored choice', () => {
    const html = renderToString(<LiveCanvasBackdrop />);
    expect(html).toContain('data-live-backdrop="dots"');
    expect(html).toContain('<script>');

    window.localStorage.setItem(LIVE_BACKDROP_STORAGE_KEY, 'grain');
    const host = document.createElement('main');
    host.innerHTML = html;
    document.body.append(host);
    const script = host.querySelector('script');
    Object.defineProperty(document, 'currentScript', { configurable: true, value: script });
    try {
      new Function(LIVE_BACKDROP_BOOT_SCRIPT)();
    } finally {
      Reflect.deleteProperty(document, 'currentScript');
    }
    expect(
      host
        .querySelector('[data-testid="live-canvas-backdrop"]')
        ?.getAttribute('data-live-backdrop'),
    ).toBe('grain');
    host.remove();
  });

  it('a layer mounted in the browser (no server HTML) carries no script and logs no error', () => {
    // React logs "Encountered a script tag while rendering React component" for a <script> it
    // creates on the client; the bench saw it on every Live viewport. The boot script is only
    // for the server's HTML: in the browser the store already reads the stored choice.
    window.localStorage.setItem(LIVE_BACKDROP_STORAGE_KEY, 'stars');
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    };
    try {
      const { container } = render(<LiveCanvasBackdrop />);
      expect(container.querySelector('script')).toBeNull();
      expect(layer().getAttribute('data-live-backdrop')).toBe('stars');
    } finally {
      console.error = original;
    }
    expect(errors.filter((line) => /script tag/i.test(line))).toEqual([]);
  });

  it('hydrating the server HTML keeps the stamped choice, then drops the spent script', async () => {
    window.localStorage.setItem(LIVE_BACKDROP_STORAGE_KEY, 'grain');
    const html = renderToString(<LiveCanvasBackdrop />);
    const host = document.createElement('main');
    host.innerHTML = html;
    document.body.append(host);
    const script = host.querySelector('script');
    Object.defineProperty(document, 'currentScript', { configurable: true, value: script });
    try {
      new Function(LIVE_BACKDROP_BOOT_SCRIPT)();
    } finally {
      Reflect.deleteProperty(document, 'currentScript');
    }
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    };
    const { hydrateRoot } = await import('react-dom/client');
    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(host, <LiveCanvasBackdrop />);
      });
      expect(
        host
          .querySelector('[data-testid="live-canvas-backdrop"]')
          ?.getAttribute('data-live-backdrop'),
      ).toBe('grain');
      expect(host.querySelector('script')).toBeNull();
    } finally {
      console.error = original;
      act(() => root?.unmount());
      host.remove();
    }
    expect(errors).toEqual([]);
  });
});

describe('the backdrop classes and assets', () => {
  it('keys every class on its own backdrop, so only the chosen one paints', () => {
    for (const backdrop of LIVE_BACKDROPS) {
      for (const cls of LIVE_BACKDROP_CLASSES[backdrop].split(' ').filter(Boolean)) {
        expect(cls).toContain(`data-[live-backdrop=${backdrop}]:`);
      }
    }
    expect(LIVE_BACKDROP_CLASSES.plain).toBe('');
    expect(LIVE_BACKDROP_CLASSES.dots).toContain('var(--live-primary)_9%');
    expect(LIVE_BACKDROP_CLASSES.dots).toContain('bg-[length:28px_28px]');
    expect(LIVE_BACKDROP_LAYER).toContain('pointer-events-none');
  });

  it('ships the committed tiles exactly as the seeded generator draws them', () => {
    for (const [name, renderAsset] of Object.entries(BACKDROP_ASSETS)) {
      const committed = readFileSync(join(PUBLIC_DIR, 'live/backdrop', name), 'utf8');
      expect(committed).toBe(renderAsset());
      expect(LIVE_BACKDROP_LAYER).toContain(`url(/live/backdrop/${name})`);
    }
  });

  it('keeps the star tiles small and of different sizes, so the sky never shows a grid', () => {
    const bytes = ['stardust.svg', 'starlight.svg'].reduce(
      (sum, name) => sum + Buffer.byteLength(readFileSync(join(PUBLIC_DIR, 'live/backdrop', name))),
      0,
    );
    expect(bytes).toBeLessThan(30_000);
    expect(LIVE_BACKDROP_CLASSES.stars).toContain('before:[mask-size:1180px_1180px]');
    expect(LIVE_BACKDROP_CLASSES.stars).toContain('after:[mask-size:1630px_1630px]');
  });

  it('draws visible stars: 1 to 5 px in three brightnesses, the brightest with glints', () => {
    const widths = (svg: string) =>
      [...svg.matchAll(/<path stroke-width="([\d.]+)" stroke-opacity="([\d.]+)"/g)].map(([, w, o]) => ({
        // Tiles are drawn at twice their CSS size.
        px: Number(w) / 2,
        opacity: Number(o),
      }));
    const stardust = widths(renderStardustSvg());
    const starlight = widths(renderStarlightSvg());
    const all = [...stardust, ...starlight];
    expect(Math.min(...all.map((star) => star.px))).toBeGreaterThanOrEqual(1);
    expect(Math.max(...all.map((star) => star.px))).toBeLessThanOrEqual(5);
    for (const [kind, { opacity }] of Object.entries(STAR_CLASSES)) {
      const [low, high] = opacity;
      // Opacities are kept in sixteenths, so each class lands within one step of its range.
      expect(
        all.some((star) => star.opacity >= low - 1 / 16 && star.opacity <= high + 1 / 16),
        kind,
      ).toBe(true);
    }
    expect(starlight.some((star) => star.px >= STAR_CLASSES.bright.diameter[0])).toBe(true);
    // Widths are kept in half-pixel steps of the 2x tile: a quarter of a CSS pixel.
    expect(stardust.every((star) => star.px <= STAR_CLASSES.mid.diameter[1] + 0.25)).toBe(true);
    // The glints: thin four-point crosses on the bright stars.
    const glints = renderStarlightSvg().match(/M\d+ \d+h20M\d+ \d+v20/g) ?? [];
    expect(glints.length).toBeGreaterThan(5);
  });

  it('paints the dark sky in a pale violet strong enough to read', () => {
    expect(LIVE_BACKDROP_CLASSES.stars).toContain(
      'dark:data-[live-backdrop=stars]:before:bg-[color-mix(in_oklab,var(--live-primary)_35%,var(--live-ink))]',
    );
    expect(LIVE_BACKDROP_CLASSES.stars).not.toContain('transparent');
  });
});
